"use server";

import { db } from "@/database/db";
import { getSession, createSession, signToken } from "@/lib/auth/session";
import { users, restaurants } from "@/database/schema";
import { eq, ilike, or, and, desc, count, sql, isNull, isNotNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { hash } from "bcryptjs";
import { redirect } from "next/navigation";
import type { SessionPayload } from "@/lib/auth/session";
import { cookies } from "next/headers";
import { alias } from "drizzle-orm/pg-core";

async function checkGodMode() {
  const session = await getSession();
  if (!session || session.role !== "super-admin") {
    throw new Error("Unauthorized: God Mode Required");
  }
  return session;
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

  const { search = "", roleFilter = "all", tenantFilter = "all", page = 1, pageSize = 20 } = opts;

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
    conditions.push(eq(users.role, roleFilter as any));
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

  if (!input.restaurantId) {
    throw new Error("You must select a restaurant. There can only be one Super Admin.");
  }

  const existing = await db.query.users.findFirst({
    where: or(eq(users.phone, input.phone), eq(users.email, input.email)),
  });

  if (existing) {
    throw new Error(`A user with this phone or email already exists (ID: ${existing.id})`);
  }

  const passwordHash = await hash(input.password, 12);

  const [newUser] = await db.insert(users).values({
    name:           input.name,
    email:          input.email,
    phone:          input.phone,
    passwordHash,
    role:           input.role,
    restaurantId:   input.restaurantId,
    isActive:       true,
    sessionVersion: 1,
  }).returning();

  revalidatePath("/super-admin/users");
  return newUser;
}

export async function toggleUserActive(userId: string, isActive: boolean) {
  await checkGodMode();

  const target = await db.query.users.findFirst({ where: eq(users.id, userId) });
  if (!target) throw new Error("User not found");
  if (target.role === "admin" && target.restaurantId === null) {
    throw new Error("Cannot suspend a super-admin user.");
  }

  await db.update(users)
    .set({ isActive, sessionVersion: isActive ? undefined : users.sessionVersion })
    .where(eq(users.id, userId));

  if (!isActive) {
    const current = await db.query.users.findFirst({ where: eq(users.id, userId) });
    if (current) {
      await db.update(users)
        .set({ sessionVersion: (current.sessionVersion ?? 0) + 1 })
        .where(eq(users.id, userId));
    }
  }

  revalidatePath("/super-admin/users");
  return { success: true };
}

export async function updateUserRole(userId: string, role: string) {
  await checkGodMode();

  const target = await db.query.users.findFirst({ where: eq(users.id, userId) });
  if (!target) throw new Error("User not found");
  if (target.role === "admin" && target.restaurantId === null) {
    throw new Error("Cannot change role of a super-admin user.");
  }

  await db.update(users)
    .set({
      role: role as any,
      sessionVersion: users.sessionVersion,
    })
    .where(eq(users.id, userId));

  const current = await db.query.users.findFirst({ where: eq(users.id, userId) });
  if (current) {
    await db.update(users)
      .set({ sessionVersion: (current.sessionVersion ?? 0) + 1 })
      .where(eq(users.id, userId));
  }

  revalidatePath("/super-admin/users");
  return { success: true };
}

export async function revokeAllSessions(userId: string) {
  await checkGodMode();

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

  const target = await db.query.users.findFirst({ where: eq(users.id, userId) });
  if (!target) throw new Error("User not found");
  if (target.role === "admin" && target.restaurantId === null) {
    throw new Error("Cannot delete a super-admin user.");
  }

  await db.delete(users).where(eq(users.id, userId));
  revalidatePath("/super-admin/users");
  return { success: true };
}

// ─── Impersonation ────────────────────────────────────────────────────────────

export async function impersonateTenantAdmin(restaurantId: string) {
  const callerSession = await checkGodMode();

  const adminUser = await db.query.users.findFirst({
    where: and(
      eq(users.restaurantId, restaurantId),
      eq(users.role, "admin"),
      eq(users.isActive, true)
    ),
  });

  if (!adminUser) throw new Error("No active admin user found for this restaurant.");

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
  if (returnToken) {
    cookieStore.set("cc_session", returnToken, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 7 * 24 * 60 * 60 });
    cookieStore.delete("cc_impersonation_return");
  }
  return { redirectTo: "/super-admin/restaurants" };
}
