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
import { readAccountGrowth, readCounterSnapshots } from "../../src/features/repositories/counter-snapshots";
import { collectRepositoryCounts } from "../../src/lib/server/sync/repository-counts";
import { dailyCounterChanges } from "../../src/lib/metrics/repository-counts";
import { readAccountReleaseGrowth } from "../../src/features/repositories/release-history";
import { readAccountReleaseTotals, readLatestReleaseInventory } from "../../src/features/repositories/release-inventory";
import { collectReleaseScan } from "../../src/lib/server/sync/releases";
import {
  linkNpmPackage, listLinkedNpmPackages, listRepositoryPackages, unlinkNpmPackage,
} from "../../src/features/packages/linked-packages";
import { readAccountNpmHistory, readPackageDownloads } from "../../src/features/packages/download-history";
import { npmBuckets, npmGrowth } from "../../src/lib/metrics/npm";
import { collectNpmDownloads } from "../../src/lib/server/sync/npm";
import { getRecentActivity } from "../../src/features/repositories/recent-activity";
import { getPublicCatalog } from "../../src/features/accounts/catalog";
import * as dbClient from "../../src/lib/server/db/client";
import { createDatabase } from "../../src/lib/server/db/client";
import { browserSessions, githubAccounts, npmPackages, recentActivityCache, repoDailySnapshots, repoPackageLinks, repositories, sourceStates, workspaces } from "../../src/lib/server/db/schema";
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
    stars: 0n,
    forks: 0n,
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

it("collects daily repository counts and keeps the newest observation per UTC day", async () => {
  const accountId = 901n;
  const repositoryId = 902n;
  const login = "snapshot-fixture";
  const name = "tintora";
  const range = { from: "2026-03-02", to: "2026-03-02" };
  const getDatabase = vi.spyOn(dbClient, "getDatabase").mockReturnValue(database.db);
  let stars = 10;
  try {
    await database.db.insert(githubAccounts).values({ id: accountId, login, kind: "user" });
    await database.db.insert(repositories).values({
      id: repositoryId, accountId, name, htmlUrl: `https://github.com/${login}/${name}`,
      isFork: false, isArchived: false, publicAvailable: true,
      latestStars: 0n, latestForks: 0n, observedAt: new Date("2026-03-01T04:30:00Z"),
    });

    upstream.use(http.get(`https://api.github.com/repos/${login}/${name}`, () => HttpResponse.json({
      id: Number(repositoryId), name, owner: { login }, description: null, has_issues: true,
      private: false, stargazers_count: stars, forks_count: 4,
    })));

    await expect(collectRepositoryCounts(repositoryId, new Date("2026-03-01T23:59:00Z"))).resolves.toBe("recorded");
    stars = 12;
    await collectRepositoryCounts(repositoryId, new Date("2026-03-02T00:01:00Z"));
    stars = 13;
    await collectRepositoryCounts(repositoryId, new Date("2026-03-02T12:00:00Z"));
    stars = 99;
    await collectRepositoryCounts(repositoryId, new Date("2026-03-02T09:00:00Z"));

    const history = (await readCounterSnapshots([repositoryId], range)).get(repositoryId) ?? [];
    expect(history).toHaveLength(2);
    expect(dailyCounterChanges(history, range)).toEqual([
      { day: "2026-03-02", delta: { stars: 3n, forks: 0n } },
    ]);
    expect((await readAccountGrowth(accountId, range)).get(repositoryId)).toEqual({ stars: 3n, forks: 0n });
    expect((await readAccountGrowth(accountId, { ...range, to: "2026-03-03" })).has(repositoryId)).toBe(false);

    upstream.use(http.get(`https://api.github.com/repos/${login}/${name}`, () =>
      HttpResponse.json({ message: "Not Found" }, { status: 404 })));
    await expect(collectRepositoryCounts(repositoryId, new Date("2026-03-03T08:00:00Z"))).resolves.toBe("skipped");
    expect(await database.db.select().from(repoDailySnapshots)
      .where(eq(repoDailySnapshots.repositoryId, repositoryId))).toHaveLength(2);
  } finally {
    getDatabase.mockRestore();
    await database.db.delete(repositories).where(eq(repositories.id, repositoryId));
    await database.db.delete(githubAccounts).where(eq(githubAccounts.id, accountId));
  }
});

