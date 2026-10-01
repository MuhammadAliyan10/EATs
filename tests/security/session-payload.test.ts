import assert from "node:assert/strict";
import test from "node:test";
import { parseSessionClaims } from "../../lib/auth/session-payload";
import { DEFAULT_RBAC_MATRIX } from "../../lib/auth/rbac";

const validTenantClaims = {
  id: "11111111-1111-4111-8111-111111111111",
  email: "admin@example.test",
  name: "Admin",
  role: "manager",
  restaurantId: "22222222-2222-4222-8222-222222222222",
  restaurantName: "Tenant A",
  sessionVersion: 1,
  permissions: { ...DEFAULT_RBAC_MATRIX, maxDiscountPercentage: 10 },
};

test("valid session claims pass runtime validation", () => {
  const parsed = parseSessionClaims(validTenantClaims);
  assert.ok(parsed && parsed.role !== "super-admin");
  assert.equal(parsed.restaurantId, validTenantClaims.restaurantId);
});

test("malformed and tampered tenant claims are rejected", () => {
  assert.equal(parseSessionClaims({ ...validTenantClaims, restaurantId: "tenant-b" }), null);
  assert.equal(parseSessionClaims({ ...validTenantClaims, role: "owner" }), null);
  assert.equal(parseSessionClaims({ ...validTenantClaims, permissions: { orders: { read: "yes" } } }), null);
  assert.equal(parseSessionClaims({ ...validTenantClaims, sessionVersion: 0 }), null);
});
