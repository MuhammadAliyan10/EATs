import assert from "node:assert/strict";
import test from "node:test";
// @ts-expect-error Node's strip-types runner requires explicit extension.
import { calculateMrr } from "../lib/super-admin/billing.ts";
// @ts-expect-error Node's strip-types runner requires explicit extension.
import { calculatePeriodSubscriptionRevenue, calculateSubscriptionRevenue, isCompletedOrderStatus, isPlacedOrderStatus, PLATFORM_METRIC_DEFINITIONS } from "../lib/super-admin/metrics.ts";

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
  assert.equal(calculateSubscriptionRevenue([{ amount: 8_000, kind: "payment" }]), 8_000);
  assert.equal(calculateSubscriptionRevenue([{ amount: 5000, kind: "payment" }, { amount: 700, kind: "reversal" }]), 4300);
  assert.equal(calculateSubscriptionRevenue([]), 0);
  assert.throws(() => calculateSubscriptionRevenue([{ amount: -1, kind: "payment" }]), /non-negative/);
});

test("subscription revenue uses payment timestamps and half-open period boundaries", () => {
  const start = new Date("2026-10-01T19:00:00.000Z"); // midnight PKT, Oct 2
  const end = new Date("2026-10-02T19:00:00.000Z"); // midnight PKT, Oct 3
  assert.equal(calculatePeriodSubscriptionRevenue([
    { amount: 8_000, kind: "payment", paidAt: "2026-10-01T19:00:00.000Z" },
    { amount: 500, kind: "payment", paidAt: "2026-10-02T18:59:59.999Z" },
    { amount: 250, kind: "payment", paidAt: "2026-10-02T19:00:00.000Z" },
  ], start, end), 8_500);
  assert.throws(() => calculatePeriodSubscriptionRevenue([], end, start), /half-open/);
});

test("setup fees and invoice discounts affect recorded cash, not recurring MRR", () => {
  const setupFee = 7_500;
  const subscriptionPrice = 8_000;
  const paidWithSetupFee = subscriptionPrice + setupFee;
  assert.equal(calculateSubscriptionRevenue([{ amount: paidWithSetupFee, kind: "payment" }]), 15_500);
  assert.equal(calculateMrr([{ status: "active", monthlyPrice: subscriptionPrice }]), 8_000, "MRR remains the recurring price only");
  assert.equal(calculateSubscriptionRevenue([{ amount: paidWithSetupFee - 2_500, kind: "payment" }]), 13_000, "revenue recognizes the amount actually paid after the invoice discount");
});

test("full and partial payment reversals reduce subscription revenue", () => {
  assert.equal(calculateSubscriptionRevenue([
    { amount: 8_000, kind: "payment" },
    { amount: 3_000, kind: "reversal" },
  ]), 5_000);
  assert.equal(calculateSubscriptionRevenue([
    { amount: 8_000, kind: "payment" },
    { amount: 8_000, kind: "reversal" },
  ]), 0);
});
