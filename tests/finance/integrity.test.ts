import assert from "node:assert/strict";
import test from "node:test";
import { calculateExpectedCash, calculateVariance } from "../../lib/finance-calculations";

const event = (amount: number, paymentMethod = "Cash", direction: "in" | "out" = "in", type: "payment" | "refund" | "adjustment" = "payment") => ({ amount, paymentMethod, direction, type });

test("register formula covers empty, mixed methods, refunds, adjustments and rider handover exactly", () => {
  assert.equal(calculateExpectedCash(0, []), 0);
  assert.equal(calculateExpectedCash(1_000, [event(500)]), 1_500);
  assert.equal(calculateExpectedCash(100, [event(250), event(500, "JazzCash")]), 350);
  assert.equal(calculateExpectedCash(1_000, [event(1_250), event(250, "Cash", "out", "refund")]), 2_000);
  assert.equal(calculateExpectedCash(500, [event(700), event(100, "COD", "in", "adjustment"), event(200, "Cash", "out", "adjustment")]), 1_100);
  assert.equal(calculateExpectedCash(200, [event(800, "Cash")]), 1_000); // rider cash, at handover
});

test("register formula handles integer limits, repeat reads, and exact variance", () => {
  const events = [event(2_000_000_000), event(147_483_647)];
  assert.equal(calculateExpectedCash(0, events), 2_147_483_647);
  assert.equal(calculateExpectedCash(0, events), calculateExpectedCash(0, events));
  assert.equal(calculateVariance(2_147_483_647, 2_147_483_640), 7);
  assert.equal(calculateVariance(0, 12), -12);
  assert.throws(() => calculateExpectedCash(0, [event(1.5)]), /Invalid financial event amount/);
  assert.throws(() => calculateExpectedCash(0, [event(1, "Cash", "out", "refund")]), /negative/);
});
