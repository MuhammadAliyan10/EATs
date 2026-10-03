// server/actions/auth.ts
"use server";

import { db } from "@/database/db";
import { and, eq, inArray, sql } from "drizzle-orm";
import { users, staffPermissions, platformAdmins, tenantSettings } from "@/database/schema";
import { verifyPassword } from "@/lib/auth/password";
import { createSession, deleteSession, getSession, PORTAL_ROUTES, type TenantRole, type SessionPayload } from "@/lib/auth/session";
import { RBACMatrixSchema, DEFAULT_RBAC_MATRIX } from "@/lib/auth/rbac";
import { loginEmailSchema, loginSchema, type LoginInput } from "@/lib/validations/auth";
import { clearLoginAttempts, consumeLoginAttempt, consumeLoginEmailLookup } from "@/lib/auth/rate-limit";

const STAFF_ROLES = ["admin", "manager", "kitchen", "waiter", "rider"] as const satisfies readonly TenantRole[];
// Fixed bcrypt hash keeps unknown-email attempts on the same expensive path as real accounts.
const DUMMY_PASSWORD_HASH = "$2b$12$GZdFyH700bnL5C60fQwNaOidrT.Qq2uXqSP1S3RE54aYl.CaVX20a";

export interface LoginResponseSuccess {
  success: true;
  redirectTo: string;
  restaurantId: string | null;
}

export interface LoginResponseError {
  error: string;
}

export type LoginResponse = LoginResponseSuccess | LoginResponseError;

export type LoginEmailCheckResponse = { exists: boolean } | LoginResponseError;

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
    return { error: "Unable to sign in right now. Please try again later." };
  }

  // Keep credentials, SQL text, and query parameters out of logs while making
  // operational failures (for example, DB timeouts or missing relations)
  // distinguishable from normal invalid-credential responses.
  console.error(`${label}: authentication failed unexpectedly.`, authFailureDiagnostics(error));
  return { error: "Unable to sign in right now. Please try again later." };
}

async function checkLoginEmail(scope: "staff" | "platform", rawEmail: string): Promise<LoginEmailCheckResponse> {
  const parsed = loginEmailSchema.safeParse(rawEmail);
  if (!parsed.success) return { error: "Enter a valid email address." };

  try {
    if (!(await consumeLoginEmailLookup(scope, parsed.data))) {
      console.warn("[AUTH_EMAIL_LOOKUP_RATE_LIMIT]", { scope });
      return { error: "Too many checks. Please wait a few minutes and try again." };
    }

    if (scope === "platform") {
      const account = await db.query.platformAdmins.findFirst({
        columns: { id: true },
        where: sql`lower(${platformAdmins.email}) = ${parsed.data}`,
      });
      return { exists: Boolean(account) };
    }

    const [account] = await db.select({ id: users.id })
      .from(users)
      .where(and(
        sql`lower(${users.email}) = ${parsed.data}`,
        inArray(users.role, STAFF_ROLES),
      ))
      .limit(1);
    return { exists: Boolean(account) };
  } catch (error) {
    console.error("[AUTH_EMAIL_LOOKUP_ERROR]", { scope, diagnostics: authFailureDiagnostics(error) });
    return { error: "Unable to verify that email right now. Please try again." };
  }
}

export async function checkStaffLoginEmail(email: string): Promise<LoginEmailCheckResponse> {
  return checkLoginEmail("staff", email);
}

export async function checkPlatformLoginEmail(email: string): Promise<LoginEmailCheckResponse> {
  return checkLoginEmail("platform", email);
}

export async function loginStaff(
  data: LoginInput
): Promise<LoginResponse> {
  try {
    const parsed = loginSchema.safeParse(data);
    if (!parsed.success) return { error: "Enter a valid email address and password." };

    const { email, password } = parsed.data;
    if (!(await consumeLoginAttempt("staff", email))) {
      console.warn("[AUTH_RATE_LIMIT]", { scope: "staff" });
      return { error: "Too many sign-in attempts. Please wait 15 minutes and try again." };
    }

    const user = await db.query.users.findFirst({
      where: sql`lower(${users.email}) = ${email}`,
      with: { restaurant: { columns: { name: true, isActive: true } } },
    });

    const isValid = await verifyPassword(password, user?.passwordHash ?? DUMMY_PASSWORD_HASH);
    if (!user || !user.passwordHash || !isValid || !STAFF_ROLES.includes(user.role as typeof STAFF_ROLES[number])) {
      console.warn("[AUTH_FAILURE]", { scope: "staff", reason: "invalid_credentials" });
      return { error: "Invalid email or password." };
    }
    if (!user.isActive) {
      console.warn("[AUTH_FAILURE]", { scope: "staff", reason: "inactive_user" });
      return { error: "Your account is inactive. Contact your restaurant administrator." };
    }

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

    if (!user.restaurantId) return { error: "Invalid email or password." };
    if (!user.restaurant?.isActive) {
      const [setupState] = user.role === "admin"
        ? await db.select({ value: tenantSettings.value }).from(tenantSettings)
          .where(sql`${tenantSettings.restaurantId} = ${user.restaurantId} and ${tenantSettings.key} = 'onboarding_status'`).limit(1)
        : [];
      if (setupState?.value !== "setup") {
        console.warn("[AUTH_FAILURE]", { scope: "staff", reason: "inactive_restaurant" });
        return { error: "This restaurant account is currently unavailable. Contact your restaurant owner." };
      }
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
    console.info("[AUTH_SUCCESS]", { scope: "staff", role: user.role });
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
  console.info("[AUTH_LOGOUT]", { scope: "session" });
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
    if (!parsed.success) return { error: "Unable to sign in with those credentials." };

    const { email, password } = parsed.data;
    if (!(await consumeLoginAttempt("platform", email))) {
      console.warn("[AUTH_RATE_LIMIT]", { scope: "platform" });
      return { error: "Too many sign-in attempts. Please wait 15 minutes and try again." };
    }

    const adminUser = await db.query.platformAdmins.findFirst({
      where: sql`lower(${platformAdmins.email}) = ${email}`,
    });

    const isValid = await verifyPassword(password, adminUser?.passwordHash ?? DUMMY_PASSWORD_HASH);
    if (!adminUser || !adminUser.passwordHash || !isValid || !adminUser.isActive) {
      console.warn("[AUTH_FAILURE]", { scope: "platform", reason: "invalid_credentials" });
      return { error: "Unable to sign in with those credentials." };
    }

    const payload: SessionPayload = {
      id:             adminUser.id,
      email:          adminUser.email!,
      role:           "super-admin",
      name:           adminUser.name,
      sessionVersion: adminUser.sessionVersion,
    };

    await createSession(payload);
    console.info("[AUTH_SUCCESS]", { scope: "platform" });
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
