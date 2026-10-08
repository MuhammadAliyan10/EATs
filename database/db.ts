import { Pool } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-serverless";
import * as schema from "./schema";
import * as reputationSchema from "./reputation-schema";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL must be defined in the environment.");
}

const databaseHost = new URL(process.env.DATABASE_URL).hostname;
const usesNeonPooler = databaseHost.includes("-pooler.");
const isNeonHost = databaseHost.endsWith(".neon.tech");
const isVercelProduction = process.env.NODE_ENV === "production" && process.env.VERCEL === "1";

if (isVercelProduction && isNeonHost && !usesNeonPooler) {
  console.warn("[database] Production DATABASE_URL uses a direct Neon endpoint. Use the pooled (-pooler) connection string for serverless traffic.");
}

// Use a global singleton in development to prevent connection exhaustion from HMR
const globalForDb = globalThis as unknown as {
  pool: Pool | undefined;
};

const pool = globalForDb.pool ?? new Pool({
  connectionString: process.env.DATABASE_URL,
  // Cap direct connections per Vercel function instance. Local and pooled
  // connections retain enough room for concurrent requests.
  max: isVercelProduction && !usesNeonPooler ? 2 : 8,
  idleTimeoutMillis: 10_000, // release idle connections after 10s
  connectionTimeoutMillis: 5_000, // fail fast rather than queue indefinitely
});

if (process.env.NODE_ENV !== "production") globalForDb.pool = pool;

export const db = drizzle({ client: pool, schema: { ...schema, ...reputationSchema } });
