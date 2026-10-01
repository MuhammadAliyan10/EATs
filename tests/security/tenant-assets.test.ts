import assert from "node:assert/strict";
import test from "node:test";
import { assertTenantAssetKey, getVerifiedTenantAssetKey } from "../../lib/storage/tenant-assets";

const tenantA = "11111111-1111-4111-8111-111111111111";
const tenantB = "22222222-2222-4222-8222-222222222222";
const base = "https://assets.example.test/public";

test("tenant asset URL resolves only for its owning tenant", () => {
  const url = `${base}/tenants/${tenantA}/menu/item.webp`;
  assert.equal(getVerifiedTenantAssetKey(url, tenantA, base), `tenants/${tenantA}/menu/item.webp`);
  assert.equal(getVerifiedTenantAssetKey(url, tenantB, base), null);
});

test("tenant asset validation rejects host, traversal, query, and encoded separator attacks", () => {
  assert.equal(getVerifiedTenantAssetKey(`https://evil.test/public/tenants/${tenantA}/menu/item.webp`, tenantA, base), null);
  assert.equal(getVerifiedTenantAssetKey(`${base}/tenants/${tenantA}/menu/item.webp?token=1`, tenantA, base), null);
  assert.equal(getVerifiedTenantAssetKey(`${base}/tenants/${tenantA}/menu/%2Fsecret`, tenantA, base), null);
  assert.throws(() => assertTenantAssetKey(tenantA, `tenants/${tenantB}/menu/item.webp`));
});
