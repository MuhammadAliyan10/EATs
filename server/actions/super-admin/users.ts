"use server";

import { db } from "@/database/db";
import { activityLog, cities, orders, platformAdmins, restaurants, staffPermissions, users } from "@/database/schema";
import { getSession, signToken, verifyToken, type SessionPayload, type TenantRole } from "@/lib/auth/session";
import { DEFAULT_RBAC_MATRIX, RBACMatrixSchema } from "@/lib/auth/rbac";
import { isAccessSnapshotCurrent, needsAdminReplacement, needsOperationalReassignment, type AccessSnapshot } from "@/lib/super-admin/user-access";
import { and, asc, count, desc, eq, ilike, inArray, isNull, notInArray, or, sql, type SQL } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { hash } from "bcryptjs";
import { cookies } from "next/headers";
import { z } from "zod";

const userRoleSchema = z.enum(["admin", "manager", "kitchen", "waiter", "rider", "customer"]);
const userIdSchema = z.string().uuid();
const accessSnapshotSchema = z.object({ role: userRoleSchema, restaurantId: z.string().uuid(), isActive: z.boolean() });
const reasonSchema = z.string().trim().min(5, "Add a short reason for this access change.").max(300);
const listInput = z.object({
  search: z.string().trim().max(120).default(""),
  roleFilter: z.union([userRoleSchema, z.literal("all")]).default("all"),
  tenantFilter: z.union([z.string().uuid(), z.literal("all")]).default("all"),
  cityFilter: z.string().trim().max(80).default("all"),
  statusFilter: z.enum(["all", "active", "disabled"]).default("all"),
  accountType: z.enum(["all", "restaurant", "customer"]).default("all"),
  page: z.number().int().min(1).max(100_000).default(1),
  pageSize: z.number().int().min(1).max(50).default(20),
});

const createAdminUserSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(255).transform((value) => value.toLowerCase()),
  phone: z.string().trim().regex(/^\+?[0-9]{10,15}$/, "Enter a valid phone number."),
  password: z.string().min(12).max(200),
  restaurantId: z.string().uuid(),
  role: z.enum(["admin", "manager"]),
});

const roleChangeInput = z.object({
  userId: userIdSchema,
  nextRole: userRoleSchema,
  expected: accessSnapshotSchema,
  reason: reasonSchema,
});
const userStatusInput = z.object({ userId: userIdSchema, isActive: z.boolean(), expected: accessSnapshotSchema, reason: reasonSchema });
const transferInput = z.object({ userId: userIdSchema, destinationRestaurantId: z.string().uuid(), expected: accessSnapshotSchema, reason: reasonSchema });

async function checkGodMode() {
  const session = await getSession();
  if (!session || session.role !== "super-admin") throw new Error("Unauthorized: Super Admin access required.");
  return session;
}

function revalidateUserSurfaces(...restaurantIds: string[]) {
  revalidatePath("/super-admin/users");
  revalidatePath("/super-admin/activity");
  revalidatePath("/super-admin/restaurants");
  revalidatePath("/super-admin/restaurants/launch-readiness");
  for (const id of new Set(restaurantIds)) revalidatePath(`/super-admin/restaurants/${id}`);
}

async function activeAdminCount(tx: Parameters<Parameters<typeof db.transaction>[0]>[0], restaurantId: string) {
  const [row] = await tx.select({ total: count() }).from(users).where(and(
    eq(users.restaurantId, restaurantId), eq(users.role, "admin"), eq(users.isActive, true),
  ));
  return Number(row?.total ?? 0);
}

async function ensureAdminReplacement(tx: Parameters<Parameters<typeof db.transaction>[0]>[0], current: AccessSnapshot, nextRole?: TenantRole, nextIsActive?: boolean) {
  if (!needsAdminReplacement({ ...current, nextRole, nextIsActive, activeAdminCount: await activeAdminCount(tx, current.restaurantId) })) return;
  throw new Error("Assign or activate another restaurant admin before removing this restaurant’s last active admin.");
}

async function ensureNoActiveAssignments(tx: Parameters<Parameters<typeof db.transaction>[0]>[0], userId: string, restaurantId: string, role: TenantRole) {
  if (!needsOperationalReassignment(role)) return;
  const assignments = await tx.select({ id: orders.id, type: orders.orderType, status: orders.status }).from(orders).where(and(
    eq(orders.restaurantId, restaurantId),
    role === "rider" ? eq(orders.riderId, userId) : eq(orders.waiterId, userId),
    notInArray(orders.status, ["delivered", "cancelled", "rejected"]),
    role === "rider" ? eq(orders.orderType, "delivery") : eq(orders.orderType, "dine_in"),
  )).limit(5);
  if (assignments.length) throw new Error(`Resolve or reassign this ${role}’s active orders before changing access.`);
}

