import "server-only";

import { and, desc, eq, sql } from "drizzle-orm";
import { getDatabase } from "../../lib/server/db/client";
import {
  releaseAssets,
  releaseAssetSnapshots,
  releases,
  releaseScans,
  releaseScanVersions,
  repositories,
} from "../../lib/server/db/schema";
import type { ReleaseVersion } from "../../lib/server/github/releases";
import type { PublicRepository } from "../../lib/server/github/repository";
import { collectReleaseScan } from "../../lib/server/sync/releases";
import { getPublicCatalog } from "../accounts/catalog";

export type ReleaseTotal = { downloads: bigint; observedAt: Date };
export type ReleaseInventory = ReleaseTotal & {
  versions: (ReleaseVersion & { downloads: bigint })[];
};

export async function readAccountReleaseTotals(accountId: bigint) {
  const db = getDatabase();
  const latest = db.selectDistinctOn([releaseScans.repositoryId], {
    repositoryId: releaseScans.repositoryId, day: releaseScans.day, observedAt: releaseScans.observedAt,
  }).from(releaseScans)
    .innerJoin(repositories, eq(repositories.id, releaseScans.repositoryId))
    .where(and(eq(repositories.accountId, accountId), eq(repositories.publicAvailable, true)))
    .orderBy(releaseScans.repositoryId, desc(releaseScans.day))
    .as("latest_release_scans");
  const totals = await db.select({
    id: latest.repositoryId,
    observedAt: latest.observedAt,
    downloads: sql<string>`coalesce(sum(${releaseAssetSnapshots.downloads}), 0)::text`,
  }).from(latest)
    .leftJoin(releaseAssetSnapshots, and(
      eq(releaseAssetSnapshots.repositoryId, latest.repositoryId),
      eq(releaseAssetSnapshots.day, latest.day),
    )).groupBy(latest.repositoryId, latest.observedAt);

  return new Map<bigint, ReleaseTotal>(
    totals.map(({ id, downloads, observedAt }) => [id, { downloads: BigInt(downloads), observedAt }]),
  );
}

export async function readLatestReleaseInventory(repositoryId: bigint): Promise<ReleaseInventory | null> {
  const db = getDatabase();
  const latest = db.select().from(releaseScans).where(eq(releaseScans.repositoryId, repositoryId))
    .orderBy(desc(releaseScans.day)).limit(1).as("latest_scan");

  const files = db.select({
    repositoryId: releaseAssetSnapshots.repositoryId,
    day: releaseAssetSnapshots.day,
    id: releaseAssets.id,
    releaseId: releaseAssets.releaseId,
    filename: releaseAssets.filename,
    downloads: releaseAssetSnapshots.downloads,
  }).from(releaseAssetSnapshots)
    .innerJoin(releaseAssets, eq(releaseAssets.id, releaseAssetSnapshots.assetId))
    .where(eq(releaseAssetSnapshots.repositoryId, repositoryId))
    .as("scanned_files");

  const rows = await db.select({
    observedAt: latest.observedAt,
    release: releases,
    file: { id: files.id, filename: files.filename, downloads: files.downloads },
  }).from(latest)
    .leftJoin(releaseScanVersions, and(
      eq(releaseScanVersions.repositoryId, latest.repositoryId),
      eq(releaseScanVersions.day, latest.day),
    ))
    .leftJoin(releases, eq(releases.id, releaseScanVersions.releaseId))
    .leftJoin(files, and(eq(files.releaseId, releases.id), eq(files.day, latest.day)))
    .orderBy(desc(releases.publishedAt), desc(releases.id), files.filename, files.id);

  if (rows.length === 0) return null;
  const versions = new Map<bigint, ReleaseInventory["versions"][number]>();
  let total = 0n;
  for (const { release, file } of rows) {
    if (!release) continue;
    let version = versions.get(release.id);
    if (!version) {
      version = { ...release, files: [], downloads: 0n };
      versions.set(release.id, version);
    }
    if (!file) continue;
    version.files.push(file);
    version.downloads += file.downloads;
    total += file.downloads;
  }
  return { downloads: total, observedAt: rows[0].observedAt, versions: [...versions.values()] };
}

export async function getLatestReleaseInventory(repository: PublicRepository) {
  const existing = await readLatestReleaseInventory(repository.id);
  if (existing) return existing;

  // Direct links may reach a repository before its public account catalog exists locally.
  const [known] = await getDatabase().select({ id: repositories.id }).from(repositories)
    .where(and(eq(repositories.id, repository.id), eq(repositories.publicAvailable, true)));
  if (!known) await getPublicCatalog(repository.owner);

  await collectReleaseScan(repository);
  return readLatestReleaseInventory(repository.id);
}
