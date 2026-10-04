import assert from "node:assert/strict";
import test from "node:test";
import { assertDemoTargetEnvironment } from "./demo-data-safety";

const safeEnvironment: NodeJS.ProcessEnv = {
  NODE_ENV: "development",
  DEMO_DATA_ENVIRONMENT: "development",
  DEMO_DATA_CONFIRMATION: "CREATE_DEMO_DATA",
  DEMO_DATABASE_URL: "postgresql://demo:secret@ep-demo.us-east-1.aws.neon.tech/demo_db?sslmode=require",
  DEMO_EXPECTED_NEON_PROJECT_ID: "project-demo",
  DEMO_EXPECTED_NEON_BRANCH_ID: "br-demo",
  DEMO_EXPECTED_DATABASE_NAME: "demo_db",
  DATABASE_URL: "postgresql://app:secret@ep-app.us-east-1.aws.neon.tech/app_db?sslmode=require",
};

test("accepts only an explicit isolated non-production demo target", () => {
  const target = assertDemoTargetEnvironment(safeEnvironment, "seed");
  assert.equal(target.expectedProjectId, "project-demo");
  assert.equal(target.expectedBranchId, "br-demo");
  assert.equal(target.expectedDatabaseName, "demo_db");
});

test("refuses production runtime", () => {
  assert.throws(() => assertDemoTargetEnvironment({ ...safeEnvironment, NODE_ENV: "production" }, "seed"), /NODE_ENV=production/);
});

test("refuses production deployment markers", () => {
  assert.throws(() => assertDemoTargetEnvironment({ ...safeEnvironment, VERCEL_ENV: "production" }, "seed"), /production deployment marker/);
});

test("requires explicit action acknowledgment", () => {
  assert.throws(() => assertDemoTargetEnvironment({ ...safeEnvironment, DEMO_DATA_CONFIRMATION: undefined }, "seed"), /DEMO_DATA_CONFIRMATION=CREATE_DEMO_DATA/);
  assert.throws(() => assertDemoTargetEnvironment({ ...safeEnvironment, DEMO_DATA_CONFIRMATION: "CREATE_DEMO_DATA" }, "remove"), /DEMO_DATA_CONFIRMATION=REMOVE_DEMO_DATA/);
});

test("never falls back to the application database", () => {
  assert.throws(() => assertDemoTargetEnvironment({ ...safeEnvironment, DEMO_DATABASE_URL: undefined }, "seed"), /DEMO_DATABASE_URL is required/);
});

test("refuses the configured application endpoint/database", () => {
  assert.throws(() => assertDemoTargetEnvironment({
    ...safeEnvironment,
    DEMO_DATABASE_URL: "postgresql://app:secret@ep-app.us-east-1.aws.neon.tech/app_db?sslmode=require",
  }, "seed"), /same endpoint\/database/);
});

test("requires all expected Neon identity values and database name", () => {
  assert.throws(() => assertDemoTargetEnvironment({ ...safeEnvironment, DEMO_EXPECTED_NEON_BRANCH_ID: undefined }, "seed"), /DEMO_EXPECTED_NEON_PROJECT_ID/);
  assert.throws(() => assertDemoTargetEnvironment({ ...safeEnvironment, DEMO_EXPECTED_DATABASE_NAME: "other_db" }, "seed"), /database name does not match/);
});

test("refuses production-like endpoint and database names", () => {
  assert.throws(() => assertDemoTargetEnvironment({
    ...safeEnvironment,
    DEMO_DATABASE_URL: "postgresql://x:y@ep-prod.us-east-1.aws.neon.tech/demo_db",
  }, "seed"), /looks production-like/);
  assert.throws(() => assertDemoTargetEnvironment({
    ...safeEnvironment,
    DEMO_DATABASE_URL: "postgresql://x:y@ep-demo.us-east-1.aws.neon.tech/production",
  }, "seed"), /looks production-like/);
});
