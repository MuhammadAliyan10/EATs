"use server";

import { db } from "@/database/db";
import { getSession, signToken, verifyToken } from "@/lib/auth/session";
import { users, restaurants, platformAdmins, activityLog } from "@/database/schema";
import { eq, ilike, or, and, desc, count, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { hash } from "bcryptjs";
import { redirect } from "next/navigation";
import type { SessionPayload } from "@/lib/auth/session";
import { cookies } from "next/headers";
import { alias } from "drizzle-orm/pg-core";
import { z } from "zod";

const userRoleSchema = z.enum(["admin", "manager", "kitchen", "waiter", "rider", "customer"]);
const userIdSchema = z.string().uuid();
const createAdminUserSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().email().max(255),
  phone: z.string().trim().min(7).max(20),
  password: z.string().min(12).max(200),
  restaurantId: z.string().uuid(),
  role: z.enum(["admin", "manager"]),
});

async function checkGodMode() {
  const session = await getSession();
  if (!session || session.role !== "super-admin") {
    throw new Error("Unauthorized: God Mode Required");
  }
  return session;
}

async function logPlatformAction(action: string, targetType: string, targetId: string, metadata: Record<string, string | null> = {}) {
  const actor = await checkGodMode();
  await db.insert(activityLog).values({
    userId: null,
    action,
    targetType,
    targetId,
    metadata: { ...metadata, actorPlatformAdminId: actor.id },
  });
}

// ─── Types ───────────────────────────────────────────────────────────────────

export type GlobalUser = {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  role: string;
  isActive: boolean | null;
  restaurantId: string | null;
  restaurantName: string | null;
  sessionVersion: number;
  createdAt: Date | null;
};

export type CreateAdminUserInput = {
  name: string;
  email: string;
  phone: string;
  password: string;
  restaurantId: string;
  role: "admin" | "manager";
};

// ─── Queries ─────────────────────────────────────────────────────────────────

export async function getGlobalUsers(opts: {
  search?: string;
  roleFilter?: string;
  tenantFilter?: string;
  page?: number;
  pageSize?: number;
}) {
  await checkGodMode();

  const parsed = z.object({
    search: z.string().max(120).optional(),
    roleFilter: z.union([userRoleSchema, z.literal("all")]).optional(),
    tenantFilter: z.union([z.string().uuid(), z.literal("all")]).optional(),
    page: z.number().int().min(1).max(100_000).optional(),
    pageSize: z.number().int().min(1).max(100).optional(),
  }).parse(opts);
  const { search = "", roleFilter = "all", tenantFilter = "all", page = 1, pageSize = 20 } = parsed;

  // Build where conditions dynamically
  const conditions = [];

  if (search) {
    const q = `%${search}%`;
    conditions.push(or(
      ilike(users.name, q),
      ilike(users.email, q),
      ilike(users.phone, q)
    ));
  }

  if (roleFilter !== "all") {
    conditions.push(eq(users.role, roleFilter));
  }

  if (tenantFilter !== "all") {
    conditions.push(eq(users.restaurantId, tenantFilter));
  }

  const finalCondition = conditions.length > 0 ? and(...conditions) : undefined;

  // 1. Get total count for pagination
  const [totalCountRow] = await db
    .select({ value: count() })
    .from(users)
    .where(finalCondition);

  const total = totalCountRow.value;

  // 2. Fetch paginated users with joined restaurant name
  const paginatedUsers = await db
    .select({
      id: users.id,
      name: users.name,
      phone: users.phone,
      email: users.email,
      role: users.role,
      isActive: users.isActive,
      restaurantId: users.restaurantId,
      restaurantName: restaurants.name,
      sessionVersion: users.sessionVersion,
      createdAt: users.createdAt,
    })
    .from(users)
    .leftJoin(restaurants, eq(users.restaurantId, restaurants.id))
    .where(finalCondition)
    .orderBy(desc(users.createdAt))
    .limit(pageSize)
    .offset((page - 1) * pageSize);

  const mapped: GlobalUser[] = paginatedUsers.map(u => ({
    ...u,
    role: u.role as string,
  }));

  return { users: mapped, total, page, pageSize };
}

