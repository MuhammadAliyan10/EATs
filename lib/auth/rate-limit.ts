import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { inArray, lt, sql } from "drizzle-orm";
import { db } from "@/database/db";
import { authRateLimits } from "@/database/schema";

const WINDOW_MS = 15 * 60 * 1000;
const LOGIN_LIMITS = {
  staff: { account: 5, address: 30 },
  platform: { account: 3, address: 15 },
} as const;
const LOGIN_EMAIL_LOOKUP_LIMITS = {
  staff: { account: 8, address: 60 },
  platform: { account: 5, address: 30 },
} as const;

function digest(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

async function requestAddress(): Promise<string> {
  const requestHeaders = await headers();
  // x-forwarded-for is client-influenced unless the exact trusted proxy chain
  // is configured. Use the platform-supplied single-address header; when
  // unavailable, fail closed into a shared bucket instead of allowing spoofed
  // addresses to bypass limits.
  return requestHeaders.get("x-real-ip")?.trim() || "unknown";
}

async function consume(key: string, limit: number, windowMs = WINDOW_MS): Promise<boolean> {
  const now = new Date();
  const cutoff = new Date(now.getTime() - windowMs);
  const [entry] = await db.insert(authRateLimits)
    .values({ key, windowStartedAt: now, attemptCount: 1 })
    .onConflictDoUpdate({
      target: authRateLimits.key,
      set: {
        attemptCount: sql`CASE WHEN ${authRateLimits.windowStartedAt} <= ${cutoff} THEN 1 ELSE ${authRateLimits.attemptCount} + 1 END`,
        windowStartedAt: sql`CASE WHEN ${authRateLimits.windowStartedAt} <= ${cutoff} THEN ${now} ELSE ${authRateLimits.windowStartedAt} END`,
      },
    })
    .returning({ attemptCount: authRateLimits.attemptCount });
  return (entry?.attemptCount ?? limit + 1) <= limit;
}

export async function consumeLoginAttempt(scope: "staff" | "platform", email: string): Promise<boolean> {
  const ip = await requestAddress();
  const normalizedEmail = email.trim().toLowerCase();
  const accountKey = digest(`${scope}:account:${normalizedEmail}`);
  const addressKey = digest(`${scope}:address:${ip}`);
  const limits = LOGIN_LIMITS[scope];
  const [accountAllowed, addressAllowed] = await Promise.all([
    consume(accountKey, limits.account),
    consume(addressKey, limits.address),
  ]);

  // Best-effort pruning keeps the persistent limiter table bounded without a
  // delete query on every authentication request.
  if (Math.random() < 0.01) {
    await db.delete(authRateLimits).where(lt(authRateLimits.windowStartedAt, new Date(Date.now() - 24 * 60 * 60 * 1000)));
  }
  return accountAllowed && addressAllowed;
}

/** Separate limits for the account-existence step in the progressive login flow. */
export async function consumeLoginEmailLookup(scope: "staff" | "platform", email: string): Promise<boolean> {
  const ip = await requestAddress();
  const normalizedEmail = email.trim().toLowerCase();
  const accountKey = digest(`${scope}:email-lookup:account:${normalizedEmail}`);
  const addressKey = digest(`${scope}:email-lookup:address:${ip}`);
  const limits = LOGIN_EMAIL_LOOKUP_LIMITS[scope];
  const [accountAllowed, addressAllowed] = await Promise.all([
    consume(accountKey, limits.account),
    consume(addressKey, limits.address),
  ]);

  if (Math.random() < 0.01) {
    await db.delete(authRateLimits).where(lt(authRateLimits.windowStartedAt, new Date(Date.now() - 24 * 60 * 60 * 1000)));
  }
  return accountAllowed && addressAllowed;
}

export type CustomerAuthScope = "signup" | "login" | "otp" | "recovery";

/** Rate limit both the phone identity and request address without storing either value in cleartext. */
export async function consumeCustomerAuthAttempt(
  scope: CustomerAuthScope,
  canonicalPhone: string,
  limits: { account: number; address: number },
  windowMs = WINDOW_MS,
): Promise<boolean> {
  const ip = await requestAddress();
  const accountKey = digest(`customer:${scope}:account:${canonicalPhone}`);
  const addressKey = digest(`customer:${scope}:address:${ip}`);
  const [accountAllowed, addressAllowed] = await Promise.all([
    consume(accountKey, limits.account, windowMs),
    consume(addressKey, limits.address, windowMs),
  ]);
  if (Math.random() < 0.01) {
    await db.delete(authRateLimits).where(lt(authRateLimits.windowStartedAt, new Date(Date.now() - 24 * 60 * 60 * 1000)));
  }
  return accountAllowed && addressAllowed;
}

export async function clearLoginAttempts(scope: "staff" | "platform", email: string): Promise<void> {
  const ip = await requestAddress();
  const keys = [
    digest(`${scope}:account:${email.trim().toLowerCase()}`),
    digest(`${scope}:address:${ip}`),
  ];
  await db.delete(authRateLimits).where(inArray(authRateLimits.key, keys));
}

export type PublicRateLimitScope = "checkout" | "checkout_context" | "delivery_quote" | "review" | "tracking" | "search" | "geo" | "coupon" | "analytics";

export async function consumePublicAttempt(scope: PublicRateLimitScope, limit: number, windowMs = WINDOW_MS): Promise<boolean> {
  const ip = await requestAddress();
  const allowed = await consume(digest(`public:${scope}:${ip}`), limit, windowMs);
  if (Math.random() < 0.01) {
    await db.delete(authRateLimits).where(lt(authRateLimits.windowStartedAt, new Date(Date.now() - 24 * 60 * 60 * 1000)));
  }
  return allowed;
}

export async function consumeAdminAttempt(
  scope: "ocr" | "broadcast" | "upload" | "billing",
  restaurantId: string,
  userId: string,
  limit: number,
  windowMs = WINDOW_MS,
): Promise<boolean> {
  return consume(digest(`admin:${scope}:${restaurantId}:${userId}`), limit, windowMs);
}