it("reconciles paginated release totals and leaves the previous scan intact after a partial refresh", async () => {
  const accountId = 1001n;
  const repo = {
    id: 1002n, owner: "release-scan-fixture", name: "tintora",
    description: null, issuesEnabled: true, stars: 0n, forks: 0n,
    url: "https://github.com/release-scan-fixture/tintora",
  };
  const root = "https://api.github.com/repos/release-scan-fixture/tintora/releases";
  const observedAt = new Date("2026-03-01T04:30:00Z");
  const release = (id: number, tag: string, extra = {}) => ({
    id, tag_name: tag, published_at: "2026-02-20T08:00:00Z", draft: false,
    prerelease: false, assets: [{ id }], ...extra,
    zipball_url: "https://example.test/generated.zip",
    tarball_url: "https://example.test/generated.tar.gz",
  });
  const file = (id: number, name: string, download_count: number, state = "uploaded") =>
    ({ id, name, download_count, state });
  let failSecondPage = false;
  const getDatabase = vi.spyOn(dbClient, "getDatabase").mockReturnValue(database.db);

  try {
    await database.db.insert(githubAccounts).values({ id: accountId, login: repo.owner, kind: "user" });
    await database.db.insert(repositories).values({
      id: repo.id, accountId, name: repo.name, htmlUrl: repo.url,
      isFork: false, isArchived: false, publicAvailable: true,
      latestStars: 0n, latestForks: 0n, observedAt,
    });
    upstream.use(
      http.get(root, ({ request }) => {
        if (new URL(request.url).searchParams.get("page") === "2") {
          return HttpResponse.json([
            release(1103, "v1.0", { assets: [] }),
            release(1102, "v1.1-beta", { prerelease: true }),
          ]);
        }
        return HttpResponse.json([release(1104, "v1.2"), release(1105, "draft", { draft: true })], {
          headers: { Link: `<${root}?page=2>; rel="next"` },
        });
      }),
      http.get(`${root}/1104/assets`, ({ request }) => {
        if (new URL(request.url).searchParams.get("page") === "2") {
          return failSecondPage
            ? HttpResponse.json({ message: "Unavailable" }, { status: 503 })
            : HttpResponse.json([file(1202, "app-linux.tar.gz", 5)]);
        }
        return HttpResponse.json([file(1201, "app-mac.zip", failSecondPage ? 999 : 7)], {
          headers: { Link: `<${root}/1104/assets?page=2>; rel="next"` },
        });
      }),
      http.get(`${root}/1102/assets`, () => HttpResponse.json([
        file(1203, "beta.zip", 3), file(1204, "unuploaded.zip", 0, "open"),
      ])),
    );

    await expect(collectReleaseScan(repo, observedAt)).resolves.toBe("recorded");
    const result = await readLatestReleaseInventory(repo.id);
    expect(result).toMatchObject({
      downloads: 15n, observedAt, versions: [
        { tag: "v1.2", downloads: 12n, files: [
          { filename: "app-linux.tar.gz", downloads: 5n },
          { filename: "app-mac.zip", downloads: 7n },
        ] },
        { tag: "v1.0", downloads: 0n, files: [] },
        { tag: "v1.1-beta", isPrerelease: true, downloads: 3n, files: [
          { filename: "beta.zip", downloads: 3n },
        ] },
      ],
    });
    expect((await readAccountReleaseTotals(accountId)).get(repo.id)).toEqual({ downloads: 15n, observedAt });

    failSecondPage = true;
    await expect(collectReleaseScan(repo, new Date("2026-03-02T05:30:00Z"))).rejects.toMatchObject({ status: 503 });
    await expect(readLatestReleaseInventory(repo.id)).resolves.toEqual(result);
    expect((await readAccountReleaseTotals(accountId)).get(repo.id)).toEqual({ downloads: 15n, observedAt });

    upstream.use(http.get(root, () => HttpResponse.json([])));
    const emptyAt = new Date("2026-03-02T06:30:00Z");
    await expect(collectReleaseScan(repo, emptyAt)).resolves.toBe("recorded");
    await expect(readLatestReleaseInventory(repo.id)).resolves.toEqual({
      downloads: 0n, observedAt: emptyAt, versions: [],
    });
    expect((await readAccountReleaseTotals(accountId)).get(repo.id)).toEqual({ downloads: 0n, observedAt: emptyAt });
    await collectReleaseScan(repo, new Date("2026-03-03T06:30:00Z"));
    expect((await readAccountReleaseGrowth(accountId, { from: "2026-03-03", to: "2026-03-03" }, true)).get(repo.id))
      .toEqual({ current: { kind: "known", downloads: 0n }, previous: { kind: "incomplete" } });
  } finally {
    getDatabase.mockRestore();
    await database.db.delete(sourceStates).where(eq(sourceStates.subjectKey, repo.id.toString()));
    await database.db.delete(repositories).where(eq(repositories.id, repo.id));
    await database.db.delete(githubAccounts).where(eq(githubAccounts.id, accountId));
  }
});

