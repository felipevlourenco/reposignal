import "server-only";

import { drizzle } from "drizzle-orm/node-postgres";
import { Pool, type PoolConfig } from "pg";
import { readDatabaseUrl } from "../env";
import * as schema from "./schema";

export function createDatabase(config: PoolConfig) {
  const pool = new Pool({
    max: 5,
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 10_000,
    ...config,
  });

  // An idle client can disconnect when PostgreSQL shuts down.
  pool.on("error", () => {
    console.error("An idle PostgreSQL connection was lost.");
  });

  return { db: drizzle(pool, { schema }), pool };
}

let database: ReturnType<typeof createDatabase> | undefined;

export function getDatabase() {
  database ??= createDatabase({ connectionString: readDatabaseUrl("DATABASE_URL") });
  return database.db;
}
