import assert from "node:assert/strict";
import test from "node:test";
import { loginSchema } from "../../lib/validations/auth";

test("login trims and lowercases email without changing the password", () => {
  const result = loginSchema.safeParse({ email: "  Owner@Example.com  ", password: "  secret  " });
  assert.equal(result.success, true);
  if (result.success) {
    assert.equal(result.data.email, "owner@example.com");
    assert.equal(result.data.password, "  secret  ");
  }
});

test("login accepts email only because the existing auth model has no phone lookup", () => {
  assert.equal(loginSchema.safeParse({ email: "owner@example.com", password: "secret1" }).success, true);
  assert.equal(loginSchema.safeParse({ email: "03026767428", password: "secret1" }).success, false);
});

test("login rejects blank, malformed, and oversized credentials", () => {
  assert.equal(loginSchema.safeParse({ email: "   ", password: "secret1" }).success, false);
  assert.equal(loginSchema.safeParse({ email: "not-an-email", password: "secret1" }).success, false);
  assert.equal(loginSchema.safeParse({ email: `${"a".repeat(245)}@example.com`, password: "secret1" }).success, false);
  assert.equal(loginSchema.safeParse({ email: "owner@example.com", password: "x".repeat(257) }).success, false);
});

test("login rejects an empty or too-short password", () => {
  assert.equal(loginSchema.safeParse({ email: "owner@example.com", password: "" }).success, false);
  assert.equal(loginSchema.safeParse({ email: "owner@example.com", password: "12345" }).success, false);
});
