import "server-only";

import { and, eq, sql } from "drizzle-orm";
import { getDatabase } from "../../lib/server/db/client";
import { recentActivityCache } from "../../lib/server/db/schema";
import { fetchRecentActivity } from "../../lib/server/github/activity";
import { githubStatus } from "../../lib/server/github/client";
import type { PublicRepository } from "../../lib/server/github/repository";
import type { ActivityItem, ActivityKind } from "./activity-types";

const refreshMs = 15 * 60_000;

type RecentActivity =
  | { kind: "ready"; items: ActivityItem[]; observedAt: Date; stale: boolean }
  | { kind: "unavailable" };

async function readActivity(repositoryId: bigint, kind: ActivityKind) {
  const [result] = await getDatabase().select().from(recentActivityCache).where(and(
    eq(recentActivityCache.repositoryId, repositoryId),
    eq(recentActivityCache.kind, kind),
  ));
  return result;
}

async function writeActivity(value: typeof recentActivityCache.$inferInsert) {
  await getDatabase().insert(recentActivityCache).values(value).onConflictDoUpdate({
    target: [recentActivityCache.repositoryId, recentActivityCache.kind],
    set: { items: value.items, observedAt: value.observedAt },
    setWhere: sql`${recentActivityCache.observedAt} < excluded.observed_at`,
  });
}

export async function getRecentActivity(repository: PublicRepository, kind: ActivityKind): Promise<RecentActivity> {
  const observedAt = new Date();
  // A verified, disabled Issues tab should not show previously cached issues.
  if (kind === "issue" && !repository.issuesEnabled) {
    return { kind: "ready", items: [], observedAt, stale: false };
  }

  const cached = await readActivity(repository.id, kind).catch(() => undefined);
  if (cached && observedAt.getTime() - cached.observedAt.getTime() < refreshMs) {
    return { kind: "ready", items: cached.items, observedAt: cached.observedAt, stale: false };
  }

  try {
    const items = await fetchRecentActivity(repository, kind);
    // Cold direct links and DB outages can still show live activity.
    await writeActivity({ repositoryId: repository.id, kind, items, observedAt }).catch(() => {});
    return { kind: "ready", items, observedAt, stale: false };
  } catch (error) {
    const status = githubStatus(error);
    if (status === 401 || status === 404 || status === 410 || status === 451) {
      return { kind: "unavailable" };
    }
    return cached
      ? { kind: "ready", items: cached.items, observedAt: cached.observedAt, stale: true }
      : { kind: "unavailable" };
  }
}
