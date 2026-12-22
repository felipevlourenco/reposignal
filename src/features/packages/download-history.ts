import "server-only";

import { and, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { inclusiveDays, previousRange, type DateRange } from "../../lib/metrics/dates";
import type { NpmCoverage, NpmObservation } from "../../lib/metrics/npm";
import { getDatabase } from "../../lib/server/db/client";
import { npmDailyDownloads, repoPackageLinks, repositories } from "../../lib/server/db/schema";
import { findBrowserSession } from "../../lib/server/sessions/browser";

export async function readPackageDownloads(ids: string[], range: DateRange) {
  const history = new Map<string, NpmObservation[]>();
  if (ids.length === 0) return history;

  const rows = await getDatabase().select({
    id: npmDailyDownloads.packageId,
    day: npmDailyDownloads.day,
    downloads: npmDailyDownloads.downloads,
  }).from(npmDailyDownloads).where(and(
    inArray(npmDailyDownloads.packageId, ids),
    gte(npmDailyDownloads.day, range.from),
    lte(npmDailyDownloads.day, range.to),
  ));
  for (const { id, day, downloads } of rows) {
    const points = history.get(id);
    if (points) points.push({ day, downloads });
    else history.set(id, [{ day, downloads }]);
  }
  return history;
}

export type AccountNpmHistory = { current: NpmCoverage; previous?: NpmCoverage };

export async function readAccountNpmHistory(accountId: bigint, range: DateRange, includePrevious: boolean, token?: string) {
  const history = new Map<bigint, AccountNpmHistory>();
  if (!token) return history;
  const db = getDatabase();
  const session = await findBrowserSession(db, token, new Date());
  if (!session) return history;

  const prior = includePrevious ? previousRange(range) : undefined;
  const day = npmDailyDownloads.day;
  const downloads = npmDailyDownloads.downloads;
  const currentDays = and(gte(day, range.from), lte(day, range.to));
  const previousDays = prior ? and(gte(day, prior.from), lte(day, prior.to)) : sql`false`;
  const rows = await db.select({
    repo: repoPackageLinks.repositoryId,
    packages: sql<number>`count(distinct ${repoPackageLinks.packageId})`.mapWith(Number),
    currentDays: sql<number>`count(*) filter (where ${currentDays})`.mapWith(Number),
    currentSum: sql<string | null>`(sum(${downloads}) filter (where ${currentDays}))::text`,
    previousDays: sql<number>`count(*) filter (where ${previousDays})`.mapWith(Number),
    previousSum: sql<string | null>`(sum(${downloads}) filter (where ${previousDays}))::text`,
  }).from(repoPackageLinks)
    .innerJoin(repositories, eq(repositories.id, repoPackageLinks.repositoryId))
    .leftJoin(npmDailyDownloads, and(
      eq(npmDailyDownloads.packageId, repoPackageLinks.packageId),
      gte(day, prior?.from ?? range.from),
      lte(day, range.to),
    ))
    .where(and(
      eq(repoPackageLinks.workspaceId, session.workspaceId),
      eq(repositories.accountId, accountId),
      eq(repositories.publicAvailable, true),
    )).groupBy(repoPackageLinks.repositoryId);

  for (const row of rows) {
    const expectedDays = inclusiveDays(range) * row.packages;
    history.set(row.repo, {
      current: {
        observedDays: row.currentDays,
        expectedDays,
        downloads: row.currentSum === null ? null : BigInt(row.currentSum),
      },
      previous: prior && {
        observedDays: row.previousDays,
        expectedDays,
        downloads: row.previousSum === null ? null : BigInt(row.previousSum),
      },
    });
  }
  return history;
}
