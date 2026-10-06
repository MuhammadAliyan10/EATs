import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const source = (path: string) => readFile(new URL(`../../${path}`, import.meta.url), "utf8");

test("checkout revalidation retains shared concurrency and guarded transactional state", async () => {
  const checkout = await source("server/actions/checkout.ts");
  const availability = await source("lib/storefront/store-availability.ts");
  assert.match(checkout, /shareStorefrontSettings\(tx, verifiedRestaurantId\)/);
  assert.match(availability, /pg_advisory_xact_lock_shared/);
  assert.match(checkout, /restaurants\)\.where\(eq\(restaurants\.id, verifiedRestaurantId\)\)\.for\("share"\)/);
  assert.match(checkout, /menuItems\).*\.for\("share"\)/);
  assert.match(checkout, /itemVariants\).*\.for\("share"\)/);
  assert.match(checkout, /itemAddOns\).*\.for\("share"\)/);
  assert.match(checkout, /CHECKOUT_STALE_STATE/);
  assert.match(checkout, /CHECKOUT_COUPON_UNAVAILABLE/);
  assert.match(checkout, /CHECKOUT_STORE_CLOSED/);
  assert.match(checkout, /INVALID_TABLE_CONTEXT/);
  assert.match(checkout, /usedCount} < \$\{coupons\.maxUses\}/);
  assert.match(checkout, /eq\(restaurantTables\.qrToken, request\.qrToken!/);
  assert.match(checkout, /isUniqueViolation\(error\)/);
});

test("public tenant, indexing, sitemap, and global headers retain their policies", async () => {
  const tenant = await source("lib/storefront/resolve-public-restaurant-tenant.ts");
  const tracking = await source("app/(storefront)/[citySlug]/track/layout.tsx");
  const account = await source("app/(storefront)/account/layout.tsx");
  const sitemap = await source("app/sitemap.ts");
  const nextConfig = await source("next.config.ts");
  assert.match(tenant, /eq\(restaurants\.citySlug, citySlug\)/);
  assert.match(tenant, /eq\(restaurants\.slug, restaurantSlug\)/);
  assert.match(tenant, /eq\(cities\.isActive, true\)/);
  assert.match(tracking, /index: false, follow: false/);
  assert.match(tracking, /referrer: "no-referrer"/);
  assert.match(account, /index: false, follow: false/);
  assert.match(sitemap, /eq\(restaurants\.isActive, true\)/);
  assert.match(sitemap, /eq\(cities\.isActive, true\)/);
  assert.match(sitemap, /limit\(45_000\)/);
  assert.doesNotMatch(sitemap, /track|checkout|account/i);
  assert.match(nextConfig, /Strict-Transport-Security/);
  assert.match(nextConfig, /X-Content-Type-Options/);
  assert.match(nextConfig, /Referrer-Policy/);
  assert.match(nextConfig, /frame-ancestors 'none'/);
  assert.match(nextConfig, /Permissions-Policy/);
});

test("rate limiter keeps Upstash shared in production and bounds its development-only fallback", async () => {
  const limiter = await source("lib/auth/rate-limit.ts");
  assert.match(limiter, /UPSTASH_REDIS_REST_URL/);
  assert.match(limiter, /UPSTASH_REDIS_REST_TOKEN/);
  assert.match(limiter, /PEXPIRE/);
  assert.match(limiter, /PTTL/);
  assert.match(limiter, /RateLimitUnavailableError/);
  assert.match(limiter, /process\.env\.NODE_ENV !== "development"/);
  assert.match(limiter, /maxDevelopmentWindows/);
  assert.doesNotMatch(limiter, /from ["']@\/database|from ["']drizzle-orm/);
  assert.doesNotMatch(limiter, /setTimeout\(/);
});
