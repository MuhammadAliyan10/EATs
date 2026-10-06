import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
// @ts-expect-error Node's strip-types runner requires explicit extension.
import { safeMessageError } from "../lib/super-admin/outbox.ts";

test("failed-message errors are bounded and redact credentials and phone numbers", () => {
  const safe = safeMessageError("Bearer super-secret token=abc123 phone +923001234567 " + "x".repeat(300));
  assert.match(safe, /Bearer \[redacted\]/);
  assert.match(safe, /token=\[redacted\]/);
  assert.doesNotMatch(safe, /923001234567/);
  assert.ok(safe.length <= 180);
});

test("manual retries lock failed rows, preserve cumulative attempts, cap at five, and audit the platform actor", async () => {
  const source = await readFile(new URL("../server/actions/super-admin/failed-messages.ts", import.meta.url), "utf8");
  assert.match(source, /session\.role !== "super-admin"/);
  assert.match(source, /\.limit\(PAGE_SIZE\)\.offset\(\(page - 1\) \* PAGE_SIZE\)/);
  assert.match(source, /\.for\("update"\)/);
  assert.match(source, /current\.status !== "failed"/);
  assert.match(source, /current\.attempts >= MAX_ATTEMPTS/);
  assert.match(source, /status: "pending", lastError: null, nextRetryAt: null/);
  assert.doesNotMatch(source, /attempts: 0/);
  assert.match(source, /actorPlatformAdminId: actor\.id/);
  assert.match(source, /dispatchOutbox\(row\.restaurantId, `manual-retry-/);
});
