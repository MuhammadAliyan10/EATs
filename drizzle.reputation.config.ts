import { defineConfig } from "drizzle-kit";
import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd());

export default defineConfig({
  schema: "./database/reputation-schema.ts",
  out: "./database/reputation-migrations",
  dialect: "postgresql",
  migrations: { table: "__drizzle_reputation_migrations" },
  dbCredentials: { url: process.env.DATABASE_URL || "" },
});
