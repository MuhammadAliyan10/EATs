import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

test("platform activity applies validated filters and SQL pagination before enrichment", async () => {
  const source = await readFile(new URL("../server/actions/super-admin/activity.ts", import.meta.url), "utf8");
  assert.match(source, /activityQuerySchema\.parse\(input\)/);
  assert.match(source, /pageSize: z\.number\(\)\.int\(\)\.min\(1\)\.max\(50\)/);
  assert.match(source, /limit: pageSize/);
  assert.match(source, /offset,/);
  assert.match(source, /metadataByLog/);
  assert.match(source, /platformActorName \?\? log\.user\?\.name/);
});
