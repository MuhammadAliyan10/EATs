import assert from "node:assert/strict";
import test from "node:test";
// @ts-expect-error Node's strip-types test runner needs an explicit .ts extension.
import { calculateBillingBalance, calculateCollectionRate, calculateInvoiceTotal, calculateMrr, displayInvoiceStatus, validateBillingPaymentDate } from "../lib/super-admin/billing.ts";

test("invoice total preserves integer PKR identities and rejects invalid discounts", () => {
  assert.equal(calculateInvoiceTotal(7_000, 500, 1_000), 6_500);
  assert.throws(() => calculateInvoiceTotal(7_000, 500, 7_501), /cannot exceed/);
  assert.throws(() => calculateInvoiceTotal(7_000.5, 0, 0), /whole PKR/);
  assert.throws(() => calculateInvoiceTotal(Number.MAX_SAFE_INTEGER, 1, 0), /safe integer/);
});

test("balances support partial payments and explicit immutable reversals", () => {
  assert.equal(calculateBillingBalance(7_000, [{ amount: 4_000, kind: "payment" }]), 3_000);
  assert.equal(calculateBillingBalance(7_000, [{ amount: 7_000, kind: "payment" }, { amount: 2_000, kind: "reversal" }]), 2_000);
  assert.throws(() => calculateBillingBalance(1_000, [{ amount: 1_001, kind: "payment" }]), /cannot exceed/);
});

test("overdue is a derived subset of positive outstanding invoices", () => {
  const now = new Date("2026-10-04T00:00:00Z");
  assert.equal(displayInvoiceStatus("pending", 1_000, new Date("2026-10-03T00:00:00Z"), now), "overdue");
  assert.equal(displayInvoiceStatus("partially_paid", 0, new Date("2026-10-03T00:00:00Z"), now), "paid");
  assert.equal(displayInvoiceStatus("waived", 0, new Date("2026-10-03T00:00:00Z"), now), "waived");
});

test("MRR includes only active recurring subscriptions and collection rate uses matured due", () => {
  assert.equal(calculateMrr([{ status: "active", monthlyPrice: 3_000 }, { status: "trial", monthlyPrice: 9_000 }, { status: "past_due", monthlyPrice: 4_000 }]), 3_000);
  assert.equal(calculateCollectionRate(6_000, 10_000), 60);
  assert.equal(calculateCollectionRate(0, 0), null);
});

test("billing accepts past and current Pakistan dates but rejects dates before invoice and future dates", () => {
  const now = new Date("2026-10-06T10:00:00.000Z"); // 15:00 in Pakistan
  const invoiceIssued = new Date("2026-10-01T00:00:00.000Z");
  assert.doesNotThrow(() => validateBillingPaymentDate(new Date("2026-10-05T12:00:00+05:00"), invoiceIssued, now));
  assert.doesNotThrow(() => validateBillingPaymentDate(new Date("2026-10-06T23:59:00+05:00"), invoiceIssued, now));
  assert.throws(() => validateBillingPaymentDate(new Date("2026-09-30T23:00:00Z"), invoiceIssued, now), /before the invoice/);
  assert.throws(() => validateBillingPaymentDate(new Date("2026-10-07T00:00:00+05:00"), invoiceIssued, now), /future/);
  assert.throws(() => validateBillingPaymentDate(new Date("2030-10-06T12:00:00+05:00"), invoiceIssued, now), /future/);
});