export async function getAllRestaurantsForSelect() {
  await checkGodMode();
  return db.query.restaurants.findMany({
    columns: { id: true, name: true, slug: true },
    orderBy: [restaurants.name],
  });
}

// ─── Mutations ───────────────────────────────────────────────────────────────

export async function createAdminUser(input: CreateAdminUserInput) {
  await checkGodMode();
  const parsed = createAdminUserSchema.parse(input);

  const restaurant = await db.query.restaurants.findFirst({ where: eq(restaurants.id, parsed.restaurantId), columns: { id: true, isActive: true } });
  if (!restaurant?.isActive) throw new Error("Select an active restaurant before creating its administrator.");

  const existing = await db.query.users.findFirst({
    where: or(eq(users.phone, parsed.phone), eq(users.email, parsed.email)),
  });

  if (existing) {
    throw new Error(`A user with this phone or email already exists (ID: ${existing.id})`);
  }

  const passwordHash = await hash(parsed.password, 12);

  const [newUser] = await db.insert(users).values({
    name:           parsed.name,
    email:          parsed.email,
    phone:          parsed.phone,
    passwordHash,
    role:           parsed.role,
    restaurantId:   parsed.restaurantId,
    isActive:       true,
    sessionVersion: 1,
  }).returning();

  revalidatePath("/super-admin/users");
  return newUser;
}

export async function toggleUserActive(userId: string, isActive: boolean) {
  await checkGodMode();
  userIdSchema.parse(userId);
  z.boolean().parse(isActive);

  const target = await db.query.users.findFirst({ where: eq(users.id, userId) });
  if (!target) throw new Error("User not found");
  if (target.role === "admin" && target.restaurantId === null) {
    throw new Error("Cannot suspend a super-admin user.");
  }

  await db.update(users)
    .set({ isActive, sessionVersion: sql`${users.sessionVersion} + 1` })
    .where(eq(users.id, userId));
  await logPlatformAction(isActive ? "platform.user.activated" : "platform.user.suspended", "user", userId, { restaurantId: target.restaurantId });

  revalidatePath("/super-admin/users");
  return { success: true };
}

export async function updateUserRole(userId: string, role: string) {
  await checkGodMode();
  userIdSchema.parse(userId);
  const parsedRole = userRoleSchema.parse(role);

  const target = await db.query.users.findFirst({ where: eq(users.id, userId) });
  if (!target) throw new Error("User not found");
  if (target.role === "admin" && target.restaurantId === null) {
    throw new Error("Cannot change role of a super-admin user.");
  }
  if ((parsedRole === "admin" || parsedRole === "manager") && !target.restaurantId) {
    throw new Error("Tenant administrator roles require a restaurant assignment.");
  }

  await db.update(users)
    .set({
      role: parsedRole,
      sessionVersion: sql`${users.sessionVersion} + 1`,
    })
    .where(eq(users.id, userId));
  await logPlatformAction("platform.user.role_changed", "user", userId, { fromRole: target.role, toRole: parsedRole, restaurantId: target.restaurantId });

  revalidatePath("/super-admin/users");
  return { success: true };
}

export async function revokeAllSessions(userId: string) {
  await checkGodMode();
  userIdSchema.parse(userId);

  const current = await db.query.users.findFirst({ where: eq(users.id, userId) });
  if (!current) throw new Error("User not found");

  await db.update(users)
    .set({ sessionVersion: (current.sessionVersion ?? 0) + 1 })
    .where(eq(users.id, userId));

  revalidatePath("/super-admin/users");
  return { success: true };
}

