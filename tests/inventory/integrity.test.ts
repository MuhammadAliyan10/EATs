import assert from "node:assert/strict";
import test from "node:test";
import { calculateStockAfter, calculateUnitCost, calculateWeightedAverageCost } from "../../lib/inventory-calculations";

test("stock deltas are deterministic and cannot underflow/overflow", () => {
  assert.equal(calculateStockAfter(0, 10), 10);
  assert.equal(calculateStockAfter(10, -5), 5);
  assert.equal(calculateStockAfter(10, 0), 10);
  assert.throws(() => calculateStockAfter(4, -5), /negative/);
  assert.throws(() => calculateStockAfter(2_147_483_647, 1), /supported limit/);
  assert.throws(() => calculateStockAfter(4, 1.25), /Invalid stock movement/);
  assert.throws(() => calculateStockAfter(4, Number.MAX_SAFE_INTEGER + 1), /Invalid stock movement/);
});

test("invoice cost uses integer PKR and weighted average rounds half up", () => {
  assert.equal(calculateUnitCost(1_001, 2), 501);
  assert.equal(calculateUnitCost(100, 3), 33);
  assert.equal(calculateWeightedAverageCost(10, 100, 10, 3_000), 200);
  assert.equal(calculateWeightedAverageCost(1, 1, 1, 2), 2);
  assert.equal(calculateWeightedAverageCost(0, 0, 5, 550), 110);
  assert.throws(() => calculateUnitCost(10, 0), /Invalid invoice line/);
  assert.throws(() => calculateWeightedAverageCost(1, 100, 2, 10.5), /Invalid inventory cost/);
});
