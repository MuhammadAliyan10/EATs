import { Pool } from "@neondatabase/serverless";

export type DemoCommand = "seed" | "remove";

export type DemoTarget = {
  databaseUrl: string;
  expectedProjectId: string;
  expectedBranchId: string;
  expectedDatabaseName: string;
};

function endpointKey(databaseUrl: string): string {
  const parsed = new URL(databaseUrl);
  const hostname = parsed.hostname.replace("-pooler.", ".").toLowerCase();
  const database = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
  return `${hostname}/${database}`;
}

/**
 * Demo data always uses an explicitly selected, separate database URL. Local
 * development mode alone is insufficient because .env may point at production.
 */
export function assertDemoTargetEnvironment(
  env: NodeJS.ProcessEnv,
  command: DemoCommand,
): DemoTarget {
  const action = command === "seed" ? "CREATE_DEMO_DATA" : "REMOVE_DEMO_DATA";
  if (env.NODE_ENV === "production") throw new Error("Demo data commands are disabled when NODE_ENV=production.");
  const deploymentMarkers = [env.VERCEL_ENV, env.APP_ENV, env.EATS_ENVIRONMENT, env.DEPLOYMENT_ENV];
  if (deploymentMarkers.some((marker) => marker?.trim().toLowerCase() === "production")) {
    throw new Error("A production deployment marker is set; demo data commands are disabled.");
  }
  if (!["development", "test", "staging"].includes(env.DEMO_DATA_ENVIRONMENT ?? "")) {
    throw new Error("Set DEMO_DATA_ENVIRONMENT to development, test, or staging for the isolated demo database.");
  }
  if (env.DEMO_DATA_CONFIRMATION !== action) {
    throw new Error(`Set DEMO_DATA_CONFIRMATION=${action} to acknowledge this database operation.`);
  }

  const databaseUrl = env.DEMO_DATABASE_URL;
  if (!databaseUrl) throw new Error("DEMO_DATABASE_URL is required; DATABASE_URL is never used by demo commands.");
  let parsed: URL;
  try {
    parsed = new URL(databaseUrl);
  } catch {
    throw new Error("DEMO_DATABASE_URL must be a valid PostgreSQL connection URL.");
  }
  if (!["postgres:", "postgresql:"].includes(parsed.protocol)) {
    throw new Error("DEMO_DATABASE_URL must use the PostgreSQL protocol.");
  }
  if (/(^|[._/-])(prod|production|live)([._/-]|$)/i.test(`${parsed.hostname}/${parsed.pathname}`)) {
    throw new Error("The demo database endpoint or database name looks production-like.");
  }

  const demoKey = endpointKey(databaseUrl);
  const configuredApplicationUrls = [env.DATABASE_URL, env.DATABASE_URL_UNPOOLED, env.POSTGRES_URL, env.POSTGRES_URL_NON_POOLING]
    .filter((value): value is string => Boolean(value));
  if (configuredApplicationUrls.length === 0) {
    throw new Error("A configured application database URL is required so the demo target can be proven separate.");
  }
  if (configuredApplicationUrls.some((value) => {
    try { return endpointKey(value) === demoKey; } catch { return false; }
  })) {
    throw new Error("DEMO_DATABASE_URL points to the same endpoint/database as an application connection URL.");
  }

  const expectedProjectId = env.DEMO_EXPECTED_NEON_PROJECT_ID;
  const expectedBranchId = env.DEMO_EXPECTED_NEON_BRANCH_ID;
  const expectedDatabaseName = env.DEMO_EXPECTED_DATABASE_NAME;
  if (!expectedProjectId || !expectedBranchId || !expectedDatabaseName) {
    throw new Error("Set DEMO_EXPECTED_NEON_PROJECT_ID, DEMO_EXPECTED_NEON_BRANCH_ID, and DEMO_EXPECTED_DATABASE_NAME after verifying the non-production target in Neon.");
  }
  if (decodeURIComponent(parsed.pathname.replace(/^\//, "")) !== expectedDatabaseName) {
    throw new Error("DEMO_DATABASE_URL database name does not match DEMO_EXPECTED_DATABASE_NAME.");
  }
  return { databaseUrl, expectedProjectId, expectedBranchId, expectedDatabaseName };
}

/** Verify live Neon identity and refuse to connect to the configured app branch. */
export async function assertDemoDatabaseIdentity(pool: Pool, target: DemoTarget, env: NodeJS.ProcessEnv): Promise<void> {
  const identity = (await pool.query<{ database_name: string; project_id: string | null; branch_id: string | null }>(`
    select current_database() as database_name,
           current_setting('neon.project_id', true) as project_id,
           current_setting('neon.branch_id', true) as branch_id
  `)).rows[0];
  if (!identity) throw new Error("Could not verify the demo database identity.");
  if (identity.project_id !== target.expectedProjectId || identity.branch_id !== target.expectedBranchId) {
    throw new Error("The connected Neon project/branch does not match the explicitly approved demo target.");
  }
  if (identity.database_name !== target.expectedDatabaseName) {
    throw new Error("The connected database name does not match DEMO_EXPECTED_DATABASE_NAME.");
  }
  const configuredApplicationUrls = [env.DATABASE_URL_UNPOOLED, env.DATABASE_URL, env.POSTGRES_URL_NON_POOLING, env.POSTGRES_URL]
    .filter((value): value is string => Boolean(value));
  for (const applicationUrl of configuredApplicationUrls) {
    const applicationPool = new Pool({ connectionString: applicationUrl, max: 1, connectionTimeoutMillis: 5_000 });
    try {
      const applicationIdentity = (await applicationPool.query<{ project_id: string | null; branch_id: string | null }>(`
        select current_setting('neon.project_id', true) as project_id,
               current_setting('neon.branch_id', true) as branch_id
      `)).rows[0];
      if (applicationIdentity?.project_id === identity.project_id && applicationIdentity.branch_id === identity.branch_id) {
        throw new Error("The demo database is the same Neon branch currently configured for the application.");
      }
    } catch (error) {
      if (error instanceof Error && error.message.includes("same Neon branch")) throw error;
      throw new Error("Could not verify that the configured application database is a different Neon branch.");
    } finally {
      await applicationPool.end();
    }
  }
}
