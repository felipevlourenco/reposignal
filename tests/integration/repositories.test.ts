import { and, eq, sql, TransactionRollbackError } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { http, HttpResponse } from "msw";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import {
  isAccountSaved,
  listMonitoredAccounts,
  listSavedAccounts,
  removeAccountForBrowser,
  saveAccountForBrowser,
} from "../../src/features/accounts/saved-accounts";
import { getRecentActivity } from "../../src/features/repositories/recent-activity";
import { getPublicCatalog } from "../../src/features/accounts/catalog";
import * as dbClient from "../../src/lib/server/db/client";
import { createDatabase } from "../../src/lib/server/db/client";
import { browserSessions, githubAccounts, recentActivityCache, repositories, sourceStates, workspaces } from "../../src/lib/server/db/schema";
import { readDatabaseUrl } from "../../src/lib/server/env";
import { upstream } from "./setup";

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

it("keeps the previous complete catalog when a refresh fails after page one", async () => {
  const accountId = 501n;
  const repoId = 601;
  const login = "catalog-cache-fixture";
  const listUrl = `https://api.github.com/users/${login}/repos`;
  const fixture = {
    id: repoId,
    name: "original-repo",
    owner: { id: Number(accountId) },
    private: false,
    description: null,
    language: null,
    fork: false,
    archived: false,
    stargazers_count: 7,
    forks_count: 0,
  };
  const getDatabase = vi.spyOn(dbClient, "getDatabase").mockReturnValue(database.db);

  let listRequests = 0;
  let refreshing = false;
  upstream.use(
    http.get(`https://api.github.com/users/${login}`, () =>
      HttpResponse.json({ id: Number(accountId), login, type: "User" })),
    http.get(listUrl, ({ request }) => {
      listRequests += 1;
      if (!refreshing) return HttpResponse.json([fixture]);
      if (new URL(request.url).searchParams.get("page") === "2") {
        return HttpResponse.json({ message: "Unavailable" }, { status: 503 });
      }
      return HttpResponse.json([{ ...fixture, stargazers_count: 99 }], {
        headers: { Link: `<${listUrl}?page=2>; rel="next"` },
      });
    }),
  );

  try {
    await expect(getPublicCatalog(login)).resolves.toMatchObject({ kind: "ready", stale: false });
    await expect(getPublicCatalog(login)).resolves.toMatchObject({ kind: "ready", stale: false });
    expect(listRequests).toBe(1);

    await database.db.update(sourceStates)
      .set({ lastSuccessAt: new Date(Date.now() - 6 * 60_000) })
      .where(eq(sourceStates.subjectKey, accountId.toString()));
    refreshing = true;

    await expect(getPublicCatalog(login)).resolves.toMatchObject({
      kind: "ready",
      stale: true,
      catalog: { repositories: [{ name: "original-repo", latestStars: 7n }] },
    });
    expect(listRequests).toBe(3);
  } finally {
    getDatabase.mockRestore();
    await database.db.delete(sourceStates).where(eq(sourceStates.subjectKey, accountId.toString()));
    await database.db.delete(repositories).where(eq(repositories.accountId, accountId));
    await database.db.delete(githubAccounts).where(eq(githubAccounts.id, accountId));
  }
});

