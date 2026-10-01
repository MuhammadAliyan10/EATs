import assert from "node:assert/strict";
import test from "node:test";
// @ts-expect-error Node's strip-types test runner needs the explicit .ts extension.
import { isAccessSnapshotCurrent, needsAdminReplacement, needsOperationalReassignment } from "../../lib/super-admin/user-access.ts";

const current = { role: "admin" as const, restaurantId: "tenant-a", isActive: true };

test("an unchanged access snapshot can be edited", () => {
  assert.equal(isAccessSnapshotCurrent(current, { ...current }), true);
});

test("stale role changes are rejected", () => {
  assert.equal(isAccessSnapshotCurrent({ ...current, role: "manager" }, current), false);
});

test("cross-tenant stale snapshots are rejected", () => {
  assert.equal(isAccessSnapshotCurrent({ ...current, restaurantId: "tenant-b" }, current), false);
});

test("stale active-state snapshots are rejected", () => {
  assert.equal(isAccessSnapshotCurrent({ ...current, isActive: false }, current), false);
});

test("demoting the only active restaurant admin is blocked", () => {
  assert.equal(needsAdminReplacement({ ...current, nextRole: "manager", activeAdminCount: 1 }), true);
});

test("demoting an admin is allowed when another active admin remains", () => {
  assert.equal(needsAdminReplacement({ ...current, nextRole: "manager", activeAdminCount: 2 }), false);
});

test("disabling the only active restaurant admin is blocked", () => {
  assert.equal(needsAdminReplacement({ ...current, nextIsActive: false, activeAdminCount: 1 }), true);
});

test("disabling a non-admin does not invoke the last-admin guard", () => {
  assert.equal(needsAdminReplacement({ role: "rider", isActive: true, nextIsActive: false, activeAdminCount: 0 }), false);
});

test("a disabled admin does not remove the last active admin", () => {
  assert.equal(needsAdminReplacement({ role: "admin", isActive: false, nextRole: "manager", activeAdminCount: 0 }), false);
});

test("rider access changes require delivery reassignment checks", () => {
  assert.equal(needsOperationalReassignment("rider"), true);
});

test("waiter access changes require dine-in assignment checks", () => {
  assert.equal(needsOperationalReassignment("waiter"), true);
});

test("non-operational staff roles do not require rider/waiter assignment checks", () => {
  assert.equal(needsOperationalReassignment("manager"), false);
  assert.equal(needsOperationalReassignment("kitchen"), false);
});
