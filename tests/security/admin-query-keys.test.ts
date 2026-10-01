import assert from "node:assert/strict";
import test from "node:test";
import { adminQueryKeys } from "../../lib/admin-query-keys";

test("tenant query keys cannot collide across restaurant accounts", () => {
  const tenantA = adminQueryKeys.reviews("tenant-a", false, 1);
  const tenantB = adminQueryKeys.reviews("tenant-b", false, 1);
  assert.notDeepEqual(tenantA, tenantB);
  assert.equal(tenantA[1], "tenant-a");
  assert.equal(tenantB[1], "tenant-b");
});
