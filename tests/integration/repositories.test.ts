import { and, eq, sql, TransactionRollbackError } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { afterAll, beforeAll, expect, it } from "vitest";
import { createDatabase } from "../../src/lib/server/db/client";
import { githubAccounts, repositories } from "../../src/lib/server/db/schema";
import { readDatabaseUrl } from "../../src/lib/server/env";

let database: ReturnType<typeof createDatabase>;

beforeAll(async () => {
  const connectionString = readDatabaseUrl("TEST_DATABASE_URL");
  // Forbid PGDATABASE defaults and accidental use of the app database.
  if (!new URL(connectionString).pathname.endsWith("_test")) {
    throw new Error("TEST_DATABASE_URL must point to a dedicated database ending in _test.");
  }

  database = createDatabase({ connectionString });
  const result = await database.pool.query<{ name: string }>(
    "select current_database() as name",
  );
  if (!result.rows[0]?.name.endsWith("_test")) {
    throw new Error("The connected database name must end in _test.");
  }

  await migrate(database.db, { migrationsFolder: "./drizzle" });
});

afterAll(async () => {
  await database?.pool.end();
});

it("stores and retrieves a normalized repository with its account", async () => {
  const observedAt = new Date("2026-11-30T06:00:00Z");
  const account = { id: 101n, login: "felipevlourenco", kind: "user" } as const;
  const repository = {
    id: 9_007_199_254_740_993n,
    accountId: account.id,
    name: "tintora",
    htmlUrl: "https://github.com/felipevlourenco/tintora",
    description: null,
    language: "TypeScript",
    isFork: false,
    isArchived: false,
    publicAvailable: true,
    latestStars: 128n,
    latestForks: 0n,
    observedAt,
  };

  await expect(database.db.transaction(async (tx) => {
    await tx.insert(githubAccounts).values(account);
    await tx.insert(repositories).values(repository);

    const result = await tx
      .select({ repo: repositories, owner: githubAccounts.login })
      .from(repositories)
      .innerJoin(githubAccounts, eq(repositories.accountId, githubAccounts.id))
      .where(and(
        sql`lower(${githubAccounts.login}) = ${"FelipeVLourenco".toLowerCase()}`,
        sql`lower(${repositories.name}) = ${"Tintora".toLowerCase()}`,
      ));

    expect(result).toEqual([{ repo: repository, owner: account.login }]);
    // Roll back fixture rows even on a passing test.
    tx.rollback();
  })).rejects.toBeInstanceOf(TransactionRollbackError);
});
