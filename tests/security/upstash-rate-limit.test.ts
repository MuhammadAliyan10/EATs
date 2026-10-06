import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { consumeRateLimitForTest, RateLimitUnavailableError } from "@/lib/auth/rate-limit";

const originalFetch = globalThis.fetch;
const originalUrl = process.env.UPSTASH_REDIS_REST_URL;
const originalToken = process.env.UPSTASH_REDIS_REST_TOKEN;
const originalVercelEnv = process.env.VERCEL_ENV;
const originalNodeEnv = process.env.NODE_ENV;

function configureRedis() {
  process.env.UPSTASH_REDIS_REST_URL = "https://unit-test.upstash.io";
  process.env.UPSTASH_REDIS_REST_TOKEN = "unit-test-token";
  process.env.VERCEL_ENV = "test";
}

afterEach(() => {
  globalThis.fetch = originalFetch;
  if (originalUrl === undefined) delete process.env.UPSTASH_REDIS_REST_URL;
  else process.env.UPSTASH_REDIS_REST_URL = originalUrl;
  if (originalToken === undefined) delete process.env.UPSTASH_REDIS_REST_TOKEN;
  else process.env.UPSTASH_REDIS_REST_TOKEN = originalToken;
  if (originalVercelEnv === undefined) delete process.env.VERCEL_ENV;
  else process.env.VERCEL_ENV = originalVercelEnv;
  if (originalNodeEnv === undefined) Reflect.deleteProperty(process.env, "NODE_ENV");
  else Reflect.set(process.env, "NODE_ENV", originalNodeEnv);
});

test("Upstash consumes IP and identifier dimensions in one atomic EVAL request", async () => {
  configureRedis();
  let requestBody: string | undefined;
  let requestUrl: string | undefined;
  globalThis.fetch = async (input, init) => {
    requestUrl = String(input);
    requestBody = String(init?.body);
    return Response.json({ result: [1, 0] });
  };

  const result = await consumeRateLimitForTest("customer:login", [
    { name: "account", value: "+923001234567", limit: 8 },
    { name: "ip", value: "203.0.113.8", limit: 30 },
  ], 900_000);

  assert.deepEqual(result, { allowed: true, retryAfterSeconds: 0 });
  assert.equal(requestUrl, "https://unit-test.upstash.io");
  const command = JSON.parse(requestBody!) as string[];
  assert.equal(command[0], "EVAL");
  assert.equal(command[2], "2");
  assert.match(command[3]!, /customer:login:account:/);
  assert.match(command[4]!, /customer:login:ip:/);
  assert.equal(command[5], "900000");
  assert.equal(command[6], "8");
  assert.equal(command[7], "30");
  assert.match(command[1]!, /PEXPIRE/);
});

test("limit exceeded returns a positive retry delay from the shared window TTL", async () => {
  configureRedis();
  globalThis.fetch = async () => Response.json({ result: [0, 37] });
  assert.deepEqual(await consumeRateLimitForTest("public:search", [
    { name: "ip", value: "203.0.113.8", limit: 120 },
  ], 900_000), { allowed: false, retryAfterSeconds: 37 });
});

test("server instances derive the same Redis key and fixed-window TTL is set only on first increment", async () => {
  configureRedis();
  const bodies: string[] = [];
  globalThis.fetch = async (_input, init) => {
    bodies.push(String(init?.body));
    return Response.json({ result: [1, 0] });
  };
  const dimension = [{ name: "ip", value: "203.0.113.8", limit: 120 }];
  await consumeRateLimitForTest("public:search", dimension, 900_000);
  await consumeRateLimitForTest("public:search", dimension, 900_000);
  const first = JSON.parse(bodies[0]!) as string[];
  const second = JSON.parse(bodies[1]!) as string[];
  assert.equal(first[3], second[3]);
  assert.match(first[1]!, /if count == 1 then redis\.call\('PEXPIRE'/);
});

test("malformed identifiers are rejected before contacting Redis", async () => {
  configureRedis();
  let called = false;
  globalThis.fetch = async () => {
    called = true;
    return Response.json({ result: [1, 0] });
  };
  await assert.rejects(
    consumeRateLimitForTest("public:search", [{ name: "ip", value: "  ", limit: 10 }], 900_000),
    TypeError,
  );
  assert.equal(called, false);
});

test("missing Redis configuration fails closed with no database fallback", async () => {
  delete process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.UPSTASH_REDIS_REST_TOKEN;
  let called = false;
  globalThis.fetch = async () => {
    called = true;
    return Response.json({ result: [1, 0] });
  };
  await assert.rejects(
    consumeRateLimitForTest("public:search", [{ name: "ip", value: "203.0.113.8", limit: 120 }], 900_000),
    RateLimitUnavailableError,
  );
  assert.equal(called, false);
});

test("local development uses a bounded process-local fallback when Redis is not configured", async () => {
  delete process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.UPSTASH_REDIS_REST_TOKEN;
  Reflect.set(process.env, "NODE_ENV", "development");
  const scope = `development-fallback-${Date.now()}`;
  const dimensions = [{ name: "ip", value: "203.0.113.19", limit: 2 }];

  assert.deepEqual(await consumeRateLimitForTest(scope, dimensions, 900_000, true), { allowed: true, retryAfterSeconds: 0 });
  assert.deepEqual(await consumeRateLimitForTest(scope, dimensions, 900_000, true), { allowed: true, retryAfterSeconds: 0 });
  const limited = await consumeRateLimitForTest(scope, dimensions, 900_000, true);
  assert.equal(limited.allowed, false);
  if (!limited.allowed) assert.ok(limited.retryAfterSeconds > 0);
});

test("Upstash timeout or service errors fail closed", async () => {
  configureRedis();
  globalThis.fetch = async () => { throw new Error("timeout"); };
  await assert.rejects(
    consumeRateLimitForTest("public:checkout", [{ name: "ip", value: "203.0.113.8", limit: 20 }], 900_000),
    RateLimitUnavailableError,
  );
});
