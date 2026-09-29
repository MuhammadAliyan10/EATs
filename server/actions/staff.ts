"use server";

import { db } from "@/database/db";
import { users, staffPermissions } from "@/database/schema";
import { requireAdmin, requireManagerPermission } from "@/lib/auth/session";
import { eq, inArray, sql, and, type SQL } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { DEFAULT_RBAC_MATRIX, RBACMatrixSchema } from "@/lib/auth/rbac";
import { getDatabaseErrorDetails } from "@/lib/db-error";

type StaffUpdatePayload = Omit<Partial<typeof users.$inferInsert>, "sessionVersion"> & { sessionVersion: SQL };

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
  // Both admin and managers with staff:read can list staff
  const session = await requireAdmin();
  if (!session.restaurantId) throw new Error("No restaurant context");
  if (session.role === "manager") {
    const { hasPermission } = await import("@/lib/auth/rbac");
    if (!hasPermission(session, "staff", "read")) {
      throw new Error("UNAUTHORIZED: Missing staff:read permission.");
    }
  }
  try {
    const data = await db.query.users.findMany({
      where: and(
        inArray(users.role, ["admin", "manager", "kitchen", "waiter", "rider"]),
        eq(users.restaurantId, session.restaurantId)
      ),
      with: { staffPermissions: true },
    });

    return {
      success: true,
      data: data.map((u) => ({
        id: u.id,
        name: u.name,
        phone: u.phone,
        email: u.email,
        age: u.age,
        role: u.role as StaffMember["role"],
        isActive: u.isActive,
        createdAt: u.createdAt,
        permissions: u.staffPermissions,
      })),
    };
  } catch (error) {
    console.error("Failed to fetch staff:", error);
    return { success: false, error: "Failed to fetch staff." };
  }
}

export async function toggleStaffStatus(userId: string, isActive: boolean) {
  const session = await requireManagerPermission("staff", "update");
  if (!session.restaurantId) throw new Error("No restaurant context");
  try {
    // Prevent deactivating an admin account — only another admin can do this,
    // and only super-admin (admin) role at that.
    const target = await db.query.users.findFirst({ 
      where: and(eq(users.id, userId), eq(users.restaurantId, session.restaurantId)) 
    });
    if (!target) return { success: false, error: "User not found." };
    if (target.role === "admin" && session.role !== "admin") {
      return { success: false, error: "Only an admin can deactivate another admin account." };
    }
    // Prevent self-lockout
    if (target.id === session.id && !isActive) {
      return { success: false, error: "You cannot deactivate your own account." };
    }

    await db.update(users)
      .set({
        isActive,
        // Increment sessionVersion → any existing JWT for this user is instantly invalidated
        sessionVersion: sql`${users.sessionVersion} + 1`,
      })
      .where(and(eq(users.id, userId), eq(users.restaurantId, session.restaurantId)));

    revalidatePath("/admin/staff");
    return { success: true };
  } catch (error) {
    console.error("Failed to toggle staff status:", error);
    return { success: false, error: "Failed to update status." };
  }
}

export type CreateStaffInput = {
  name: string;
  phone: string;
  email?: string;
  age?: number;
  role: "admin" | "manager" | "kitchen" | "waiter" | "rider";
  password?: string;
  // Flat structure: permissions matrix + discount cap live at the same level
  permissions?: Record<string, { read: boolean; create: boolean; update: boolean; delete: boolean }>;
  maxDiscountPercentage?: number;
};