async function lockTenantRows(tx: Parameters<Parameters<typeof db.transaction>[0]>[0], restaurantIds: string[]) {
  const ids = [...new Set(restaurantIds)].sort();
  const rows = await tx.select({ id: restaurants.id, isActive: restaurants.isActive }).from(restaurants)
    .where(inArray(restaurants.id, ids)).orderBy(asc(restaurants.id)).for("update");
  if (rows.length !== ids.length) throw new Error("A restaurant in this access change no longer exists.");
  return new Map(rows.map((row) => [row.id, row]));
}

async function lockedTarget(tx: Parameters<Parameters<typeof db.transaction>[0]>[0], userId: string) {
  const [target] = await tx.select({ id: users.id, name: users.name, role: users.role, restaurantId: users.restaurantId, isActive: users.isActive })
    .from(users).where(eq(users.id, userId)).for("update");
  if (!target) throw new Error("User no longer exists.");
  return target;
}

function expectCurrent(target: { role: TenantRole; restaurantId: string; isActive: boolean | null }, expected: AccessSnapshot) {
  const current: AccessSnapshot = { role: target.role, restaurantId: target.restaurantId, isActive: target.isActive === true };
  if (!isAccessSnapshotCurrent(current, expected)) throw new Error("This account changed since you opened it. Refresh the user details and try again.");
  return current;
}

async function writeAudit(tx: Parameters<Parameters<typeof db.transaction>[0]>[0], actorId: string, action: string, targetId: string, metadata: Record<string, string | boolean | null>) {
  await tx.insert(activityLog).values({
    userId: null,
    action,
    targetType: "user",
    targetId,
    metadata: { actorPlatformAdminId: actorId, ...metadata },
  });
}

export type GlobalUser = {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  role: TenantRole;
  isActive: boolean;
  restaurantId: string;
  restaurantName: string | null;
  cityName: string | null;
  citySlug: string | null;
  createdAt: Date | null;
  updatedAt: Date | null;
};

export type CreateAdminUserInput = z.input<typeof createAdminUserSchema>;

export async function getGlobalUsers(input: z.input<typeof listInput>) {
  await checkGodMode();
  const parsed = listInput.parse(input);
  const conditions: SQL[] = [];
  if (parsed.search) {
    const term = `%${parsed.search}%`;
    conditions.push(or(ilike(users.name, term), ilike(users.email, term), ilike(users.phone, term), ilike(restaurants.name, term))!);
  }
  if (parsed.roleFilter !== "all") conditions.push(eq(users.role, parsed.roleFilter));
  if (parsed.tenantFilter !== "all") conditions.push(eq(users.restaurantId, parsed.tenantFilter));
  if (parsed.cityFilter !== "all") conditions.push(eq(restaurants.citySlug, parsed.cityFilter));
  if (parsed.statusFilter === "active") conditions.push(eq(users.isActive, true));
  if (parsed.statusFilter === "disabled") conditions.push(or(eq(users.isActive, false), isNull(users.isActive))!);
  if (parsed.accountType === "customer") conditions.push(eq(users.role, "customer"));
  if (parsed.accountType === "restaurant") conditions.push(inArray(users.role, ["admin", "manager", "kitchen", "waiter", "rider"]));
  const where = conditions.length ? and(...conditions) : undefined;

  const [countRow] = await db.select({ total: count() }).from(users)
    .leftJoin(restaurants, eq(users.restaurantId, restaurants.id)).where(where);
  const total = Number(countRow?.total ?? 0);
  const pageCount = Math.ceil(total / parsed.pageSize);
  const page = Math.min(parsed.page, Math.max(1, pageCount));
  const rows = await db.select({
    id: users.id, name: users.name, phone: users.phone, email: users.email,
    role: users.role, isActive: users.isActive, restaurantId: users.restaurantId,
    restaurantName: restaurants.name, cityName: cities.name, citySlug: restaurants.citySlug,
    createdAt: users.createdAt, updatedAt: users.updatedAt,
  }).from(users).leftJoin(restaurants, eq(users.restaurantId, restaurants.id)).leftJoin(cities, eq(restaurants.citySlug, cities.slug))
    .where(where).orderBy(desc(users.createdAt), desc(users.id)).limit(parsed.pageSize).offset((page - 1) * parsed.pageSize);

  return {
    users: rows.map((row): GlobalUser => ({ ...row, role: row.role, isActive: row.isActive === true })),
    total, page, pageSize: parsed.pageSize, pageCount: Math.max(1, pageCount),
    cities: await db.selectDistinct({ slug: restaurants.citySlug, name: cities.name }).from(restaurants)
      .leftJoin(cities, eq(restaurants.citySlug, cities.slug)).orderBy(asc(cities.name)),
  };
}

