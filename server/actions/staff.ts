"use server";

import { db } from "@/database/db";
import { users, staffPermissions, restaurants, activityLog } from "@/database/schema";
import { requireManagerPermission } from "@/lib/auth/session";
import { eq, inArray, sql, and, count } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { DEFAULT_RBAC_MATRIX, RBACMatrixSchema } from "@/lib/auth/rbac";
import { getDatabaseErrorDetails } from "@/lib/db-error";
import { z } from "zod";

const staffRoleSchema = z.enum(["admin", "manager", "kitchen", "waiter", "rider"]);
const staffProfileSchema = z.object({
  name: z.string().trim().min(2).max(120),
  phone: z.string().trim().regex(/^\+?[0-9]{10,15}$/, "Enter a valid phone number."),
  email: z.string().trim().email().max(255).transform((email) => email.toLowerCase()),
  age: z.number().int().min(16).max(100).optional(),
  role: staffRoleSchema,
  password: z.string().min(8).max(128).optional(),
  permissions: RBACMatrixSchema.optional(),
  maxDiscountPercentage: z.number().int().min(0).max(100).optional(),
});
const createStaffSchema = staffProfileSchema.extend({ password: z.string().min(8).max(128) });

export type CreateStaffInput = Omit<z.infer<typeof staffProfileSchema>, "password"> & { password: string };
export type UpdateStaffInput = z.infer<typeof staffProfileSchema>;

type StaffActionResult = { success: true } | { success: false; error: string };

const floorManagerPermissions = RBACMatrixSchema.parse({
  orders: { read: true, create: true, update: true, delete: true },
  menu: { read: true, create: false, update: true, delete: false },
  coupons: { read: true, create: false, update: false, delete: false },
});

const standardStaffRoles = ["kitchen", "waiter", "rider"] as const;

export type StaffMember = {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  age: number | null;
  role: "admin" | "manager" | "kitchen" | "waiter" | "rider";
  isActive: boolean | null;
  createdAt: Date | null;
  permissions?: typeof staffPermissions.$inferSelect | null;
};

export async function getStaff() {
  const session = await requireManagerPermission("staff", "read");
  if (!session.restaurantId) throw new Error("No restaurant context");
  try {
    const rows = await db.select({
      id: users.id,
      name: users.name,
      phone: users.phone,
      email: users.email,
      age: users.age,
      role: users.role,
      isActive: users.isActive,
      createdAt: users.createdAt,
      permissionId: staffPermissions.id,
      permissionUserId: staffPermissions.userId,
      permissionMatrix: staffPermissions.permissions,
      maxDiscountPercentage: staffPermissions.maxDiscountPercentage,
      permissionsUpdatedAt: staffPermissions.updatedAt,
    }).from(users).leftJoin(staffPermissions, eq(staffPermissions.userId, users.id)).where(and(
        session.role === "admin"
          ? inArray(users.role, ["admin", "manager", ...standardStaffRoles])
          : inArray(users.role, standardStaffRoles),
        eq(users.restaurantId, session.restaurantId)
      ));

    return {
      success: true,
      data: rows.map((row) => {
        const parsedPermissions = RBACMatrixSchema.safeParse(row.permissionMatrix);
        return ({
        id: row.id,
        name: row.name,
        phone: row.phone,
        email: row.email,
        age: row.age,
        role: row.role as StaffMember["role"],
        isActive: row.isActive,
        createdAt: row.createdAt,
        permissions: row.permissionId && row.permissionUserId ? {
          id: row.permissionId,
          userId: row.permissionUserId,
          permissions: parsedPermissions.success ? parsedPermissions.data : DEFAULT_RBAC_MATRIX,
          maxDiscountPercentage: row.maxDiscountPercentage ?? 0,
          updatedAt: row.permissionsUpdatedAt,
        } : null,
        });
      }),
    };
  } catch (error) {
    console.error("Failed to fetch staff:", error);
    return { success: false, error: "Failed to fetch staff." };
  }
}

