import "server-only";

import { and, eq, gte, lte } from "drizzle-orm";
import { previousRange, shiftUtcDay, type DateRange } from "../../lib/metrics/dates";
import { releaseGrowth, type ReleaseGrowth, type ReleaseScanDay } from "../../lib/metrics/releases";
import { getDatabase } from "../../lib/server/db/client";
import { releaseAssetSnapshots, releaseScans, repositories } from "../../lib/server/db/schema";

export async function readReleaseScans(scope: { accountId: bigint } | { repositoryId: bigint }, range: DateRange) {
  const rows = await getDatabase().select({
    id: releaseScans.repositoryId,
    day: releaseScans.day,
    assetId: releaseAssetSnapshots.assetId,
    downloads: releaseAssetSnapshots.downloads,
  }).from(releaseScans)
    .innerJoin(repositories, eq(repositories.id, releaseScans.repositoryId))
    .leftJoin(releaseAssetSnapshots, and(
      eq(releaseAssetSnapshots.repositoryId, releaseScans.repositoryId),
      eq(releaseAssetSnapshots.day, releaseScans.day),
    )).where(and(
      "accountId" in scope
        ? eq(repositories.accountId, scope.accountId)
        : eq(releaseScans.repositoryId, scope.repositoryId),
      eq(repositories.publicAvailable, true),
      gte(releaseScans.day, shiftUtcDay(range.from, -1)),
      lte(releaseScans.day, range.to),
    ));

  const grouped = new Map<bigint, Map<string, Map<bigint, bigint>>>();
  for (const { id, day, assetId, downloads } of rows) {
    let days = grouped.get(id);
    if (!days) grouped.set(id, days = new Map());
    let assets = days.get(day);
    if (!assets) days.set(day, assets = new Map());
    // The left join preserves successful scans with no uploaded files.
    if (assetId !== null && downloads !== null) assets.set(assetId, downloads);
  }

  const scans = new Map<bigint, ReleaseScanDay[]>();
  for (const [id, days] of grouped) {
    scans.set(id, Array.from(days, ([day, assets]) => ({ day, assets })));
  }
  return scans;
}

export type ReleaseGrowthPeriods = { current: ReleaseGrowth; previous?: ReleaseGrowth };

export async function readAccountReleaseGrowth(accountId: bigint, range: DateRange, compare: boolean) {
  const previous = compare ? previousRange(range) : undefined;
  const scans = await readReleaseScans({ accountId }, { from: previous?.from ?? range.from, to: range.to });

  return new Map<bigint, ReleaseGrowthPeriods>(Array.from(scans, ([id, history]) => [id, {
    current: releaseGrowth(history, range),
    previous: previous && releaseGrowth(history, previous),
  }]));
}
