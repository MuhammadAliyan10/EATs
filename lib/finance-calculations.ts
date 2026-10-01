export type CashRelevantEvent = {
  type: "payment" | "refund" | "adjustment";
  direction: "in" | "out";
  amount: number;
  paymentMethod: string;
};

/** PKR is stored and calculated as whole integer rupees throughout the app. */
export function calculateExpectedCash(startingFloat: number, events: readonly CashRelevantEvent[]): number {
  if (!Number.isSafeInteger(startingFloat) || startingFloat < 0) throw new RangeError("Invalid opening float");
  let expected = BigInt(startingFloat);
  for (const event of events) {
    if (!Number.isSafeInteger(event.amount) || event.amount <= 0) throw new RangeError("Invalid financial event amount");
    if (event.paymentMethod !== "Cash" && event.paymentMethod !== "COD") continue;
    const isIn = event.direction === "in";
    expected += (isIn ? BigInt(1) : BigInt(-1)) * BigInt(event.amount);
  }
  if (expected < BigInt(0)) throw new RangeError("Expected cash cannot be negative");
  const result = Number(expected);
  if (!Number.isSafeInteger(result)) throw new RangeError("Expected cash is outside the supported range");
  return result;
}

export function calculateVariance(actualCash: number, expectedCash: number): number {
  if (!Number.isSafeInteger(actualCash) || actualCash < 0 || !Number.isSafeInteger(expectedCash)) {
    throw new RangeError("Invalid register count");
  }
  const variance = BigInt(actualCash) - BigInt(expectedCash);
  const result = Number(variance);
  if (!Number.isSafeInteger(result)) throw new RangeError("Register variance is outside the supported range");
  return result;
}