it("links and unlinks scoped and unscoped npm packages only in the current workspace", async () => {
  const accountId = 1301n;
  const repo = {
    id: 1302n, owner: "npm-link-fixture", name: "tintora",
    description: null, issuesEnabled: true, stars: 0n, forks: 0n,
    url: "https://github.com/npm-link-fixture/tintora",
  };
  const names = ["tintora-link-fixture", "@sample/tintora-link-fixture"];
  const workspaceIds = new Set<string>();
  const getDatabase = vi.spyOn(dbClient, "getDatabase").mockReturnValue(database.db);
  try {
    await database.db.insert(githubAccounts).values({ id: accountId, login: repo.owner, kind: "user" });
    await database.db.insert(repositories).values({
      id: repo.id, accountId, name: repo.name, htmlUrl: repo.url,
      isFork: false, isArchived: false, publicAvailable: true,
      latestStars: 0n, latestForks: 0n, observedAt: new Date(),
    });
    upstream.use(
      http.get("https://api.npmjs.org/downloads/point/last-week/:name", ({ params }) =>
        HttpResponse.json({ package: params.name, downloads: 0 })),
      http.get("https://registry.npmjs.org/:name", ({ params }) =>
        HttpResponse.json({ name: params.name, versions: { "1.0.0": {} } })),
    );

    const first = await linkNpmPackage(repo, names[0]);
    if ("error" in first) throw new Error(first.error);
    workspaceIds.add(first.session.workspaceId);
    const token = first.session.token;
    await expect(linkNpmPackage(repo, names[1], token)).resolves.toMatchObject({
      session: { workspaceId: first.session.workspaceId },
    });
    await expect(linkNpmPackage(repo, names[1], token)).resolves.toEqual({ error: "This package is already linked." });
    const linked = await listRepositoryPackages(repo.id, token);
    expect(linked.map(({ name }) => name).sort()).toEqual([...names].sort());
    await expect(listRepositoryPackages(repo.id)).resolves.toEqual([]);
    const scoped = linked.find(({ name }) => name.startsWith("@"))!;

    // A real, different workspace cannot remove a link it does not own.
    const other = await saveAccountForBrowser(accountId, undefined, new Date());
    if ("error" in other) throw new Error(other.error);
    workspaceIds.add(other.session.workspaceId);
    await expect(listRepositoryPackages(repo.id, other.session.token)).resolves.toEqual([]);
    await unlinkNpmPackage(repo.id, scoped.id, other.session.token);
    expect(await listRepositoryPackages(repo.id, token)).toHaveLength(2);
    expect((await listLinkedNpmPackages()).map(({ name }) => name)).toEqual(expect.arrayContaining(names));
    const [queued] = await database.db.select({ status: sourceStates.status }).from(sourceStates)
      .where(and(eq(sourceStates.source, "npm"), eq(sourceStates.subjectKey, scoped.id)));
    expect(queued?.status).toBe("queued");

    await unlinkNpmPackage(repo.id, scoped.id, token);
    expect((await listRepositoryPackages(repo.id, token)).map(({ name }) => name)).toEqual([names[0]]);
    expect((await listLinkedNpmPackages()).map(({ name }) => name)).not.toContain(names[1]);
    expect(await database.db.select().from(npmPackages).where(eq(npmPackages.id, scoped.id))).toHaveLength(1);
  } finally {
    getDatabase.mockRestore();
    for (const id of workspaceIds) await database.db.delete(workspaces).where(eq(workspaces.id, id));
    for (const name of names) {
      const [pkg] = await database.db.select({ id: npmPackages.id }).from(npmPackages)
        .where(eq(npmPackages.name, name));
      if (pkg) {
        await database.db.delete(sourceStates).where(and(eq(sourceStates.source, "npm"), eq(sourceStates.subjectKey, pkg.id)));
        await database.db.delete(npmPackages).where(eq(npmPackages.id, pkg.id));
      }
    }
    await database.db.delete(repositories).where(eq(repositories.id, repo.id));
    await database.db.delete(githubAccounts).where(eq(githubAccounts.id, accountId));
  }
});

