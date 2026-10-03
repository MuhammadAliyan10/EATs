import assert from "node:assert/strict";
import test from "node:test";
import { readLimitedBody } from "../../lib/http/read-limited-body";

test("accepts a request body at the configured byte limit", async () => {
  const result = await readLimitedBody(new Request("https://example.test", { method: "POST", body: "abcd" }), 4);
  assert.deepEqual(result, { ok: true, text: "abcd" });
});

test("rejects an oversized streaming body before buffering it in full", async () => {
  const chunks = [new TextEncoder().encode("abcd"), new TextEncoder().encode("efgh")];
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      const next = chunks.shift();
      if (next) controller.enqueue(next);
      else controller.close();
    },
  });
  const result = await readLimitedBody(new Request("https://example.test", { method: "POST", body, duplex: "half" } as RequestInit & { duplex: "half" }), 5);
  assert.deepEqual(result, { ok: false, reason: "too-large" });
});

test("rejects malformed UTF-8 as an unreadable body", async () => {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new Uint8Array([0xff]));
      controller.close();
    },
  });
  const result = await readLimitedBody(new Request("https://example.test", { method: "POST", body, duplex: "half" } as RequestInit & { duplex: "half" }), 5);
  assert.deepEqual(result, { ok: false, reason: "unreadable" });
});