export async function getGlobalUserDetail(userId: string) {
  await checkGodMode();
  const id = userIdSchema.parse(userId);
  const [row] = await db.select({
    id: users.id, name: users.name, phone: users.phone, email: users.email,
    role: users.role, isActive: users.isActive, restaurantId: users.restaurantId,
    restaurantName: restaurants.name,
    cityName: cities.name, citySlug: restaurants.citySlug, restaurantActive: restaurants.isActive,
    createdAt: users.createdAt, updatedAt: users.updatedAt,
    managerPermissions: staffPermissions.permissions, maxDiscountPercentage: staffPermissions.maxDiscountPercentage,
  }).from(users).leftJoin(restaurants, eq(users.restaurantId, restaurants.id)).leftJoin(cities, eq(restaurants.citySlug, cities.slug))
    .leftJoin(staffPermissions, eq(staffPermissions.userId, users.id)).where(eq(users.id, id)).limit(1);
  if (!row) throw new Error("User no longer exists.");
  const parsedPermissions = RBACMatrixSchema.safeParse(row.managerPermissions);
  const activity = await db.select({ action: activityLog.action, createdAt: activityLog.createdAt })
    .from(activityLog).where(and(eq(activityLog.targetType, "user"), eq(activityLog.targetId, id)))
    .orderBy(desc(activityLog.createdAt), desc(activityLog.id)).limit(10);
  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    email: row.email,
    role: row.role,
    isActive: row.isActive === true,
    restaurantId: row.restaurantId,
    restaurantName: row.restaurantName,
    cityName: row.cityName,
    citySlug: row.citySlug,
    restaurantActive: row.restaurantActive === true,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    maxDiscountPercentage: row.role === "manager" && parsedPermissions.success ? row.maxDiscountPercentage ?? 0 : null,
    permissionsSummary: row.role === "admin" ? "Full restaurant access" : row.role === "manager"
      ? parsedPermissions.success ? Object.entries(parsedPermissions.data).flatMap(([domain, values]) => Object.entries(values).filter(([, allowed]) => allowed).map(([action]) => `${domain}: ${action}`)) : "Manager permissions need review"
      : row.role === "customer" ? "Customer account; no restaurant staff permissions" : `${row.role} portal access; fixed by role`,
    activity,
  };
}

export async function getAllRestaurantsForSelect() {
  await checkGodMode();
  return db.select({ id: restaurants.id, name: restaurants.name, slug: restaurants.slug, citySlug: restaurants.citySlug, isActive: restaurants.isActive })
    .from(restaurants).orderBy(asc(restaurants.name));
}

export async function createAdminUser(input: CreateAdminUserInput) {
  const actor = await checkGodMode();
  const parsed = createAdminUserSchema.parse(input);
  const passwordHash = await hash(parsed.password, 12);
  const created = await db.transaction(async (tx) => {
    const tenants = await lockTenantRows(tx, [parsed.restaurantId]);
    if (!tenants.get(parsed.restaurantId)?.isActive) throw new Error("Choose an active restaurant for the new account.");
    const duplicate = await tx.select({ id: users.id }).from(users)
      .where(or(eq(users.phone, parsed.phone), sql`lower(${users.email}) = ${parsed.email}`)).limit(1);
    if (duplicate.length) throw new Error("That email or phone is already linked to an Eats account. Find and transfer the existing account instead.");
    const [createdUser] = await tx.insert(users).values({
      name: parsed.name, email: parsed.email, phone: parsed.phone, passwordHash,
      role: parsed.role, restaurantId: parsed.restaurantId, isActive: true, sessionVersion: 1,
    }).returning({ id: users.id, name: users.name, email: users.email, phone: users.phone, role: users.role, restaurantId: users.restaurantId, isActive: users.isActive, createdAt: users.createdAt });
    if (parsed.role === "manager") await tx.insert(staffPermissions).values({ userId: createdUser.id, permissions: DEFAULT_RBAC_MATRIX, maxDiscountPercentage: 0 });
    await writeAudit(tx, actor.id, "platform.user.created", createdUser.id, { role: parsed.role, restaurantId: parsed.restaurantId, isActive: true });
    return createdUser;
  });
  revalidateUserSurfaces(parsed.restaurantId);
  return created;
}