export async function toggleStaffStatus(userId: string, isActive: boolean): Promise<StaffActionResult> {
  const session = await requireManagerPermission("staff", "update");
  if (!session.restaurantId) throw new Error("No restaurant context");
  if (!z.string().uuid().safeParse(userId).success || typeof isActive !== "boolean") {
    return { success: false, error: "Invalid staff status request." };
  }
  try {
    await db.transaction(async (tx) => {
      // Serializes admin removal checks so two concurrent requests cannot remove
      // the restaurant's last active administrator.
      await tx.select({ id: restaurants.id }).from(restaurants)
        .where(eq(restaurants.id, session.restaurantId!)).for("update");
      const [target] = await tx.select({ id: users.id, role: users.role, isActive: users.isActive }).from(users)
        .where(and(eq(users.id, userId), eq(users.restaurantId, session.restaurantId))).for("update");
      if (!target || (!standardStaffRoles.some((role) => role === target.role) && target.role !== "manager" && target.role !== "admin")) {
        throw new Error("Staff member not found.");
      }
      if (session.role !== "admin" && !standardStaffRoles.some((role) => role === target.role)) {
        throw new Error("Only an admin can change manager or admin access.");
      }
      if (target.id === session.id && !isActive) throw new Error("You cannot revoke your own access.");
      if (target.role === "admin" && session.role !== "admin") throw new Error("Only an admin can change admin access.");
      if (target.role === "admin" && target.isActive && !isActive) {
        const [activeAdmins] = await tx.select({ total: count() }).from(users).where(and(
          eq(users.restaurantId, session.restaurantId), eq(users.role, "admin"), eq(users.isActive, true),
        ));
        if (Number(activeAdmins.total) <= 1) throw new Error("Keep at least one active admin for this restaurant.");
      }
      await tx.update(users).set({ isActive, sessionVersion: sql`${users.sessionVersion} + 1` })
        .where(and(eq(users.id, userId), eq(users.restaurantId, session.restaurantId)));
      await tx.insert(activityLog).values({
        userId: session.id,
        restaurantId: session.restaurantId,
        action: isActive ? "staff.access_restored" : "staff.access_revoked",
        targetType: "staff",
        targetId: userId,
        metadata: { role: target.role, isActive },
      });
    });

    revalidatePath("/admin/staff");
    return { success: true };
  } catch (error) {
    console.error("Failed to toggle staff status:", error);
    return { success: false, error: error instanceof Error ? error.message : "Failed to update status." };
  }
}

export async function createStaff(input: unknown): Promise<StaffActionResult> {
  const session = await requireManagerPermission("staff", "create");
  if (!session.restaurantId) throw new Error("No restaurant context");
  const parsed = createStaffSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid staff details." };
  const data = parsed.data;
  // Only admins can create new admins or assign permissions
  if (data.role === "admin" && session.role !== "admin") {
    return { success: false, error: "Only an admin can create another admin account." };
  }
  if (data.role === "manager" && session.role !== "admin") {
    return { success: false, error: "Only an admin can create manager accounts." };
  }

  try {
    const passwordHash = await bcrypt.hash(data.password, 12);

    await db.transaction(async (tx) => {
      const [byPhone, byEmail] = await Promise.all([
        tx.select({ id: users.id }).from(users).where(eq(users.phone, data.phone)).limit(1),
        tx.select({ id: users.id }).from(users).where(sql`lower(${users.email}) = ${data.email}`).limit(1),
      ]);
      if (byPhone.length) throw new Error("A user with this phone number already exists.");
      if (byEmail.length) throw new Error("A user with this email address already exists.");

      const [newUser] = await tx.insert(users).values({
        restaurantId: session.restaurantId,
        name: data.name,
        phone: data.phone,
        email: data.email,
        age: data.age ?? null,
        role: data.role,
        passwordHash,
        isActive: true,
      }).returning();

      // Only admin can configure manager permissions
      if (data.role === "manager" && session.role === "admin") {
        await tx.insert(staffPermissions).values({
          userId: newUser.id,
          permissions: data.permissions ?? floorManagerPermissions,
          maxDiscountPercentage: data.maxDiscountPercentage ?? 0,
        });
      }
      await tx.insert(activityLog).values({
        userId: session.id,
        restaurantId: session.restaurantId,
        action: "staff.created",
        targetType: "staff",
        targetId: newUser.id,
        metadata: { role: data.role },
      });
    });

    revalidatePath("/admin/staff");
    return { success: true };
  } catch (error: unknown) {
    console.error("Failed to create staff:", error);
    if (error instanceof Error && error.message.startsWith("A user with this")) {
      return { success: false, error: error.message };
    }
    const details = getDatabaseErrorDetails(error);
    const isDupe = details.code === "23505" || details.message?.includes("duplicate key") === true;
    if (isDupe) {
      const detail = details.detail ?? "";
      if (detail.includes("email")) return { success: false, error: "A user with this email address already exists." };
      return { success: false, error: "A user with this phone or email already exists." };
    }
    return { success: false, error: "Failed to create staff member." };
  }
}

