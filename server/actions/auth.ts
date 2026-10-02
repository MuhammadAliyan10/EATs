// server/actions/auth.ts
"use server";

import { db } from "@/database/db";
import { eq, sql } from "drizzle-orm";
import { users, staffPermissions, platformAdmins } from "@/database/schema";
import { verifyPassword } from "@/lib/auth/password";
import { createSession, deleteSession, getSession, PORTAL_ROUTES, type UserRole, type TenantRole, type SessionPayload } from "@/lib/auth/session";
import { RBACMatrixSchema, DEFAULT_RBAC_MATRIX } from "@/lib/auth/rbac";
import { loginSchema, type LoginInput } from "@/lib/validations/auth";
import { clearLoginAttempts, consumeLoginAttempt } from "@/lib/auth/rate-limit";

const STAFF_ROLES: UserRole[] = ["admin", "manager", "kitchen", "waiter", "rider"];

export interface LoginResponseSuccess {
  success: true;
  redirectTo: string;
  restaurantId: string | null;
}

export interface LoginResponseError {
  error: string;
}

export type LoginResponse = LoginResponseSuccess | LoginResponseError;

function isMissingRateLimitTable(error: unknown): boolean {
  const visited = new Set<object>();
  let current: unknown = error;

  while (typeof current === "object" && current !== null && !visited.has(current)) {
    visited.add(current);
    const candidate = current as { code?: unknown; message?: unknown; cause?: unknown };
    if (
      candidate.code === "42P01" &&
      typeof candidate.message === "string" &&
      candidate.message.includes("auth_rate_limits")
    ) {
      return true;
    }
    current = candidate.cause;
  }

  return false;
}

function authFailureDiagnostics(error: unknown): Array<{ name: string; code?: string }> {
  const diagnostics: Array<{ name: string; code?: string }> = [];
  const visited = new Set<object>();
  let current: unknown = error;

  while (typeof current === "object" && current !== null && !visited.has(current) && diagnostics.length < 5) {
    visited.add(current);
    const candidate = current as { name?: unknown; code?: unknown; cause?: unknown };
    const code = typeof candidate.code === "string" && /^[A-Z0-9_]+$/.test(candidate.code)
      ? candidate.code
      : undefined;
    diagnostics.push({
      name: typeof candidate.name === "string" ? candidate.name : "Error",
      ...(code ? { code } : {}),
    });
    current = candidate.cause;
  }

  return diagnostics;
}

function loginFailureResponse(label: string, error: unknown): LoginResponseError {
  if (isMissingRateLimitTable(error)) {
    console.error(`${label}: auth_rate_limits table is missing. Apply the pending database migrations.`);
    return {
      error: process.env.NODE_ENV === "development"
        ? "Database update required: apply the pending migrations, then try again."
        : "Sign-in is temporarily unavailable. Please contact support.",
    };
  }

  // Keep credentials, SQL text, and query parameters out of logs while making
  // operational failures (for example, DB timeouts or missing relations)
  // distinguishable from normal invalid-credential responses.
  console.error(`${label}: authentication failed unexpectedly.`, authFailureDiagnostics(error));
  return { error: "An unexpected error occurred. Please try again later." };
}