export async function updateUserRole(input: z.input<typeof roleChangeInput>) {
  const actor = await checkGodMode();
  const parsed = roleChangeInput.parse(input);
  const oldRestaurantId = parsed.expected.restaurantId;
  await db.transaction(async (tx) => {
    await lockTenantRows(tx, [oldRestaurantId]);
    const target = await lockedTarget(tx, parsed.userId);
    const current = expectCurrent(target, parsed.expected);
    if (current.role === parsed.nextRole) throw new Error("This account already has that role.");
    await ensureNoActiveAssignments(tx, target.id, current.restaurantId, current.role);
    await ensureAdminReplacement(tx, current, parsed.nextRole);
    await tx.update(users).set({ role: parsed.nextRole, sessionVersion: sql`${users.sessionVersion} + 1`, updatedAt: new Date() }).where(eq(users.id, target.id));
    if (current.role === "manager" && parsed.nextRole !== "manager") await tx.delete(staffPermissions).where(eq(staffPermissions.userId, target.id));
    if (parsed.nextRole === "manager" && current.role !== "manager") {
      await tx.delete(staffPermissions).where(eq(staffPermissions.userId, target.id));
      await tx.insert(staffPermissions).values({ userId: target.id, permissions: DEFAULT_RBAC_MATRIX, maxDiscountPercentage: 0 });
    }
    await writeAudit(tx, actor.id, "platform.user.role_changed", target.id, { previousRole: current.role, nextRole: parsed.nextRole, restaurantId: current.restaurantId, reason: parsed.reason });
  });
  revalidateUserSurfaces(oldRestaurantId);
  return { success: true };
}

export async function toggleUserActive(input: z.input<typeof userStatusInput>) {
  const actor = await checkGodMode();
  const parsed = userStatusInput.parse(input);
  const restaurantId = parsed.expected.restaurantId;
  await db.transaction(async (tx) => {
    await lockTenantRows(tx, [restaurantId]);
    const target = await lockedTarget(tx, parsed.userId);
    const current = expectCurrent(target, parsed.expected);
    if (current.isActive === parsed.isActive) throw new Error("This account already has the requested access state.");
    if (!parsed.isActive) {
      await ensureNoActiveAssignments(tx, target.id, restaurantId, current.role);
      await ensureAdminReplacement(tx, current, undefined, false);
    } else {
      const [tenant] = await tx.select({ isActive: restaurants.isActive }).from(restaurants).where(eq(restaurants.id, restaurantId));
      if (!tenant?.isActive) throw new Error("Reactivate the restaurant before restoring this account.");
    }
    await tx.update(users).set({ isActive: parsed.isActive, sessionVersion: sql`${users.sessionVersion} + 1`, updatedAt: new Date() }).where(eq(users.id, target.id));
    await writeAudit(tx, actor.id, parsed.isActive ? "platform.user.reactivated" : "platform.user.disabled", target.id, { role: current.role, previousIsActive: current.isActive, nextIsActive: parsed.isActive, restaurantId, reason: parsed.reason });
  });
  revalidateUserSurfaces(restaurantId);
  return { success: true };
}

export async function transferUserRestaurant(input: z.input<typeof transferInput>) {
  const actor = await checkGodMode();
  const parsed = transferInput.parse(input);
  const sourceId = parsed.expected.restaurantId;
  if (sourceId === parsed.destinationRestaurantId) throw new Error("Choose a different restaurant.");
  await db.transaction(async (tx) => {
    const tenantMap = await lockTenantRows(tx, [sourceId, parsed.destinationRestaurantId]);
    if (!tenantMap.get(parsed.destinationRestaurantId)?.isActive) throw new Error("Choose an active destination restaurant.");
    const target = await lockedTarget(tx, parsed.userId);
    const current = expectCurrent(target, parsed.expected);
    await ensureNoActiveAssignments(tx, target.id, sourceId, current.role);
    await ensureAdminReplacement(tx, current);
    await tx.update(users).set({ restaurantId: parsed.destinationRestaurantId, sessionVersion: sql`${users.sessionVersion} + 1`, updatedAt: new Date() }).where(eq(users.id, target.id));
    if (current.role === "manager") {
      await tx.delete(staffPermissions).where(eq(staffPermissions.userId, target.id));
      await tx.insert(staffPermissions).values({ userId: target.id, permissions: DEFAULT_RBAC_MATRIX, maxDiscountPercentage: 0 });
    }
    await writeAudit(tx, actor.id, "platform.user.tenant_transferred", target.id, { role: current.role, previousRestaurantId: sourceId, nextRestaurantId: parsed.destinationRestaurantId, reason: parsed.reason });
  });
  revalidateUserSurfaces(sourceId, parsed.destinationRestaurantId);
  return { success: true };
}

