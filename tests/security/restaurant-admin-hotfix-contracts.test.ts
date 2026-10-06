import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path: string) => readFileSync(path, "utf8");

test("ordinary order-line removal enforces pending-only policy inside a locked transaction", () => {
  const source = read("server/actions/live-orders.ts");
  const start = source.indexOf("export async function removeOrderItem(");
  const end = source.indexOf("export async function rejectLiveOrder(", start);
  const action = source.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.match(action, /requireManagerPermission\("orders",\s*"update"\)/);
  assert.match(action, /eq\(orders\.restaurantId, session\.restaurantId!\)[\s\S]*?\.for\("update"\)/);
  assert.match(action, /canRemoveOrderItem\(order\.status, item\.status\)/);
  assert.match(action, /This item has already been sent to the kitchen and can no longer be removed/);
  assert.ok(action.indexOf("canRemoveOrderItem(order.status, item.status)") < action.indexOf("tx.delete(orderItems)"));
  assert.match(action, /eq\(orders\.orderVersion, currentVersion\)/);
  assert.doesNotMatch(action, /session\.role\s*===\s*"admin"/);
});

test("the add-items path cannot bypass the same server-side line-removal rule", () => {
  const source = read("server/actions/live-orders.ts");
  const start = source.indexOf("export async function addItemsToExistingOrder(");
  const end = source.indexOf("export async function removeOrderItem(", start);
  const action = source.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.match(action, /\.for\("update"\)/);
  assert.match(action, /itemsToRemove\.length > 0 && lockedRows\[0\]\.status !== "pending"/);
  assert.match(action, /canRemoveOrderItem\(lockedRows\[0\]\.status, item\.status\)/);
  assert.ok(action.indexOf("lockedRows[0].status !== \"pending\"") < action.indexOf("tx.delete(orderItems)"));
});

test("full refund action is tenant-scoped, authorized, locked, idempotent, and ledger-backed", () => {
  const source = read("server/actions/finance.ts");
  const start = source.indexOf("export async function refundPaidOrder(");
  const action = source.slice(start);
  assert.ok(start >= 0);
  assert.match(action, /requireManagerPermission\("finance",\s*"update"\)/);
  assert.match(action, /pg_advisory_xact_lock_shared/);
  assert.match(action, /eq\(orders\.id, parsed\.data\.orderId\), eq\(orders\.restaurantId, session\.restaurantId!\)[\s\S]*?\.for\("update"\)/);
  assert.match(action, /financialEvents\.idempotencyKey, idempotencyKey/);
  assert.match(action, /evaluateFullRefund\(order\.paymentStatus, paidAmount, refundedAmount\)/);
  assert.match(action, /type: "refund",\s*direction: "out"/);
  assert.match(action, /paymentStatus: "refunded"/);
  assert.match(action, /await tx\.insert\(activityLog\)/);
});

test("waiter and table occupancy use the same delayed-inclusive dine-in statuses", () => {
  const waiter = read("server/actions/waiter.ts");
  const tables = read("server/actions/tables.ts");
  const fsm = read("lib/orders/fsm.ts");
  assert.match(waiter, /inArray\(orders\.status, \[\.\.\.ACTIVE_DINE_IN_ORDER_STATUSES\]\)/);
  assert.match(tables, /const activeDineInStatuses = ACTIVE_DINE_IN_ORDER_STATUSES/);
  assert.match(tables, /ACTIVE_DINE_IN_ORDER_STATUSES\.map/);
  assert.match(fsm, /"delayed"/);
  assert.match(read("components/features/waiter/waiter-board.tsx"), /delayed:\s*\{ label: "Delayed"/);
});

test("later dine-in food still appends as a new round rather than editing old lines", () => {
  const source = read("server/actions/live-orders.ts");
  const start = source.indexOf("export async function addItemsToExistingOrder(");
  const end = source.indexOf("export async function removeOrderItem(", start);
  const action = source.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.match(action, /roundNumber: newRoundNumber/);
  assert.match(action, /orderId: validated\.orderId/);
  assert.match(action, /tx\.insert\(orderItems\)\.values\(orderItemsToInsert\)/);
});
