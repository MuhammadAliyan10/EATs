// lib/auth/session.ts
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { cache } from "react";
import { hasPermission, type RBACMatrix, type RBACDomain, type RBACAction } from "./rbac";
import { db } from "@/database/db";
import { activityLog, platformAdmins, restaurants, tenantSettings, users } from "@/database/schema";
import { and, eq, sql } from "drizzle-orm";
import { parseSessionClaims } from "./session-payload";

export type PlatformRole = "super-admin";
export type TenantRole = "admin" | "manager" | "kitchen" | "waiter" | "rider" | "customer";
export type UserRole = PlatformRole | TenantRole;

export interface BaseSession {
  id:             string;
  email:          string;
  name:           string;
  sessionVersion: number;
}

export interface PlatformSession extends BaseSession {
  role: PlatformRole;
  restaurantId?: never;
  restaurantName?: never;
  permissions?: never;
}

export interface TenantSession extends BaseSession {
  role: TenantRole;
  restaurantId: string;
  restaurantName: string;
  permissions: RBACMatrix & { maxDiscountPercentage: number };
}

export type SessionPayload = PlatformSession | TenantSession;

export const PORTAL_ROUTES: Record<UserRole, string> = {
  "super-admin": "/super-admin",
  admin:    "/admin/dashboard",
  manager:  "/admin/dashboard",
  kitchen:  "/kitchen",
  waiter:   "/waiter",
  rider:    "/rider",
  customer: "/",
};

// Roles that are permitted inside /admin/*
export const ADMIN_PORTAL_ROLES: UserRole[] = ["admin", "manager"];

function getJwtKey(): Uint8Array {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error("FATAL: JWT_SECRET environment variable is missing.");
  return new TextEncoder().encode(secret);
}

export async function signToken(payload: SessionPayload): Promise<string> {
  return await new SignJWT({ ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(getJwtKey());
}

export async function verifyToken(token: string): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getJwtKey(), { algorithms: ["HS256"] });
    return parseSessionClaims(payload);
  } catch {
    return null;
  }
}

export async function createSession(payload: SessionPayload): Promise<void> {
  const token = await signToken(payload);
  const cookieStore = await cookies();
  cookieStore.set("cc_session", token, {
    httpOnly: true,
    secure:   process.env.NODE_ENV === "production",
    sameSite: "lax",
    path:     "/",
    maxAge:   7 * 24 * 60 * 60,
  });
}

export async function deleteSession(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete("cc_session");
  // Also delete the old cookie name for backward compat
  cookieStore.delete("cc_admin_session");
}

function safeDatabaseFailure(error: unknown) {
  const seen = new Set<unknown>();
  const chain: unknown[] = [];
  let current: unknown = error;
  for (let depth = 0; depth < 5 && current && !seen.has(current); depth += 1) {
    seen.add(current);
    chain.push(current);
    current = typeof current === "object" && current !== null && "cause" in current
      ? (current as { cause?: unknown }).cause
      : undefined;
  }
  const code = (value: unknown) => typeof value === "object" && value !== null && "code" in value
    ? String((value as { code?: unknown }).code ?? "").slice(0, 40) || undefined
    : undefined;
  const diagnosticError = [...chain].reverse().find((value) => value instanceof Error) as Error | undefined;
  const diagnosticCode = code(diagnosticError) ?? code(error);
  const rawMessage = diagnosticError?.message ?? "";
  const message = /failed query|\b(select|insert|update|delete)\b|\bparams\s*:/i.test(rawMessage)
    ? ""
    : rawMessage
    .replace(/(?:postgres(?:ql)?|https?):\/\/\S+/gi, "[redacted-url]")
    .replace(/\b(password|token|secret|authorization)\s*[:=]\s*\S+/gi, "$1=[redacted]")
    .slice(0, 180);
  const diagnosticText = `${message} ${String(diagnosticCode ?? "")}`.toLowerCase();
  const category = /timeout|timed out/.test(diagnosticText) ? "timeout"
    : /econnrefused|refused/.test(diagnosticText) ? "connection-refused"
    : /enotfound|dns/.test(diagnosticText) ? "dns"
    : /ssl|tls|certificate/.test(diagnosticText) ? "tls"
    : /terminated|closed|reset/.test(diagnosticText) ? "connection-closed"
    : "database-query-or-connection";
  return { name: diagnosticError?.name ?? "UnknownError", code: diagnosticCode, category, causeMessage: message || undefined };
}

async function sessionDatabaseLookup<T>(scope: string, lookup: () => Promise<T>): Promise<T> {
  try {
    return await lookup();
  } catch (error) {
    if (process.env.NODE_ENV === "development") {
      console.error("[auth] session database lookup failed", { scope, ...safeDatabaseFailure(error) });
    }
    // Keep database outages distinct from invalid sessions, while exposing a
    // serializable error to Server Component boundaries instead of Drizzle's
    // driver error object (which may contain non-serializable internals).
    throw new Error("Session verification is temporarily unavailable. Please try again.");
  }
}