export async function createStaff(data: CreateStaffInput) {
  const session = await requireManagerPermission("staff", "create");
  if (!session.restaurantId) throw new Error("No restaurant context");
  // Only admins can create new admins or assign permissions
  if (data.role === "admin" && session.role !== "admin") {
    return { success: false, error: "Only an admin can create another admin account." };
  }
  if (data.role === "manager" && session.role !== "admin") {
    return { success: false, error: "Only an admin can create manager accounts." };
  }

  try {
    // Pre-check for both phone and email
    const [byPhone, byEmail] = await Promise.all([
      db.query.users.findFirst({ where: eq(users.phone, data.phone) }),
      data.email ? db.query.users.findFirst({ where: eq(users.email, data.email) }) : Promise.resolve(null),
    ]);
    if (byPhone) return { success: false, error: "A user with this phone number already exists." };
    if (byEmail) return { success: false, error: "A user with this email address already exists." };

    let passwordHash: string | null = null;
    if (data.password) passwordHash = await bcrypt.hash(data.password, 10);

    await db.transaction(async (tx) => {
      const [newUser] = await tx.insert(users).values({
        restaurantId: session.restaurantId,
        name: data.name,
        phone: data.phone,
        email: data.email || null,
        age: data.age || null,
        role: data.role,
        passwordHash,
        isActive: true,
      }).returning();

      // Only admin can configure manager permissions
      if (data.role === "manager" && session.role === "admin") {
        // If no permissions provided, apply Floor Manager preset (orders + menu read/update)
        const basePerms = data.permissions ?? {
          orders:    { read: true,  create: true,  update: true,  delete: true  },
          menu:      { read: true,  create: false, update: true,  delete: false },
          coupons:   { read: true,  create: false, update: false, delete: false },
          finance:   { read: false, create: false, update: false, delete: false },
          inventory: { read: false, create: false, update: false, delete: false },
          staff:     { read: false, create: false, update: false, delete: false },
          whatsapp:  { read: false, create: false, update: false, delete: false },
        };
        const parsedMatrix = RBACMatrixSchema.catch(DEFAULT_RBAC_MATRIX).parse(basePerms);
        await tx.insert(staffPermissions).values({
          userId: newUser.id,
          permissions: parsedMatrix,
          maxDiscountPercentage: data.maxDiscountPercentage ?? 0,
        });
      }
    });

    revalidatePath("/admin/staff");
    return { success: true };
  } catch (error: unknown) {
    console.error("Failed to create staff:", error);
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

export async function updateStaffPermissions(userId: string, data: CreateStaffInput) {
  const session = await requireManagerPermission("staff", "update");
  if (!session.restaurantId) throw new Error("No restaurant context");
  const targetBeforeUpdate = await db.query.users.findFirst({
    where: and(eq(users.id, userId), eq(users.restaurantId, session.restaurantId)),
    columns: { id: true, role: true },
  });
  if (!targetBeforeUpdate) return { success: false, error: "User not found." };
  if (session.role !== "admin" && (data.role === "manager" || targetBeforeUpdate.role === "manager" || targetBeforeUpdate.role === "admin")) {
    return { success: false, error: "Only an admin can change manager or admin accounts." };
  }
  // Only admins can promote to or modify another admin
  if (data.role === "admin" && session.role !== "admin") {
    return { success: false, error: "Only an admin can assign the Admin role." };
  }

  try {
    await db.transaction(async (tx) => {
      const updatePayload: StaffUpdatePayload = {
        name: data.name,
        phone: data.phone,
        email: data.email || null,
        age: data.age || null,
        role: data.role,
        // Any profile or role change immediately invalidates the user's existing JWT
        sessionVersion: sql`${users.sessionVersion} + 1`,
      };
      if (data.password) updatePayload.passwordHash = await bcrypt.hash(data.password, 10);

      const result = await tx.update(users).set(updatePayload).where(and(eq(users.id, userId), eq(users.restaurantId, session.restaurantId))).returning();
      if (result.length === 0) throw new Error("User not found or unauthorized");

      if (data.role === "manager" && session.role === "admin") {
        // Upsert permissions for manager role
        // If no permissions provided, apply Floor Manager preset
        const basePerms = data.permissions ?? {
          orders:    { read: true,  create: true,  update: true,  delete: true  },
          menu:      { read: true,  create: false, update: true,  delete: false },
          coupons:   { read: true,  create: false, update: false, delete: false },
          finance:   { read: false, create: false, update: false, delete: false },
          inventory: { read: false, create: false, update: false, delete: false },
          staff:     { read: false, create: false, update: false, delete: false },
          whatsapp:  { read: false, create: false, update: false, delete: false },
        };
        const parsedMatrix = RBACMatrixSchema.catch(DEFAULT_RBAC_MATRIX).parse(basePerms);
        const existing = await tx.query.staffPermissions.findFirst({
          where: eq(staffPermissions.userId, userId),
        });

        if (existing) {
          await tx.update(staffPermissions).set({
            permissions: parsedMatrix,
            maxDiscountPercentage: data.maxDiscountPercentage ?? 0,
            updatedAt: new Date(),
          }).where(eq(staffPermissions.userId, userId));
        } else {
          await tx.insert(staffPermissions).values({
            userId,
            permissions: parsedMatrix,
            maxDiscountPercentage: data.maxDiscountPercentage ?? 0,
          });
        }
      } else if (data.role !== "manager") {
        // Role changed away from manager — remove stale permissions row so
        // the user has no residual elevated access in the DB.
        await tx.delete(staffPermissions).where(eq(staffPermissions.userId, userId));
      }
    });

    revalidatePath("/admin/staff");
    return { success: true };
  } catch (error: unknown) {
    console.error("Failed to update staff:", error);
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

export async function repairManagerPermissions() {
  const session = await requireManagerPermission("staff", "update");
  if (session.role !== "admin") return { success: false, error: "Only admins can repair permissions." };
  
  try {
    const defaultFloorManagerPerms = {
      orders:    { read: true,  create: true,  update: true,  delete: true  },
      menu:      { read: true,  create: false, update: true,  delete: false },
      coupons:   { read: true,  create: false, update: false, delete: false },
      finance:   { read: false, create: false, update: false, delete: false },
      inventory: { read: false, create: false, update: false, delete: false },
      staff:     { read: false, create: false, update: false, delete: false },
      whatsapp:  { read: false, create: false, update: false, delete: false },
    };
    
    // Find all managers
    const managers = await db.query.users.findMany({
      where: and(eq(users.role, "manager"), eq(users.restaurantId, session.restaurantId)),
      with: { staffPermissions: true },
    });
    
    let repaired = 0;
    for (const mgr of managers) {
      const perms = mgr.staffPermissions?.permissions as Record<string, Record<string, boolean>> | null;
      // Check if permissions are all false/empty
      const isEmpty = !perms || !perms.orders?.read;
      
      if (isEmpty) {
        // Upsert with Floor Manager defaults
        await db
          .insert(staffPermissions)
          .values({
            userId: mgr.id,
            permissions: defaultFloorManagerPerms,
            maxDiscountPercentage: 0,
          })
          .onConflictDoUpdate({
            target: staffPermissions.userId,
            set: { permissions: defaultFloorManagerPerms, updatedAt: new Date() },
          });
        repaired++;
      }
    }
    
    return { success: true, message: `Repaired permissions for ${repaired} managers.` };
  } catch (error: unknown) {
    console.error("Failed to repair manager permissions:", error);
    return { success: false, error: "Failed to repair permissions." };
  }
}
