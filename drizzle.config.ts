import { loadEnvConfig } from "@next/env";
import { defineConfig } from "drizzle-kit";
import { readDatabaseUrl } from "./src/lib/server/env";

loadEnvConfig(process.cwd());

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/lib/server/db/schema.ts",
  out: "./drizzle",
  ...(process.env.DATABASE_MIGRATION_URL
    ? { dbCredentials: { url: readDatabaseUrl("DATABASE_MIGRATION_URL") } }
    : {}),
});
