import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const source = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

test("outbox admin boundaries retain tenant predicates", () => {
  const code = source("server/actions/outbox.ts");
  assert.match(code, /eq\(outboundMessages\.restaurantId, session\.restaurantId\)/);
  assert.match(code, /eq\(users\.restaurantId, session\.restaurantId\)/);
  assert.match(code, /eq\(orders\.restaurantId, session\.restaurantId\)/);
  assert.match(code, /and\(eq\(outboundMessages\.id, parsed\.data\), eq\(outboundMessages\.restaurantId, session\.restaurantId\)\)/);
});

test("tenant-owned mutation paths retain ownership and finance checks", () => {
  assert.match(source("server/actions/menu.ts"), /eq\(menuItems\.restaurantId, session\.restaurantId\)/);
  assert.match(source("server/actions/staff.ts"), /eq\(users\.restaurantId, session\.restaurantId\)/);
  assert.match(source("server/actions/customers.ts"), /eq\(customerPhoneBlocks\.restaurantId, session\.restaurantId\)/);
  assert.match(source("server/actions/reviews.ts"), /eq\(menuItems\.restaurantId, session\.restaurantId\)/);
  assert.match(source("server/actions/live-orders.ts"), /validated\.paymentStatus === "paid" && !hasPermission\(session, "finance", "update"\)/);
});