export async function revokeAllSessions(input: { userId: string; expected: AccessSnapshot; reason: string }) {
  const actor = await checkGodMode();
  const parsed = z.object({ userId: userIdSchema, expected: accessSnapshotSchema, reason: reasonSchema }).parse(input);
  await db.transaction(async (tx) => {
    await lockTenantRows(tx, [parsed.expected.restaurantId]);
    const target = await lockedTarget(tx, parsed.userId);
    const current = expectCurrent(target, parsed.expected);
    await tx.update(users).set({ sessionVersion: sql`${users.sessionVersion} + 1`, updatedAt: new Date() }).where(eq(users.id, target.id));
    await writeAudit(tx, actor.id, "platform.user.sessions_revoked", target.id, { role: current.role, restaurantId: current.restaurantId, reason: parsed.reason });
  });
  revalidateUserSurfaces(parsed.expected.restaurantId);
  return { success: true };
}

// ─── Impersonation ────────────────────────────────────────────────────────────

export async function impersonateTenantAdmin(restaurantId: string, reason: string) {
  const callerSession = await checkGodMode();
  const tenantId = userIdSchema.parse(restaurantId);
  const normalizedReason = z.string().trim().min(8).max(500).parse(reason);
  const [adminUser] = await db.select({ id: users.id, email: users.email, name: users.name, restaurantId: users.restaurantId, sessionVersion: users.sessionVersion })
    .from(users).innerJoin(restaurants, eq(users.restaurantId, restaurants.id))
    .where(and(eq(users.restaurantId, tenantId), eq(restaurants.isActive, true), eq(users.role, "admin"), eq(users.isActive, true)))
    .orderBy(asc(users.createdAt), asc(users.id)).limit(1);
  if (!adminUser) throw new Error("No active admin user found for this restaurant.");
  await db.insert(activityLog).values({ userId: null, action: "platform.impersonation.started", targetType: "restaurant", targetId: tenantId, metadata: { reason: normalizedReason, targetAdminId: adminUser.id, actorPlatformAdminId: callerSession.id } });
  const impersonationPayload: SessionPayload = {
    id: adminUser.id, email: adminUser.email ?? "", role: "admin", name: adminUser.name,
    restaurantId: adminUser.restaurantId, restaurantName: "Impersonated Tenant", sessionVersion: adminUser.sessionVersion,
    permissions: {
      orders: { read: true, create: true, update: true, delete: true }, menu: { read: true, create: true, update: true, delete: true },
      staff: { read: true, create: true, update: true, delete: true }, finance: { read: true, create: true, update: true, delete: true },
      coupons: { read: true, create: true, update: true, delete: true }, inventory: { read: true, create: true, update: true, delete: true },
      whatsapp: { read: true, create: true, update: true, delete: true }, maxDiscountPercentage: 100,
    },
  };
  const token = await signToken(impersonationPayload);
  const cookieStore = await cookies();
  const currentToken = cookieStore.get("cc_session")?.value;
  if (currentToken) cookieStore.set("cc_impersonation_return", currentToken, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 60 * 60 });
  cookieStore.set("cc_session", token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 60 * 60 });
  return { redirectTo: "/admin/dashboard" };
}

export async function exitImpersonation() {
  const cookieStore = await cookies();
  const returnToken = cookieStore.get("cc_impersonation_return")?.value;
  const session = returnToken ? await verifyToken(returnToken) : null;
  if (!returnToken || !session || session.role !== "super-admin") {
    cookieStore.delete("cc_session"); cookieStore.delete("cc_impersonation_return");
    throw new Error("The original platform admin session is no longer valid. Please sign in again.");
  }
  const platformAdmin = await db.query.platformAdmins.findFirst({ where: eq(platformAdmins.id, session.id), columns: { isActive: true, sessionVersion: true } });
  if (!platformAdmin?.isActive || platformAdmin.sessionVersion !== session.sessionVersion) {
    cookieStore.delete("cc_session"); cookieStore.delete("cc_impersonation_return");
    throw new Error("The original platform admin session is no longer valid. Please sign in again.");
  }
  await db.insert(activityLog).values({ userId: null, action: "platform.impersonation.ended", targetType: "platform_admin", targetId: session.id, metadata: { actorPlatformAdminId: session.id } });
  cookieStore.set("cc_session", returnToken, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 7 * 24 * 60 * 60 });
  cookieStore.delete("cc_impersonation_return");
  return { redirectTo: "/super-admin/restaurants" };
}
