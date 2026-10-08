import { createHash } from "node:crypto";
import { isIP } from "node:net";
import { headers } from "next/headers";

const WINDOW_MS = 15 * 60 * 1000;
const identifierLimit = 256;

export type RateLimitDecision = { allowed: true; retryAfterSeconds: 0 } | { allowed: false; retryAfterSeconds: number };
export class RateLimitUnavailableError extends Error {
  constructor() {
    super("Shared rate limiting is unavailable.");
    this.name = "RateLimitUnavailableError";
  }
}

export type CustomerAuthScope = "signup" | "login" | "otp" | "recovery";
export type PublicRateLimitScope = "checkout" | "checkout_context" | "delivery_quote" | "review" | "tracking" | "search" | "geo" | "coupon" | "analytics";

const publicPolicies: Record<PublicRateLimitScope, { ip: number; windowMs: number }> = {
  checkout: { ip: 20, windowMs: WINDOW_MS },
  checkout_context: { ip: 60, windowMs: WINDOW_MS },
  delivery_quote: { ip: 60, windowMs: WINDOW_MS },
  review: { ip: 5, windowMs: WINDOW_MS },
  tracking: { ip: 300, windowMs: WINDOW_MS },
  search: { ip: 120, windowMs: WINDOW_MS },
  geo: { ip: 60, windowMs: WINDOW_MS },
  coupon: { ip: 40, windowMs: WINDOW_MS },
  // Analytics is optional and batched client-side. Keep a generous burst while
  // bounding public identity/aggregate writes from a single address.
  analytics: { ip: 120, windowMs: WINDOW_MS },
};

const developmentWindows = new Map<string, { count: number; resetAt: number }>();
const maxDevelopmentWindows = 8192;
let warnedAboutDevelopmentRateLimit = false;

const consumeScript = `
local allowed = 1
local retryAfter = 0
local windowMs = tonumber(ARGV[1])
for i = 1, #KEYS do
  local count = redis.call('INCR', KEYS[i])
  if count == 1 then redis.call('PEXPIRE', KEYS[i], windowMs) end
  local ttl = redis.call('PTTL', KEYS[i])
  local limit = tonumber(ARGV[i + 1])
  if count > limit then
    allowed = 0
    local seconds = math.max(1, math.ceil(math.max(ttl, 0) / 1000))
    if seconds > retryAfter then retryAfter = seconds end
  end
end
return {allowed, retryAfter}
`;

const clearScript = `return redis.call('DEL', unpack(KEYS))`;