export const getSession = cache(async function getSession(): Promise<SessionPayload | null> {
  const cookieStore = await cookies();
  // Support both old and new cookie names during migration
  const token = cookieStore.get("cc_session")?.value ?? cookieStore.get("cc_admin_session")?.value;
  if (!token) return null;
  const session = await verifyToken(token);
  if (!session) return null;

  // Proxy performs only an optimistic signature/role check. Every server-side
  // session read also checks the source of truth so deactivation, role changes,
  // tenant reassignment, and explicit revocation take effect immediately.
  if (session.role === "super-admin") {
    const admin = await sessionDatabaseLookup("platform-admin", () => db.query.platformAdmins.findFirst({
      columns: { isActive: true, sessionVersion: true },
      where: eq(platformAdmins.id, session.id),
    }));
    if (!admin?.isActive || admin.sessionVersion !== session.sessionVersion) return null;
  } else {
    const [user] = await sessionDatabaseLookup("tenant-user", () => db.select({
      role: users.role,
      restaurantId: users.restaurantId,
      isActive: users.isActive,
      sessionVersion: users.sessionVersion,
      restaurantActive: restaurants.isActive,
    }).from(users)
      .leftJoin(restaurants, eq(users.restaurantId, restaurants.id))
      .where(eq(users.id, session.id))
      .limit(1));
    let draftSetupAdmin = false;
    if (user?.isActive && user.restaurantActive === false && user.role === "admin" && user.restaurantId) {
      const [setupState] = await sessionDatabaseLookup("draft-setup-marker", () => db.select({ value: tenantSettings.value })
        .from(tenantSettings)
        .where(and(
          eq(tenantSettings.restaurantId, user.restaurantId),
          eq(tenantSettings.key, "onboarding_status"),
        ))
        .limit(1));

      draftSetupAdmin = setupState?.value === "setup";

      // Existing drafts created before the setup marker was introduced are
      // recognized from their audit history. A previously launched/suspended
      // tenant is never granted setup access by this compatibility path.
      if (!draftSetupAdmin && !setupState) {
        const [draftCreation] = await sessionDatabaseLookup("draft-setup-history", () => db.select({ id: activityLog.id })
          .from(activityLog)
          .where(sql`
            ${activityLog.action} = 'platform.tenant.created'
            and ${activityLog.targetType} = 'restaurant'
            and ${activityLog.targetId} = ${user.restaurantId}
            and ${activityLog.metadata}->>'initialStatus' = 'draft'
            and not exists (
              select 1 from activity_log lifecycle
              where lifecycle.target_type = 'restaurant'
                and lifecycle.target_id = ${user.restaurantId}
                and lifecycle.action in ('platform.tenant.activated', 'platform.tenant.suspended')
            )
          `)
          .limit(1));
        draftSetupAdmin = Boolean(draftCreation);
      }
    }

    if (
      !user?.isActive ||
      (!user.restaurantActive && !draftSetupAdmin) ||
      user.sessionVersion !== session.sessionVersion ||
      user.role !== session.role ||
      user.restaurantId !== session.restaurantId
    ) return null;
  }
  return session;
});

// ── Server-Action Guards ───────────────────────────────────────────────────────

/**
 * Requires an authenticated session with one of the specified roles.
 * Also performs the DB-side session_version check for instant revocation.
 */
export async function requireRole(roles: UserRole[]): Promise<SessionPayload> {
  const session = await getSession();
  if (!session) throw new Error("UNAUTHORIZED: No session.");
  if (!roles.includes(session.role)) {
    throw new Error(`UNAUTHORIZED: Role '${session.role}' is not permitted.`);
  }
  // DB check for instant revocation is done in middleware (Edge).
  // Server actions trust the middleware-verified session for performance.
  return session;
}

/** Convenience — admin or manager */
export async function requireAdmin(): Promise<SessionPayload> {
  return requireRole(["admin", "manager"]);
}

/** Convenience — platform owner only */
export async function requireSuperAdmin(): Promise<PlatformSession> {
  const session = await getSession();
  if (!session) throw new Error("UNAUTHORIZED: No session.");
  if (session.role !== "super-admin") {
    throw new Error(`UNAUTHORIZED: Role '${session.role}' is not permitted.`);
  }
  return session;
}

/** Convenience — kitchen staff */
export async function requireKitchen(): Promise<SessionPayload> {
  return requireRole(["admin", "manager", "kitchen"]);
}

/** Convenience — waiter */
export async function requireWaiter(): Promise<SessionPayload> {
  return requireRole(["admin", "manager", "waiter"]);
}

/** Convenience — rider */
export async function requireRider(): Promise<SessionPayload> {
  return requireRole(["admin", "manager", "rider"]);
}

/** Convenience — require a specific manager permission (Admins bypass) */
export async function requireManagerPermission(
  domain: RBACDomain,
  action: RBACAction
): Promise<SessionPayload> {
  const session = await requireAdmin(); // ensures they are at least admin or manager
  
  if (!hasPermission(session, domain, action)) {
    throw new Error(`UNAUTHORIZED: Missing required permission: ${domain}:${action}`);
  }
  
  return session;
}
