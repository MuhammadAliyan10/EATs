const MAX_STOCK = 2_147_483_647;

export function calculateStockAfter(current: number, delta: number): number {
  if (!Number.isSafeInteger(current) || current < 0 || !Number.isSafeInteger(delta)) throw new RangeError("Invalid stock movement");
  const next = BigInt(current) + BigInt(delta);
  if (next < BigInt(0)) throw new RangeError("Stock cannot become negative");
  if (next > BigInt(MAX_STOCK)) throw new RangeError("Stock exceeds the supported limit");
  return Number(next);
}

/** Returns a whole-PKR weighted average with half values rounded up. */
export function calculateWeightedAverageCost(currentQuantity: number, currentUnitCost: number, incomingQuantity: number, incomingTotalCost: number): number {
  for (const value of [currentQuantity, currentUnitCost, incomingQuantity, incomingTotalCost]) {
    if (!Number.isSafeInteger(value) || value < 0) throw new RangeError("Invalid inventory cost or quantity");
  }
  if (incomingQuantity === 0) return currentUnitCost;
  const totalQuantity = BigInt(currentQuantity) + BigInt(incomingQuantity);
  if (totalQuantity > BigInt(MAX_STOCK)) throw new RangeError("Stock exceeds the supported limit");
  const weightedTotal = BigInt(currentQuantity) * BigInt(currentUnitCost) + BigInt(incomingTotalCost);
  const two = BigInt(2);
  const rounded = (weightedTotal * two + totalQuantity) / (two * totalQuantity);
  if (rounded > BigInt(MAX_STOCK)) throw new RangeError("Unit cost exceeds the supported limit");
  return Number(rounded);
}

export function calculateUnitCost(totalCost: number, quantity: number): number {
  if (!Number.isSafeInteger(totalCost) || totalCost < 0 || !Number.isSafeInteger(quantity) || quantity <= 0) throw new RangeError("Invalid invoice line");
  const two = BigInt(2);
  const rounded = (BigInt(totalCost) * two + BigInt(quantity)) / (two * BigInt(quantity));
  if (rounded > BigInt(MAX_STOCK)) throw new RangeError("Unit cost exceeds the supported limit");
  return Number(rounded);
}