export async function deleteUser(userId: string) {
  await checkGodMode();
  userIdSchema.parse(userId);

  const target = await db.query.users.findFirst({ where: eq(users.id, userId) });
  if (!target) throw new Error("User not found");
  if (target.role === "admin" && target.restaurantId === null) {
    throw new Error("Cannot delete a super-admin user.");
  }

  await db.update(users).set({ isActive: false, sessionVersion: sql`${users.sessionVersion} + 1` }).where(eq(users.id, userId));
  await logPlatformAction("platform.user.deactivated", "user", userId, { restaurantId: target.restaurantId });
  revalidatePath("/super-admin/users");
  return { success: true };
}

// ─── Impersonation ────────────────────────────────────────────────────────────

export async function impersonateTenantAdmin(restaurantId: string, reason: string) {
  const callerSession = await checkGodMode();
  userIdSchema.parse(restaurantId);
  const normalizedReason = z.string().trim().min(8).max(500).parse(reason);

  const adminUser = await db.query.users.findFirst({
    where: and(
      eq(users.restaurantId, restaurantId),
      eq(users.role, "admin"),
      eq(users.isActive, true)
    ),
  });

  if (!adminUser) throw new Error("No active admin user found for this restaurant.");
  await logPlatformAction("platform.impersonation.started", "restaurant", restaurantId, { reason: normalizedReason, targetAdminId: adminUser.id });

  const impersonationPayload: SessionPayload = {
    id:             adminUser.id,
    email:          adminUser.email ?? "",
    role:           "admin",
    name:           adminUser.name,
    restaurantId:   adminUser.restaurantId,
    restaurantName: "Impersonated Tenant",
    sessionVersion: adminUser.sessionVersion,
    permissions:    {
      orders:    { read: true, create: true, update: true, delete: true },
      menu:      { read: true, create: true, update: true, delete: true },
      staff:     { read: true, create: true, update: true, delete: true },
      finance:   { read: true, create: true, update: true, delete: true },
      coupons:   { read: true, create: true, update: true, delete: true },
      inventory: { read: true, create: true, update: true, delete: true },
      whatsapp:  { read: true, create: true, update: true, delete: true },
      maxDiscountPercentage: 100
    },
  };

  const token = await signToken(impersonationPayload);
  const cookieStore = await cookies();
  const currentToken = cookieStore.get("cc_session")?.value;
  if (currentToken) {
    cookieStore.set("cc_impersonation_return", currentToken, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 60 * 60 });
  }
  cookieStore.set("cc_session", token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 60 * 60 });

  return { redirectTo: "/admin/dashboard" };
}

export async function exitImpersonation() {
  const cookieStore = await cookies();
  const returnToken = cookieStore.get("cc_impersonation_return")?.value;
  const session = returnToken ? await verifyToken(returnToken) : null;
  if (!returnToken || !session || session.role !== "super-admin") {
    cookieStore.delete("cc_session");
    cookieStore.delete("cc_impersonation_return");
    throw new Error("The original platform admin session is no longer valid. Please sign in again.");
  }
  const platformAdmin = await db.query.platformAdmins.findFirst({ where: eq(platformAdmins.id, session.id), columns: { isActive: true, sessionVersion: true } });
  if (!platformAdmin?.isActive || platformAdmin.sessionVersion !== session.sessionVersion) {
    cookieStore.delete("cc_session");
    cookieStore.delete("cc_impersonation_return");
    throw new Error("The original platform admin session is no longer valid. Please sign in again.");
  }
  await db.insert(activityLog).values({
    userId: null,
    action: "platform.impersonation.ended",
    targetType: "platform_admin",
    targetId: session.id,
    metadata: { actorPlatformAdminId: session.id },
  });
  cookieStore.set("cc_session", returnToken, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 7 * 24 * 60 * 60 });
  cookieStore.delete("cc_impersonation_return");
  return { redirectTo: "/super-admin/restaurants" };
}
