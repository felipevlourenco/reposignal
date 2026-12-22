import "server-only";

import { and, eq, sql } from "drizzle-orm";
import { getDatabase } from "../db/client";
import { githubAccounts, repoDailySnapshots, repositories } from "../db/schema";
import { getPublicRepository } from "../github/repository";

export async function collectRepositoryCounts(repositoryId: bigint, observedAt = new Date()) {
  const db = getDatabase();
  const [target] = await db.select({ login: githubAccounts.login, name: repositories.name })
    .from(repositories)
    .innerJoin(githubAccounts, eq(githubAccounts.id, repositories.accountId))
    .where(and(eq(repositories.id, repositoryId), eq(repositories.publicAvailable, true)));
  if (!target) return "skipped";

  const result = await getPublicRepository(target.login, target.name);
  if (result.kind === "unavailable") throw new Error("GitHub repository counts are unavailable.");
  if (result.kind !== "ready" || result.repository.id !== repositoryId) return "skipped";

  const { stars, forks } = result.repository;
  await db.insert(repoDailySnapshots).values({
    repositoryId,
    day: observedAt.toISOString().slice(0, 10),
    observedAt,
    stars,
    forks,
  }).onConflictDoUpdate({
    target: [repoDailySnapshots.repositoryId, repoDailySnapshots.day],
    set: { observedAt, stars, forks },
    setWhere: sql`${repoDailySnapshots.observedAt} < excluded.observed_at`,
  });
  return "recorded";
}
