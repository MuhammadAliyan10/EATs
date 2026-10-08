import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const source = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

test("outbox admin boundaries retain tenant predicates and honor marketing opt-in", () => {
  const code = source("server/actions/outbox.ts");
  assert.match(code, /eq\(outboundMessages\.restaurantId, session\.restaurantId\)/);
  assert.match(code, /eq\(whatsappMarketingPreferences\.restaurantId, session\.restaurantId\)/);
  assert.match(code, /eq\(whatsappMarketingPreferences\.optedIn, true\)/);
  assert.doesNotMatch(code, /from\(users\)|from\(orders\)/);
  assert.match(code, /and\(eq\(outboundMessages\.id, parsed\.data\), eq\(outboundMessages\.restaurantId, session\.restaurantId\)\)/);
});

test("tenant-owned mutation paths retain ownership and finance checks", () => {
  assert.match(source("server/actions/menu.ts"), /eq\(menuItems\.restaurantId, session\.restaurantId\)/);
  assert.match(source("server/actions/staff.ts"), /eq\(users\.restaurantId, session\.restaurantId\)/);
  assert.match(source("server/actions/customers.ts"), /eq\(customerPhoneBlocks\.restaurantId, session\.restaurantId\)/);
  assert.match(source("server/actions/reviews.ts"), /eq\(menuItems\.restaurantId, session\.restaurantId\)/);
  assert.match(source("server/actions/live-orders.ts"), /validated\.paymentStatus === "paid" && !hasPermission\(session, "finance", "update"\)/);
});

test("review reports are tenant-scoped, rate-limited and cannot delete customer feedback", () => {
  const code = source("server/actions/reviews.ts");
  assert.match(code, /requireManagerPermission\("menu", "read"\)/);
  assert.match(code, /eq\(menuItems\.restaurantId, session\.restaurantId\)/);
  assert.match(code, /consumeAdminAttempt\("reviews", session\.restaurantId, session\.id, 5\)/);
  assert.match(code, /onConflictDoNothing\(\{ target: \[reviewReports\.reviewId, reviewReports\.reportedByUserId\] \}\)/);
  assert.doesNotMatch(code, /delete\(reviews\)/);
});

test("platform review moderation requires SuperAdmin authority and writes an audit trail", () => {
  const code = source("server/actions/super-admin/reviews.ts");
  assert.match(code, /session\.role !== "super-admin"/);
  assert.match(code, /consumeAdminAttempt\("reviews", "platform", actor\.id, 60\)/);
  assert.match(code, /reviewModerationStates/);
  assert.match(code, /reviewModerationActions/);
  assert.match(code, /platform\.review\.\$\{parsed\.data\.action\}/);
  assert.match(code, /\.transaction\(async \(tx\)/);
});