it("collects, corrects and rolls up explicit daily npm observations for two linked packages", async () => {
  const accountId = 1401n;
  const repoId = 1402n;
  let workspaceId: string | undefined;
  let correction = false;
  let failure = false;
  const packages: { id: string; name: string }[] = [];
  const getDatabase = vi.spyOn(dbClient, "getDatabase").mockReturnValue(database.db);
  const range = { from: "2026-03-02", to: "2026-03-08" };

  try {
    await database.db.insert(githubAccounts).values({ id: accountId, login: "npm-history-fixture", kind: "user" });
    await database.db.insert(repositories).values({
      id: repoId, accountId, name: "tintora", htmlUrl: "https://github.com/npm-history-fixture/tintora",
      isFork: false, isArchived: false, publicAvailable: true,
      latestStars: 0n, latestForks: 0n, observedAt: new Date(),
    });
    const owner = await saveAccountForBrowser(accountId, undefined, new Date());
    if ("error" in owner) throw new Error(owner.error);
    workspaceId = owner.session.workspaceId;
    packages.push(...await database.db.insert(npmPackages).values([
      { name: "npm-history-first" }, { name: "@sample/npm-history-second" },
    ]).returning());
    await database.db.insert(repoPackageLinks).values(packages.map(({ id }) =>
      ({ workspaceId: owner.session.workspaceId, repositoryId: repoId, packageId: id })));

    upstream.use(http.get("https://api.npmjs.org/downloads/range/:span/:name", ({ params }) => {
      if (failure) return HttpResponse.json({ error: "Unavailable" }, { status: 503 });
      if (correction) {
        expect(params.span).toBe("2026-03-04:2026-03-10");
        return HttpResponse.json({ package: params.name, downloads: [{ day: "2026-03-05", downloads: 14 }] });
      }

      expect(params.span).toBe("2025-12-10:2026-03-09");
      const scoped = String(params.name).startsWith("@");
      const current = scoped ? [2, 3, 4, 5, 6, 7, 8] : [1, 2, 0, 4, 5, 6, 7];
      return HttpResponse.json({ package: params.name, downloads: [
        ...["2026-02-23", "2026-02-24", "2026-02-25", "2026-02-26", "2026-02-27", "2026-02-28", "2026-03-01"]
          .map((day) => ({ day, downloads: scoped ? 2 : 1 })),
        ...current.map((downloads, index) => ({ day: `2026-03-0${index + 2}`, downloads })),
      ] });
    }));

    for (const pkg of packages) {
      await expect(collectNpmDownloads(pkg, new Date("2026-03-10T12:00:00Z"))).resolves.toBe("recorded");
    }
    const byPackage = await readPackageDownloads(packages.map(({ id }) => id), range);
    const first = byPackage.get(packages[0].id) ?? [];
    expect(npmBuckets(first, range, "daily", false)[2].current.downloads).toBe(0n);
    expect(npmBuckets(first, range, "weekly", false)[0].current).toMatchObject({
      downloads: 25n, observedDays: 7, expectedDays: 7,
    });
    const rollup = (await readAccountNpmHistory(accountId, range, true, owner.session.token)).get(repoId);
    expect(rollup).toEqual({
      current: { downloads: 60n, observedDays: 14, expectedDays: 14 },
      previous: { downloads: 21n, observedDays: 14, expectedDays: 14 },
    });
    if (!rollup) throw new Error("Missing rollup");
    expect(npmGrowth(rollup.current, rollup.previous)).toBe(39n);
    expect(await readAccountNpmHistory(accountId, range, false)).toEqual(new Map());

    correction = true;
    await expect(collectNpmDownloads(packages[0], new Date("2026-03-11T12:00:00Z"))).resolves.toBe("recorded");
    const partial = { ...range, to: "2026-03-09" };
    expect((await readAccountNpmHistory(accountId, partial, false, owner.session.token)).get(repoId)?.current)
      .toEqual({ downloads: 70n, observedDays: 14, expectedDays: 16 });

    failure = true;
    await expect(collectNpmDownloads(packages[0], new Date("2026-03-12T12:00:00Z"))).resolves.toBe("failed");
    const linked = await listRepositoryPackages(repoId, owner.session.token);
    expect(linked.find(({ id }) => id === packages[0].id)).toMatchObject({
      status: "failed", lastSuccess: new Date("2026-03-11T12:00:00Z"),
    });
    expect((await readAccountNpmHistory(accountId, range, false, owner.session.token)).get(repoId)?.current.downloads).toBe(70n);
  } finally {
    getDatabase.mockRestore();
    if (workspaceId) await database.db.delete(workspaces).where(eq(workspaces.id, workspaceId));
    for (const { id } of packages) {
      await database.db.delete(sourceStates).where(and(eq(sourceStates.source, "npm"), eq(sourceStates.subjectKey, id)));
      await database.pool.query("delete from npm_daily_downloads where package_id = $1", [id]);
      await database.db.delete(npmPackages).where(eq(npmPackages.id, id));
    }
    await database.db.delete(repositories).where(eq(repositories.id, repoId));
    await database.db.delete(githubAccounts).where(eq(githubAccounts.id, accountId));
  }
});
