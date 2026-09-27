"use server";

import { db } from "@/database/db";
import { getSession, createSession, signToken } from "@/lib/auth/session";
import { users, restaurants } from "@/database/schema";
import { eq, ilike, or, and, desc, count, isNull, isNotNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { hash } from "bcryptjs";
import { redirect } from "next/navigation";
import type { SessionPayload } from "@/lib/auth/session";
import { cookies } from "next/headers";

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

  const allUsers = await db.query.users.findMany({
    orderBy: [desc(users.createdAt)],
  });

  const allRestaurants = await db.query.restaurants.findMany({
    columns: { id: true, name: true },
  });

  const restaurantMap = new Map(allRestaurants.map(r => [r.id, r.name]));

  let filtered = allUsers.map((u): GlobalUser => ({
    id:             u.id,
    name:           u.name,
    phone:          u.phone,
    email:          u.email ?? null,
    role:           u.role,
    isActive:       u.isActive,
    restaurantId:   u.restaurantId ?? null,
    restaurantName: u.restaurantId ? (restaurantMap.get(u.restaurantId) ?? null) : null,
    sessionVersion: u.sessionVersion,
    createdAt:      u.createdAt ?? null,
  }));

  if (search) {
    const q = search.toLowerCase();
    filtered = filtered.filter(u =>
      u.name.toLowerCase().includes(q) ||
      u.phone.includes(q) ||
      (u.email ?? "").toLowerCase().includes(q)
    );
  }

  if (roleFilter !== "all") {
    filtered = filtered.filter(u => u.role === roleFilter);
  }

  if (tenantFilter !== "all") {
    filtered = filtered.filter(u => u.restaurantId === tenantFilter);
  }

  const total = filtered.length;
  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize);

  return { users: paginated, total, page, pageSize };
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

  // Increment sessionVersion to instantly revoke all existing tokens
  await db.update(users)
    .set({ isActive, sessionVersion: isActive ? undefined : users.sessionVersion })
    .where(eq(users.id, userId));

  // Always bump sessionVersion on suspend to kill live sessions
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
      // Bump session version to force re-login with new permissions
      sessionVersion: users.sessionVersion,
    })
    .where(eq(users.id, userId));

  // Force re-login by bumping version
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

  // Safety: prevent deleting super admin users (restaurantId null + role admin)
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

  // Find the primary admin for the target restaurant
  const adminUser = await db.query.users.findFirst({
    where: and(
      eq(users.restaurantId, restaurantId),
      eq(users.role, "admin"),
      eq(users.isActive, true)
    ),
  });

  if (!adminUser) throw new Error("No active admin user found for this restaurant.");

  // Create a short-lived impersonation token (1 hour, not 7 days)
  const impersonationPayload: SessionPayload = {
    id:             adminUser.id,
    email:          adminUser.email ?? "",
    role:           "admin",
    name:           adminUser.name,
    restaurantId:   adminUser.restaurantId,
    restaurantName: "Impersonated Tenant", // Added to satisfy TenantSession requirements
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

  // Write a temp token to a separate cookie so original super-admin session is preserved
  const token = await signToken(impersonationPayload);
  const cookieStore = await cookies();
  // Store current super-admin session for restoration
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
