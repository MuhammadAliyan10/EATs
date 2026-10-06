import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

test("legacy SuperAdmin admin toggle serializes on tenant and checks live admin rows before updating", async () => {
  const source = await readFile(new URL("../server/actions/super-admin/restaurants.ts", import.meta.url), "utf8");
  const action = source.slice(source.indexOf("export async function setRestaurantAdminStatus"), source.indexOf("export async function addRestaurantAdmin"));
  const tenantLock = action.indexOf(".from(restaurants).where(eq(restaurants.id, current.restaurantId)).limit(1).for(\"update\")");
  const currentAdmins = action.indexOf("const admins = await tx.select");
  const invariant = action.indexOf("admins.filter((row) => row.isActive).length <= 1");
  const mutation = action.indexOf("await tx.update(users)");
  assert.ok(tenantLock >= 0 && currentAdmins > tenantLock && invariant > currentAdmins && mutation > invariant);
  assert.match(action.slice(mutation), /eq\(users\.isActive, target\.isActive === true\)/);
  assert.match(action, /await tx\.insert\(activityLog\)/);
  assert.match(action, /tenant\.isActive && admins\.filter/);
});