function digest(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function safeIdentifier(value: string): string {
  const normalized = value.trim().toLowerCase();
  if (!normalized || normalized.length > identifierLimit) throw new TypeError("Invalid rate-limit identifier.");
  return digest(normalized);
}

async function requestAddress(): Promise<string> {
  const requestHeaders = await headers();
  const candidate = requestHeaders.get("x-real-ip")?.trim() ?? "";
  // x-forwarded-for is client-influenced. Vercel supplies x-real-ip; invalid or
  // absent values share a conservative bucket instead of bypassing throttles.
  return isIP(candidate) ? candidate : "unknown";
}

function redisConfiguration(): { url: string; token: string; prefix: string } {
  const url = process.env.UPSTASH_REDIS_REST_URL?.replace(/\/+$/, "");
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token || !/^https:\/\//.test(url)) throw new RateLimitUnavailableError();
  const environment = process.env.VERCEL_ENV ?? process.env.NODE_ENV ?? "unknown";
  return { url, token, prefix: `eats:rl:v1:${environment}` };
}

async function redisCommand(command: string[]): Promise<unknown> {
  const config = redisConfiguration();
  let response: Response;
  try {
    response = await fetch(config.url, {
      method: "POST",
      headers: { authorization: `Bearer ${config.token}`, "content-type": "application/json" },
      body: JSON.stringify(command),
      cache: "no-store",
      signal: AbortSignal.timeout(1500),
    });
  } catch {
    throw new RateLimitUnavailableError();
  }
  if (!response.ok) throw new RateLimitUnavailableError();
  let body: { result?: unknown; error?: unknown };
  try {
    body = await response.json() as typeof body;
  } catch {
    throw new RateLimitUnavailableError();
  }
  if (body.error || body.result === undefined) throw new RateLimitUnavailableError();
  return body.result;
}

async function consumeDimensions(
  scope: string,
  dimensions: ReadonlyArray<{ name: string; value: string; limit: number }>,
  windowMs: number,
  allowDevelopmentFallback = true,
): Promise<RateLimitDecision> {
  if (!dimensions.length || !Number.isSafeInteger(windowMs) || windowMs < 1000 || windowMs > 24 * 60 * 60 * 1000) {
    throw new TypeError("Invalid rate-limit policy.");
  }
  const dimensionKeys = dimensions.map(({ name, value }) => {
    if (!/^[a-z][a-z0-9_-]{0,31}$/.test(name)) throw new TypeError("Invalid rate-limit dimension.");
    return `${scope}:${name}:${safeIdentifier(value)}`;
  });
  if (dimensions.some(({ limit }) => !Number.isSafeInteger(limit) || limit < 1)) throw new TypeError("Invalid rate-limit policy.");
  try {
    const config = redisConfiguration();
    const keys = dimensionKeys.map((key) => `${config.prefix}:${key}`);
    const result = await redisCommand(["EVAL", consumeScript, String(keys.length), ...keys, String(windowMs), ...dimensions.map(({ limit }) => String(limit))]);
    if (!Array.isArray(result) || result.length !== 2 || (result[0] !== 0 && result[0] !== 1) || typeof result[1] !== "number") {
      throw new RateLimitUnavailableError();
    }
    return result[0] === 1
      ? { allowed: true, retryAfterSeconds: 0 }
      : { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil(result[1])) };
  } catch (error) {
    if (!allowDevelopmentFallback || process.env.NODE_ENV !== "development" || !(error instanceof RateLimitUnavailableError)) throw error;
    if (!warnedAboutDevelopmentRateLimit) {
      console.warn("Upstash is unavailable in development; using process-local rate limiting.");
      warnedAboutDevelopmentRateLimit = true;
    }
    return consumeDevelopmentDimensions(scope, dimensions, windowMs);
  }
}

function consumeDevelopmentDimensions(
  scope: string,
  dimensions: ReadonlyArray<{ name: string; value: string; limit: number }>,
  windowMs: number,
): RateLimitDecision {
  const now = Date.now();
  const entries = dimensions.map(({ name, value, limit }) => ({
    key: `${scope}:${name}:${safeIdentifier(value)}`,
    limit,
  }));
  const newKeys = entries.reduce((count, entry) => count + (developmentWindows.has(entry.key) ? 0 : 1), 0);

  if (developmentWindows.size + newKeys > maxDevelopmentWindows) {
    for (const [key, entry] of developmentWindows) {
      if (entry.resetAt <= now) developmentWindows.delete(key);
    }
  }
  if (developmentWindows.size + entries.reduce((count, entry) => count + (developmentWindows.has(entry.key) ? 0 : 1), 0) > maxDevelopmentWindows) {
    return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil(windowMs / 1000)) };
  }

  let allowed = true;
  let retryAfterSeconds = 0;
  for (const { key, limit } of entries) {
    let window = developmentWindows.get(key);
    if (!window || window.resetAt <= now) {
      window = { count: 0, resetAt: now + windowMs };
      developmentWindows.set(key, window);
    }
    window.count += 1;
    if (window.count > limit) {
      allowed = false;
      retryAfterSeconds = Math.max(retryAfterSeconds, Math.max(1, Math.ceil((window.resetAt - now) / 1000)));
    }
  }
  return allowed ? { allowed: true, retryAfterSeconds: 0 } : { allowed: false, retryAfterSeconds };
}

export function consumeRateLimitForTest(
  scope: string,
  dimensions: ReadonlyArray<{ name: string; value: string; limit: number }>,
  windowMs: number,
  allowDevelopmentFallback = false,
): Promise<RateLimitDecision> {
  return consumeDimensions(scope, dimensions, windowMs, allowDevelopmentFallback);
}

