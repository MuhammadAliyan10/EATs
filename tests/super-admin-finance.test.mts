import assert from "node:assert/strict";
import test from "node:test";
// @ts-expect-error Node's strip-types test runner needs the explicit .ts extension.
import { exactAverage, percentageChange, resolveFinancePeriod, resolveRollingFinancePeriod, safeFinanceInteger } from "../lib/super-admin/finance.ts";

test("finance periods use Karachi calendar dates around UTC midnight", () => {
  const now = new Date("2026-10-01T20:00:00.000Z"); // Oct 2 in Pakistan
  const today = resolveFinancePeriod("today", undefined, undefined, now);
  assert.equal(today.startKey, "2026-10-02");
  assert.equal(today.start.toISOString(), "2026-10-01T19:00:00.000Z");
  assert.equal(today.end.toISOString(), "2026-10-02T19:00:00.000Z");
  const yesterday = resolveFinancePeriod("yesterday", undefined, undefined, now);
  assert.equal(yesterday.startKey, "2026-10-01");
  assert.equal(yesterday.endKeyExclusive, "2026-10-02");
});

test("finance periods correctly cross month boundaries and compare equal durations", () => {
  const now = new Date("2026-03-10T12:00:00.000Z");
  const lastMonth = resolveFinancePeriod("last_month", undefined, undefined, now);
  assert.equal(lastMonth.startKey, "2026-02-01");
  assert.equal(lastMonth.endKeyExclusive, "2026-03-01");
  assert.equal(lastMonth.end.getTime() - lastMonth.start.getTime(), 28 * 86_400_000);
  assert.equal(lastMonth.previousEnd.getTime(), lastMonth.start.getTime());
  assert.equal(lastMonth.start.getTime() - lastMonth.previousStart.getTime(), lastMonth.end.getTime() - lastMonth.start.getTime());
});

test("rolling analytics periods cover complete PKT calendar days and equal prior windows", () => {
  const now = new Date("2026-10-01T20:00:00.000Z"); // Oct 2 in Pakistan
  for (const days of [7, 30, 90, 365] as const) {
    const period = resolveRollingFinancePeriod(days, now);
    assert.equal(period.endKeyExclusive, "2026-10-03");
    assert.equal(period.start.getTime(), new Date(`${period.startKey}T00:00:00+05:00`).getTime());
    assert.equal(period.end.getTime(), new Date("2026-10-03T00:00:00+05:00").getTime());
    assert.equal(period.end.getTime() - period.start.getTime(), days * 86_400_000);
    assert.equal(period.previousEnd.getTime(), period.start.getTime());
    assert.equal(period.start.getTime() - period.previousStart.getTime(), period.end.getTime() - period.start.getTime());
  }
});

test("finance periods cap custom ranges and reject invalid dates", () => {
  assert.throws(() => resolveFinancePeriod("custom", "2026-01-01", "2027-02-01"), /366 days/);
  assert.throws(() => resolveFinancePeriod("custom", "bad", "2026-01-02"), /valid custom/);
  assert.throws(() => resolveFinancePeriod("custom", "2026-02-30", "2026-03-02"));
});

test("money conversion preserves integer rupees and rejects unsafe values", () => {
  assert.equal(safeFinanceInteger("9007199254740991"), Number.MAX_SAFE_INTEGER);
  assert.equal(safeFinanceInteger(BigInt(-210)), -210);
  assert.throws(() => safeFinanceInteger("9007199254740992"), /safe integer/);
  assert.throws(() => safeFinanceInteger(1.2), /safe integer/);
  assert.throws(() => safeFinanceInteger("10.5"), /non-integer/);
});

test("averages and growth handle zero denominators and exact integer money", () => {
  assert.equal(exactAverage(1001, 2), 500);
  assert.equal(exactAverage(100, 0), null);
  assert.equal(percentageChange(150, 100), 50);
  assert.equal(percentageChange(50, 100), -50);
  assert.equal(percentageChange(100, 0), null);
  assert.equal(percentageChange(0, 0), null);
});