export async function loginStaff(
  data: LoginInput
): Promise<LoginResponse> {
  try {
    const parsed = loginSchema.safeParse(data);
    if (!parsed.success) return { error: "Invalid input fields." };

    const { email, password } = parsed.data;
    if (!(await consumeLoginAttempt("staff", email))) {
      return { error: "Too many sign-in attempts. Try again in 15 minutes." };
    }

    const user = await db.query.users.findFirst({
      where: sql`lower(${users.email}) = ${email}`,
      with: { restaurant: { columns: { name: true } } },
    });

    if (!user || !user.passwordHash || !user.isActive) {
      return { error: "Invalid credentials or account is inactive." };
    }

    if (!STAFF_ROLES.includes(user.role as UserRole)) {
      return { error: "This account does not have portal access." };
    }

    const isValid = await verifyPassword(password, user.passwordHash);
    if (!isValid) return { error: "Invalid credentials or account is inactive." };

    const ALL_TRUE = { read: true, create: true, update: true, delete: true };
    const ADMIN_PERMS = {
      menu: ALL_TRUE, finance: ALL_TRUE, coupons: ALL_TRUE, 
      inventory: ALL_TRUE, staff: ALL_TRUE, orders: ALL_TRUE, whatsapp: ALL_TRUE,
      maxDiscountPercentage: 100,
    };
    
    // Build permissions — admin gets all, manager loads from DB, others get none
    let permissions = { ...DEFAULT_RBAC_MATRIX, maxDiscountPercentage: 0 };
    if (user.role === "admin") {
      permissions = ADMIN_PERMS;
    } else if (user.role === "manager") {
      const perms = await db.query.staffPermissions.findFirst({
        where: eq(staffPermissions.userId, user.id),
      });
      if (perms) {
        const parsedMatrix = RBACMatrixSchema.catch(DEFAULT_RBAC_MATRIX).parse(perms.permissions || {});
        permissions = {
          ...parsedMatrix,
          maxDiscountPercentage: perms.maxDiscountPercentage,
        };
      } else {
        permissions = { ...DEFAULT_RBAC_MATRIX, maxDiscountPercentage: 0 };
      }
    }

    if (!user.restaurantId) {
      return { error: "Configuration Error: Tenant user has no assigned restaurant." };
    }

    const payload: SessionPayload = {
      id:             user.id,
      email:          user.email!,
      role:           user.role as TenantRole,
      name:           user.name,
      restaurantId:   user.restaurantId,
      restaurantName: user.restaurant?.name ?? "Classy Crave",
      sessionVersion: user.sessionVersion,
      permissions,
    };

    await createSession(payload);
    try { await clearLoginAttempts("staff", email); } catch { console.error("Unable to clear staff login throttle."); }

    return {
      success:    true,
      redirectTo: PORTAL_ROUTES[user.role as TenantRole],
      restaurantId: user.restaurantId,
    };
  } catch (error) {
    return loginFailureResponse("[LOGIN_ERROR]", error);
  }
}

export async function getCurrentSession() {
  return await getSession();
}

// Kept for backward compat — delegates to loginStaff
export async function loginAdmin(data: LoginInput): Promise<LoginResponse> {
  return loginStaff(data);
}

export async function logoutStaff() {
  await deleteSession();
  return { success: true };
}

// Keep old name for backward compat
export async function logoutAdmin() {
  return logoutStaff();
}

export async function loginPlatformAdmin(
  data: LoginInput
): Promise<LoginResponse> {
  try {
    const parsed = loginSchema.safeParse(data);
    if (!parsed.success) return { error: "Invalid input fields." };

    const { email, password } = parsed.data;
    if (!(await consumeLoginAttempt("platform", email))) {
      return { error: "Too many sign-in attempts. Try again in 15 minutes." };
    }

    const adminUser = await db.query.platformAdmins.findFirst({
      where: eq(platformAdmins.email, email),
    });

    if (!adminUser || !adminUser.passwordHash || !adminUser.isActive) {
      return { error: "Invalid credentials or account is inactive." };
    }

    const isValid = await verifyPassword(password, adminUser.passwordHash);
    if (!isValid) return { error: "Invalid credentials or account is inactive." };

    const payload: SessionPayload = {
      id:             adminUser.id,
      email:          adminUser.email!,
      role:           "super-admin",
      name:           adminUser.name,
      sessionVersion: adminUser.sessionVersion,
    };

    await createSession(payload);
    try { await clearLoginAttempts("platform", email); } catch { console.error("Unable to clear platform login throttle."); }

    return {
      success:    true,
      redirectTo: PORTAL_ROUTES["super-admin"],
      restaurantId: null,
    };
  } catch (error) {
    return loginFailureResponse("[PLATFORM_LOGIN_ERROR]", error);
  }
}
