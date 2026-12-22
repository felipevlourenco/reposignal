import "server-only";

import { and, eq, sql } from "drizzle-orm";
import { latestCompletedDay, trailingRange } from "../../metrics/dates";
import { getDatabase } from "../db/client";
import { npmDailyDownloads, sourceStates } from "../db/schema";
import { fetchNpmDownloads } from "../npm/downloads";

export async function collectNpmDownloads(pkg: { id: string; name: string }, now = new Date()) {
  const db = getDatabase();
  const source = and(eq(sourceStates.source, "npm"), eq(sourceStates.subjectKey, pkg.id));
  const [state] = await db.select({ lastSuccess: sourceStates.lastSuccessAt }).from(sourceStates).where(source);
  const to = latestCompletedDay(now);
  const backfill = trailingRange(90, to).from;
  const correction = trailingRange(7, to).from;
  const lastDay = state?.lastSuccess?.toISOString().slice(0, 10);
  const from = !lastDay || lastDay < backfill ? backfill : lastDay < correction ? lastDay : correction;
  const observations = await fetchNpmDownloads(pkg.name, { from, to }).catch(() => null);

  return db.transaction(async (tx) => {
    // All link and collection paths share the package's source row.
    await tx.insert(sourceStates).values({ source: "npm", subjectKey: pkg.id, status: "queued" }).onConflictDoNothing();
    const [current] = await tx.select({ lastAttempt: sourceStates.lastAttemptAt }).from(sourceStates).where(source).for("update");
    if (current.lastAttempt && current.lastAttempt >= now) return "unchanged";

    if (observations === null) {
      await tx.update(sourceStates).set({
        status: "failed", lastAttemptAt: now, errorCode: "npm_downloads_unavailable",
      }).where(source);
      return "failed";
    }

    if (observations.length > 0) {
      await tx.insert(npmDailyDownloads).values(observations.map((observation) => ({
        ...observation, packageId: pkg.id, observedAt: now,
      }))).onConflictDoUpdate({
        target: [npmDailyDownloads.packageId, npmDailyDownloads.day],
        set: { downloads: sql`excluded.downloads`, observedAt: now },
        setWhere: sql`${npmDailyDownloads.observedAt} < excluded.observed_at`,
      });
    }
    await tx.update(sourceStates).set({
      status: "ok", lastAttemptAt: now, lastSuccessAt: now, errorCode: null,
    }).where(source);
    return "recorded";
  });
}
