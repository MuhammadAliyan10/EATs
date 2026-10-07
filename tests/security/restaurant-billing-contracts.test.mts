import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const session = source("../../lib/auth/session.ts");
const sessionLookup = session.slice(session.indexOf("async function sessionDatabaseLookup"), session.indexOf("export const getSession"));
const tenantBillingAction = source("../../server/actions/restaurant-billing.ts");
const billingReadModel = source("../../server/billing/restaurant-read-model.ts");
const restaurantAdminPage = source("../../app/admin/accounts/restaurant/page.tsx");
const drizzleConfig = source("../../drizzle.config.ts");
const restaurantMenuPage = source("../../app/(storefront)/[citySlug]/[restaurantSlug]/page.tsx");

test("session DB failures are logged safely and surfaced as serializable operational errors", () => {
  assert.match(sessionLookup, /process\.env\.NODE_ENV === "development"/);
  assert.match(sessionLookup, /console\.error\("\[auth\] session database lookup failed"/);
  assert.match(sessionLookup, /database outages distinct from invalid sessions[\s\S]*throw new Error\("Session verification is temporarily unavailable/);
  assert.doesNotMatch(sessionLookup, /catch\s*\{\s*return null/);
});

test("session validation is memoized only within the current React request", () => {
  assert.match(session, /import \{ cache \} from "react"/);
  assert.match(session, /export const getSession = cache\(async function getSession/);
});

test("authoritative active-state, session-version, role and tenant checks remain enabled", () => {
  assert.match(session, /!admin\?\.isActive \|\| admin\.sessionVersion !== session\.sessionVersion/);
  assert.match(session, /!user\?\.isActive/);
  assert.match(session, /user\.sessionVersion !== session\.sessionVersion/);
  assert.match(session, /user\.role !== session\.role/);
  assert.match(session, /user\.restaurantId !== session\.restaurantId/);
});

test("restaurant billing reads only the canonical subscription ledger with tenant predicates", () => {
  assert.match(billingReadModel, /from\(restaurantSubscriptions\)/);
  assert.match(billingReadModel, /from\(billingInvoices\)/);
  assert.match(billingReadModel, /from\(billingPayments\)/);
  assert.match(billingReadModel, /eq\(restaurantSubscriptions\.restaurantId, restaurantId\)/);
  assert.match(billingReadModel, /eq\(billingInvoices\.restaurantId, restaurantId\)[\s\S]*orderBy\(desc\(billingPayments\.paidAt\)/);
  assert.doesNotMatch(billingReadModel, /tenantBillingLedger|financialEvents|commissionRate|fixedFeePerOrder/);
});

test("restaurant billing API derives tenant identity from the authenticated session", () => {
  assert.match(tenantBillingAction, /session\.restaurantId/);
  assert.match(tenantBillingAction, /session\.role === "manager" && !hasPermission\(session, "finance", "read"\)/);
  assert.doesNotMatch(tenantBillingAction, /getCurrentRestaurantBilling\([^)]*restaurantId/);
  assert.match(tenantBillingAction, /session\.role !== "super-admin"/);
});

test("Admin billing page keeps finance permission for managers and blocks other portal roles", () => {
  assert.match(restaurantAdminPage, /verifySessionOrRedirect\(\["admin", "manager"\]\)/);
  assert.match(restaurantAdminPage, /hasPermission\(session, "finance", "read"\)/);
  assert.match(restaurantAdminPage, /loadRestaurantBillingDTO\(session\.restaurantId\)/);
});

test("billing tooling follows Next.js environment precedence and the runtime DATABASE_URL", () => {
  assert.match(drizzleConfig, /loadEnvConfig\(process\.cwd\(\)\)/);
  assert.match(drizzleConfig, /url: process\.env\.DATABASE_URL/);
  assert.doesNotMatch(drizzleConfig, /DATABASE_URL_UNPOOLED|POSTGRES_URL/);
});

test("restaurant structured data uses the server JSON-LD script pattern", () => {
  assert.doesNotMatch(restaurantMenuPage, /from "next\/script"/);
  assert.match(restaurantMenuPage, /<script type="application\/ld\+json"/);
  assert.match(restaurantMenuPage, /JSON\.stringify\(schema\)\.replace\(\/</);
});
