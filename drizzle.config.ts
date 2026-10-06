import { defineConfig } from "drizzle-kit";
import { loadEnvConfig } from "@next/env";

// Load environment files with the same precedence as the Next.js runtime,
// including .env.local, so Drizzle cannot silently inspect another branch.
loadEnvConfig(process.cwd());

export default defineConfig({
  schema: "./database/schema.ts",
  out: "./database/migrations",
  dialect: "postgresql",
  dbCredentials: {
    // Match the URL used by the application runtime. Do not silently target a
    // different Neon branch through framework-generated POSTGRES_* variables.
    url: process.env.DATABASE_URL || "",
  },
});