async function clearDimensions(scope: string, dimensions: ReadonlyArray<{ name: string; value: string }>): Promise<void> {
  const config = redisConfiguration();
  const keys = dimensions.map(({ name, value }) => `${config.prefix}:${scope}:${name}:${safeIdentifier(value)}`);
  await redisCommand(["EVAL", clearScript, String(keys.length), ...keys]);
}

export async function consumeLoginAttemptDecision(scope: "staff" | "platform", email: string): Promise<RateLimitDecision> {
  const ip = await requestAddress();
  const limits = scope === "staff" ? { account: 5, address: 30 } : { account: 3, address: 15 };
  return consumeDimensions(`${scope}:login`, [
    { name: "account", value: email, limit: limits.account },
    { name: "ip", value: ip, limit: limits.address },
  ], WINDOW_MS);
}

export async function consumeLoginAttempt(scope: "staff" | "platform", email: string): Promise<boolean> {
  return (await consumeLoginAttemptDecision(scope, email)).allowed;
}

export async function consumeLoginEmailLookupDecision(scope: "staff" | "platform", email: string): Promise<RateLimitDecision> {
  const ip = await requestAddress();
  const limits = scope === "staff" ? { account: 8, address: 60 } : { account: 5, address: 30 };
  return consumeDimensions(`${scope}:email-lookup`, [
    { name: "account", value: email, limit: limits.account },
    { name: "ip", value: ip, limit: limits.address },
  ], WINDOW_MS);
}

export async function consumeLoginEmailLookup(scope: "staff" | "platform", email: string): Promise<boolean> {
  return (await consumeLoginEmailLookupDecision(scope, email)).allowed;
}

export async function consumeCustomerAuthAttemptDecision(
  scope: CustomerAuthScope,
  canonicalPhone: string,
  limits: { account: number; address: number },
  windowMs = WINDOW_MS,
): Promise<RateLimitDecision> {
  const ip = await requestAddress();
  return consumeDimensions(`customer:${scope}`, [
    { name: "account", value: canonicalPhone, limit: limits.account },
    { name: "ip", value: ip, limit: limits.address },
  ], windowMs);
}

export async function consumeCustomerAuthAttempt(
  scope: CustomerAuthScope,
  canonicalPhone: string,
  limits: { account: number; address: number },
  windowMs = WINDOW_MS,
): Promise<boolean> {
  return (await consumeCustomerAuthAttemptDecision(scope, canonicalPhone, limits, windowMs)).allowed;
}

export async function clearLoginAttempts(scope: "staff" | "platform", email: string): Promise<void> {
  await clearDimensions(`${scope}:login`, [{ name: "account", value: email }]);
}

export async function consumePublicAttemptDecision(scope: PublicRateLimitScope): Promise<RateLimitDecision> {
  const ip = await requestAddress();
  const policy = publicPolicies[scope];
  return consumeDimensions(`public:${scope}`, [{ name: "ip", value: ip, limit: policy.ip }], policy.windowMs);
}

export async function consumePublicAttempt(scope: PublicRateLimitScope): Promise<boolean> {
  return (await consumePublicAttemptDecision(scope)).allowed;
}

/** Review writes are limited by both network address and signed-in customer. */
export async function consumeReviewAttempt(customerAccountId: string): Promise<boolean> {
  const ip = await requestAddress();
  const policy = publicPolicies.review;
  return (await consumeDimensions("public:review", [
    { name: "ip", value: ip, limit: policy.ip },
    { name: "customer", value: customerAccountId, limit: policy.ip },
  ], policy.windowMs)).allowed;
}

export async function consumeAdminAttemptDecision(
  scope: "ocr" | "broadcast" | "upload" | "billing" | "reviews",
  restaurantId: string,
  userId: string,
  limit: number,
  windowMs = WINDOW_MS,
): Promise<RateLimitDecision> {
  return consumeDimensions(`admin:${scope}`, [
    { name: "actor", value: `${restaurantId}:${userId}`, limit },
  ], windowMs);
}

export async function consumeAdminAttempt(
  scope: "ocr" | "broadcast" | "upload" | "billing" | "reviews",
  restaurantId: string,
  userId: string,
  limit: number,
  windowMs = WINDOW_MS,
): Promise<boolean> {
  return (await consumeAdminAttemptDecision(scope, restaurantId, userId, limit, windowMs)).allowed;
}
