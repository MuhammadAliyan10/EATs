import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// These source-level checks protect the intentionally narrow launch revenue definition
// without requiring a live production database in the unit-test environment.
const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const dashboard = read("../server/actions/super-admin.ts");
const billing = read("../server/actions/super-admin/billing.ts");
const finance = read("../server/actions/super-admin/finance.ts");
const matrix = read("../server/actions/super-admin/matrix.ts");
const billingClient = read("../app/super-admin/finance/billing/_components/billing-client.tsx");
const financeClient = read("../app/super-admin/finance/_components/finance-client.tsx");

test("dashboard, billing, revenue analytics, and matrix use the canonical payment ledger", () => {
  for (const source of [dashboard, billing, finance, matrix]) {
    assert.match(source, /billingPayments/);
    assert.match(source, /signedSubscriptionPayment/);
    assert.match(source, /subscriptionPaymentDateFilter/);
    assert.doesNotMatch(source, /tenantBillingLedger/);
  }
  assert.match(dashboard, /read\("platform revenue"/);
  assert.match(finance, /const aggregateRevenue/);
  assert.match(billing, /received:/);
  assert.match(dashboard, /signedSubscriptionPayment\(billingPayments\.kind, billingPayments\.amount\)/);
  assert.match(finance, /platformRevenue: currentRevenue/);
  assert.match(matrix, /signedSubscriptionPayment\(billingPayments\.kind, billingPayments\.amount\)/);
});

test("GMV is order-based and restricted to delivered orders; it remains separate from Eats revenue", () => {
  assert.match(finance, /completedOrderFilter\(orders\.status\)/);
  assert.match(finance, /gmv: money\(sql`\$\{orders\.totalAmount\}`\)/);
  assert.match(finance, /platformRevenue: currentRevenue/);
  assert.match(finance, /gmv: current\.gmv/);
  assert.match(finance, /platformRevenue: 0/);
});

test("subscription payment recording and reversals refresh all dependent SuperAdmin revenue views", () => {
  assert.match(billing, /function revalidateSubscriptionRevenueSurfaces\(\)/);
  assert.match(billing, /\[BILLING_PATH, "\/super-admin", "\/super-admin\/matrix", "\/super-admin\/finance"\]/);
  assert.equal((billing.match(/revalidateSubscriptionRevenueSurfaces\(\); return \{ success: true, \.\.\.outcome \}/g) ?? []).length, 2);
  assert.match(billingClient, /\["super-admin", "dashboard"\]/);
  assert.match(billingClient, /\["super-admin", "platform-analytics"\]/);
  assert.match(billingClient, /\["super-admin", "finance", "revenue"\]/);
});

test("reporting date filters and buckets use PKT calendar time", () => {
  assert.match(finance, /AT TIME ZONE 'Asia\/Karachi'/);
  assert.match(matrix, /AT TIME ZONE 'Asia\/Karachi'/);
  assert.doesNotMatch(matrix, /AT TIME ZONE 'UTC' AT TIME ZONE 'Asia\/Karachi'/);
  assert.match(billing, /paymentEnd = parsed\.to \? new Date\(new Date\(`\$\{parsed\.to\}T00:00:00\+05:00`\)\.getTime\(\) \+ 86_400_000\)/);
});

test("the current revenue surfaces do not treat legacy commission or fee ledgers as Eats revenue", () => {
  for (const source of [dashboard, billing, finance, matrix]) {
    assert.doesNotMatch(source, /tenantBillingLedger/);
    assert.doesNotMatch(source, /fixed_fee/);
    assert.doesNotMatch(source, /commissionAmount/);
  }
});

test("legacy negative commission and fixed-fee rows are excluded from current Eats revenue", () => {
  for (const source of [dashboard, billing, finance, matrix]) {
    assert.doesNotMatch(source, /tenantBillingLedger/);
    assert.doesNotMatch(source, /fixed_fee/);
    assert.doesNotMatch(source, /commissionAmount/);
    assert.doesNotMatch(source, /tenant_billing_ledger/);
  }
  assert.match(financeClient, /Restaurant GMV/i);
  assert.match(financeClient, /Eats Revenue|Subscription Revenue/i);
});
