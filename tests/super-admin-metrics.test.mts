import assert from "node:assert/strict";
import test from "node:test";
// @ts-expect-error Node's strip-types runner requires explicit extension.
import { calculateSubscriptionRevenue, isCompletedOrderStatus, isPlacedOrderStatus, PLATFORM_METRIC_DEFINITIONS } from "../lib/super-admin/metrics.ts";

test("SuperAdmin money definitions separate delivered GMV from subscription receipts", () => {
  assert.match(PLATFORM_METRIC_DEFINITIONS.gmv, /delivered/);
  assert.match(PLATFORM_METRIC_DEFINITIONS.subscriptionRevenue, /payments and reversals/);
  assert.match(PLATFORM_METRIC_DEFINITIONS.platformRevenue, /Order commission is not charged/);
  assert.equal(isPlacedOrderStatus("pending"), true);
  assert.equal(isPlacedOrderStatus("delivered"), true);
  assert.equal(isPlacedOrderStatus("cancelled"), false);
  assert.equal(isPlacedOrderStatus("rejected"), false);
  assert.equal(isCompletedOrderStatus("delivered"), true);
  assert.equal(isCompletedOrderStatus("preparing"), false);
});

test("subscription receipts include reversals and do not derive from commission ledger rows", () => {
  assert.equal(calculateSubscriptionRevenue([{ amount: 5000, kind: "payment" }, { amount: 700, kind: "reversal" }]), 4300);
  assert.equal(calculateSubscriptionRevenue([]), 0);
  assert.throws(() => calculateSubscriptionRevenue([{ amount: -1, kind: "payment" }]), /non-negative/);
});
