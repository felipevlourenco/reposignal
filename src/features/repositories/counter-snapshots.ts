import "server-only";

import { and, eq, gte, inArray, lte } from "drizzle-orm";
import { shiftUtcDay, type DateRange } from "../../lib/metrics/dates";
import { counterGrowth, type CounterSnapshot, type RepositoryCounts } from "../../lib/metrics/repository-counts";
import { getDatabase } from "../../lib/server/db/client";
import { repoDailySnapshots, repositories } from "../../lib/server/db/schema";

export async function readCounterSnapshots(ids: bigint[], range: DateRange) {
  const grouped = new Map<bigint, CounterSnapshot[]>();
  if (ids.length === 0) return grouped;

  const rows = await getDatabase().select({
    id: repoDailySnapshots.repositoryId,
    day: repoDailySnapshots.day,
    stars: repoDailySnapshots.stars,
    forks: repoDailySnapshots.forks,
  }).from(repoDailySnapshots).where(and(
    inArray(repoDailySnapshots.repositoryId, ids),
    gte(repoDailySnapshots.day, shiftUtcDay(range.from, -1)),
    lte(repoDailySnapshots.day, range.to),
  ));

  for (const { id, ...snapshot } of rows) {
    const existing = grouped.get(id);
    if (existing) existing.push(snapshot);
    else grouped.set(id, [snapshot]);
  }
  return grouped;
}

export async function readAccountGrowth(accountId: bigint, range: DateRange) {
  const boundary = shiftUtcDay(range.from, -1);
  const rows = await getDatabase().select({
    id: repoDailySnapshots.repositoryId,
    day: repoDailySnapshots.day,
    stars: repoDailySnapshots.stars,
    forks: repoDailySnapshots.forks,
  }).from(repoDailySnapshots)
    .innerJoin(repositories, eq(repositories.id, repoDailySnapshots.repositoryId))
    .where(and(
      eq(repositories.accountId, accountId),
      eq(repositories.publicAvailable, true),
      inArray(repoDailySnapshots.day, [boundary, range.to]),
    ));

  const values = new Map<bigint, CounterSnapshot[]>();
  for (const { id, ...snapshot } of rows) {
    const existing = values.get(id);
    if (existing) existing.push(snapshot);
    else values.set(id, [snapshot]);
  }

  const growth = new Map<bigint, RepositoryCounts>();
  for (const [id, snapshots] of values) {
    const result = counterGrowth(snapshots, range);
    if (result) growth.set(id, result);
  }
  return growth;
}
