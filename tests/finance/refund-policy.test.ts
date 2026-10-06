import assert from "node:assert/strict";
import test from "node:test";
import { evaluateFullRefund } from "../../lib/finance/refund-policy";
import { hasPermission } from "../../lib/auth/rbac";

test("full refunds require a paid order with one verified, positive integer payment", () => {
  assert.deepEqual(evaluateFullRefund("paid", 599, 0), {
    allowed: true, paidAmount: 599, refundedAmount: 0, refundableAmount: 599,
  });
  assert.equal(evaluateFullRefund("unpaid", 599, 0).allowed, false);
  assert.equal(evaluateFullRefund("collected_by_rider", 599, 0).allowed, false);
  assert.equal(evaluateFullRefund("refunded", 599, 599).allowed, false);
  assert.equal(evaluateFullRefund("paid", 0, 0).allowed, false);
  assert.equal(evaluateFullRefund("paid", 599.5, 0).allowed, false);
});

test("zero, negative, excess, or prior partial refund totals are rejected", () => {
  assert.equal(evaluateFullRefund("paid", 0, 0).allowed, false);
  assert.equal(evaluateFullRefund("paid", 599, -1).allowed, false);
  assert.equal(evaluateFullRefund("paid", 599, 600).allowed, false);
  const partial = evaluateFullRefund("paid", 599, 100);
  assert.equal(partial.allowed, false);
  if (!partial.allowed) assert.match(partial.error, /Partial refunds are not supported/);
});

test("refund permission follows existing finance update policy", () => {
  const base = { id: "u", email: "u@example.test", name: "Staff", sessionVersion: 1, restaurantId: "tenant-a", restaurantName: "A" };
  const manager = { ...base, role: "manager" as const, permissions: {
    menu: { read: false, create: false, update: false, delete: false },
    finance: { read: true, create: false, update: true, delete: false },
    coupons: { read: false, create: false, update: false, delete: false },
    inventory: { read: false, create: false, update: false, delete: false },
    staff: { read: false, create: false, update: false, delete: false },
    orders: { read: true, create: false, update: false, delete: false },
    whatsapp: { read: false, create: false, update: false, delete: false },
    maxDiscountPercentage: 0,
  } };
  assert.equal(hasPermission(manager, "finance", "update"), true);
  assert.equal(hasPermission({ ...manager, permissions: { ...manager.permissions, finance: { ...manager.permissions.finance, update: false } } }, "finance", "update"), false);
  for (const role of ["kitchen", "waiter", "rider"] as const) {
    assert.equal(hasPermission({ ...base, role, permissions: manager.permissions }, "finance", "update"), false);
  }
});
