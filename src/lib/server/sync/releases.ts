import "server-only";

import { and, desc, eq, sql } from "drizzle-orm";
import { getDatabase } from "../db/client";
import {
  releaseAssets,
  releaseAssetSnapshots,
  releases,
  releaseScans,
  releaseScanVersions,
  repositories,
  sourceStates,
} from "../db/schema";
import { fetchReleaseInventory } from "../github/releases";
import type { PublicRepository } from "../github/repository";

function* batches<T>(rows: T[]) {
  for (let offset = 0; offset < rows.length; offset += 500) yield rows.slice(offset, offset + 500);
}

export async function collectReleaseScan(repository: PublicRepository, observedAt = new Date()) {
  const repositoryId = repository.id;
  const day = observedAt.toISOString().slice(0, 10);
  // Finish all upstream pagination before making any changes to the database.
  const inventory = await fetchReleaseInventory(repository);

  return getDatabase().transaction(async (tx) => {
    const [target] = await tx.select({ id: repositories.id }).from(repositories)
      .where(and(eq(repositories.id, repositoryId), eq(repositories.publicAvailable, true)))
      .for("update");
    if (!target) return "skipped";

    const [latest] = await tx.select({ observedAt: releaseScans.observedAt })
      .from(releaseScans).where(eq(releaseScans.repositoryId, repositoryId))
      .orderBy(desc(releaseScans.day)).limit(1);
    if (latest && latest.observedAt >= observedAt) return "unchanged";

    // Replace the same day's complete scan atomically. Older scan days are retained.
    await tx.delete(releaseScans)
      .where(and(eq(releaseScans.repositoryId, repositoryId), eq(releaseScans.day, day)));
    await tx.insert(releaseScans).values({ repositoryId, day, observedAt });

    for (const batch of batches(inventory)) {
      const written = await tx.insert(releases).values(batch.map(({ id, tag, publishedAt, htmlUrl, isPrerelease }) => ({
        id, repositoryId, tag, publishedAt, htmlUrl, isPrerelease,
      }))).onConflictDoUpdate({
        target: releases.id,
        set: {
          tag: sql`excluded.tag`,
          publishedAt: sql`excluded.published_at`,
          htmlUrl: sql`excluded.html_url`,
          isPrerelease: sql`excluded.is_prerelease`,
        },
        setWhere: eq(releases.repositoryId, repositoryId),
      }).returning({ id: releases.id });
      if (written.length !== batch.length) throw new Error("Release inventory belongs to a different repository.");

      // Version membership also records published releases with no uploaded files.
      await tx.insert(releaseScanVersions).values(batch.map(({ id }) => ({ repositoryId, day, releaseId: id })));
    }

    const files = inventory.flatMap(({ id: releaseId, files }) => files.map((file) => ({ ...file, releaseId })));
    for (const batch of batches(files)) {
      const written = await tx.insert(releaseAssets).values(batch.map(({ id, filename, releaseId }) => ({
        id, filename, releaseId,
      }))).onConflictDoUpdate({
        target: releaseAssets.id,
        set: { filename: sql`excluded.filename` },
        setWhere: sql`${releaseAssets.releaseId} = excluded.release_id`,
      }).returning({ id: releaseAssets.id });
      if (written.length !== batch.length) throw new Error("File inventory belongs to a different release.");

      await tx.insert(releaseAssetSnapshots).values(batch.map(({ id, downloads }) => ({
        repositoryId, day, assetId: id, downloads,
      })));
    }

    const source = { status: "ok", lastAttemptAt: observedAt, lastSuccessAt: observedAt, errorCode: null } as const;
    await tx.insert(sourceStates).values({ source: "releases", subjectKey: repositoryId.toString(), ...source })
      .onConflictDoUpdate({ target: [sourceStates.source, sourceStates.subjectKey], set: source });
    return "recorded";
  });
}