it("keeps browser saves private and removes enrollment after the final save is removed", async () => {
  const accountId = 701n;
  const now = new Date();
  const ids = new Set<string>();
  const getDatabase = vi.spyOn(dbClient, "getDatabase").mockReturnValue(database.db);
  try {
    await database.db.insert(githubAccounts).values({
      id: accountId,
      login: "browser-save-fixture",
      kind: "user",
    });

    const first = await saveAccountForBrowser(accountId, undefined, now);
    if ("error" in first) throw new Error(first.error);
    ids.add(first.session.workspaceId);
    const token = first.session.token;

    const duplicate = await saveAccountForBrowser(accountId, token, now);
    if ("error" in duplicate) throw new Error(duplicate.error);
    expect(duplicate.session.workspaceId).toBe(first.session.workspaceId);
    await expect(listSavedAccounts(token)).resolves.toMatchObject([{ id: accountId }]);
    await expect(listSavedAccounts(undefined)).resolves.toEqual([]);
    await expect(removeAccountForBrowser(accountId, undefined, now)).resolves.toBeUndefined();

    const [persistedSession] = await database.db
      .select({ hash: browserSessions.cookieTokenHash })
      .from(browserSessions)
      .where(eq(browserSessions.workspaceId, first.session.workspaceId));
    expect(persistedSession.hash).toMatch(/^[a-f0-9]{64}$/);
    expect(persistedSession.hash).not.toBe(token);

    const other = await saveAccountForBrowser(accountId, undefined, now);
    if ("error" in other) throw new Error(other.error);
    ids.add(other.session.workspaceId);

    await removeAccountForBrowser(accountId, other.session.token, now);
    await expect(listSavedAccounts(other.session.token)).resolves.toEqual([]);
    await expect(isAccountSaved(token, accountId)).resolves.toBe(true);
    expect(await listMonitoredAccounts(now)).toContainEqual({ accountId });
    expect(await listMonitoredAccounts(first.session.expiresAt)).not.toContainEqual({ accountId });

    await removeAccountForBrowser(accountId, token, now);
    await expect(listSavedAccounts(token)).resolves.toEqual([]);
    expect(await listMonitoredAccounts(now)).not.toContainEqual({ accountId });
  } finally {
    getDatabase.mockRestore();
    for (const id of ids) await database.db.delete(workspaces).where(eq(workspaces.id, id));
    await database.db.delete(githubAccounts).where(eq(githubAccounts.id, accountId));
  }
});

it("retains the last successful issue sync when only the Issues endpoint fails", async () => {
  const accountId = 801n;
  const repo = {
    id: 802n,
    owner: "activity-cache-fixture",
    name: "activity",
    description: null,
    issuesEnabled: true,
    url: "https://github.com/activity-cache-fixture/activity",
  };
  const lastSuccess = new Date(Date.now() - 16 * 60_000);
  const oldIssue = {
    number: 5, title: "Cached issue", state: "open",
    updatedAt: lastSuccess.toISOString(), url: `${repo.url}/issues/5`,
  } as const;

  const getDatabase = vi.spyOn(dbClient, "getDatabase").mockReturnValue(database.db);
  try {
    await database.db.insert(githubAccounts).values({ id: accountId, login: repo.owner, kind: "user" });
    await database.db.insert(repositories).values({
      id: repo.id, accountId, name: repo.name, htmlUrl: repo.url,
      isFork: false, isArchived: false, publicAvailable: true,
      latestStars: 0n, latestForks: 0n, observedAt: lastSuccess,
    });
    await database.db.insert(recentActivityCache).values({
      repositoryId: repo.id, kind: "issue", items: [oldIssue], observedAt: lastSuccess,
    });
    upstream.use(
      http.get("https://api.github.com/repos/activity-cache-fixture/activity/issues", () =>
        HttpResponse.json({ message: "Unavailable" }, { status: 503 })),
      http.get("https://api.github.com/repos/activity-cache-fixture/activity/pulls", () =>
        HttpResponse.json([{ number: 7, title: "A live PR", state: "open", updated_at: lastSuccess.toISOString() }])),
    );

    const [issues, pulls] = await Promise.all([
      getRecentActivity(repo, "issue"),
      getRecentActivity(repo, "pull"),
    ]);
    expect(issues).toEqual({ kind: "ready", items: [oldIssue], observedAt: lastSuccess, stale: true });
    expect(pulls).toMatchObject({ kind: "ready", items: [{ number: 7 }], stale: false });
    expect(await database.db.select().from(recentActivityCache)
      .where(eq(recentActivityCache.repositoryId, repo.id))).toHaveLength(2);
  } finally {
    getDatabase.mockRestore();
    await database.db.delete(repositories).where(eq(repositories.id, repo.id));
    await database.db.delete(githubAccounts).where(eq(githubAccounts.id, accountId));
  }
});