export async function updateStaffPermissions(userId: string, input: unknown): Promise<StaffActionResult> {
  const session = await requireManagerPermission("staff", "update");
  if (!session.restaurantId) throw new Error("No restaurant context");
  if (!z.string().uuid().safeParse(userId).success) return { success: false, error: "Invalid staff member." };
  const parsed = staffProfileSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid staff details." };
  const data = parsed.data;
  const passwordHash = data.password ? await bcrypt.hash(data.password, 12) : undefined;

  try {
    await db.transaction(async (tx) => {
      await tx.select({ id: restaurants.id }).from(restaurants)
        .where(eq(restaurants.id, session.restaurantId!)).for("update");
      const [target] = await tx.select({ id: users.id, role: users.role, isActive: users.isActive })
        .from(users).where(and(eq(users.id, userId), eq(users.restaurantId, session.restaurantId))).for("update");
      if (!target || ![...standardStaffRoles, "manager", "admin"].includes(target.role)) throw new Error("Staff member not found.");
      if (session.role !== "admin") {
        if (!standardStaffRoles.some((role) => role === target.role)) throw new Error("Only an admin can edit manager or admin accounts.");
        if (data.role !== target.role) throw new Error("Only an admin can change staff roles.");
      }
      if (target.id === session.id && data.role !== target.role) throw new Error("You cannot change your own role.");
      if (target.role === "admin" && data.role !== "admin" && target.isActive) {
        const [activeAdmins] = await tx.select({ total: count() }).from(users).where(and(
          eq(users.restaurantId, session.restaurantId), eq(users.role, "admin"), eq(users.isActive, true),
        ));
        if (Number(activeAdmins.total) <= 1) throw new Error("Keep at least one active admin for this restaurant.");
      }

      const [byPhone, byEmail] = await Promise.all([
        tx.select({ id: users.id }).from(users).where(and(eq(users.phone, data.phone), sql`${users.id} <> ${userId}`)).limit(1),
        tx.select({ id: users.id }).from(users).where(and(sql`lower(${users.email}) = ${data.email}`, sql`${users.id} <> ${userId}`)).limit(1),
      ]);
      if (byPhone.length) throw new Error("A user with this phone number already exists.");
      if (byEmail.length) throw new Error("A user with this email address already exists.");

      await tx.update(users).set({
        name: data.name,
        phone: data.phone,
        email: data.email,
        age: data.age ?? null,
        role: data.role,
        ...(passwordHash ? { passwordHash } : {}),
        sessionVersion: sql`${users.sessionVersion} + 1`,
        updatedAt: new Date(),
      }).where(and(eq(users.id, userId), eq(users.restaurantId, session.restaurantId)));

      if (target.role === "manager" && data.role === "manager" && session.role === "admin") {
        const [existing] = await tx.select({ userId: staffPermissions.userId }).from(staffPermissions)
          .where(eq(staffPermissions.userId, userId)).limit(1);
        const permissions = data.permissions ?? floorManagerPermissions;
        if (existing) {
          await tx.update(staffPermissions).set({
            permissions,
            maxDiscountPercentage: data.maxDiscountPercentage ?? 0,
            updatedAt: new Date(),
          }).where(eq(staffPermissions.userId, userId));
        } else {
          await tx.insert(staffPermissions).values({
            userId,
            permissions,
            maxDiscountPercentage: data.maxDiscountPercentage ?? 0,
          });
        }
      } else if (target.role === "manager" && data.role !== "manager") {
        await tx.delete(staffPermissions).where(eq(staffPermissions.userId, userId));
      } else if (target.role !== "manager" && data.role === "manager" && session.role === "admin") {
        await tx.insert(staffPermissions).values({
          userId,
          permissions: data.permissions ?? floorManagerPermissions,
          maxDiscountPercentage: data.maxDiscountPercentage ?? 0,
        });
      }
      await tx.insert(activityLog).values({
        userId: session.id,
        restaurantId: session.restaurantId,
        action: "staff.updated",
        targetType: "staff",
        targetId: userId,
        metadata: {
          previousRole: target.role,
          newRole: data.role,
          passwordChanged: Boolean(passwordHash),
          permissionsUpdated: target.role === "manager" || data.role === "manager",
        },
      });
    });

    revalidatePath("/admin/staff");
    return { success: true };
  } catch (error: unknown) {
    console.error("Failed to update staff:", error);
    if (error instanceof Error && (
      error.message === "Staff member not found." ||
      error.message.startsWith("Only an admin") ||
      error.message.startsWith("You cannot") ||
      error.message.startsWith("Keep at least") ||
      error.message.startsWith("A user with this")
    )) return { success: false, error: error.message };
    const details = getDatabaseErrorDetails(error);
    const isDupe = details.code === "23505" || details.message?.includes("duplicate key") === true;
    if (isDupe) {
      const detail = details.detail ?? "";
      if (detail.includes("email")) return { success: false, error: "A user with this email address already exists." };
      return { success: false, error: "A user with this phone or email already exists." };
    }
    return { success: false, error: "Failed to update staff member." };
  }
}
