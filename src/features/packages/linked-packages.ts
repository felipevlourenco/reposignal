import "server-only";

import { and, count, eq, exists, gt, sql } from "drizzle-orm";
import { getPublicCatalog } from "../accounts/catalog";
import { getDatabase } from "../../lib/server/db/client";
import { browserSessions, npmPackages, repoPackageLinks, repositories, sourceStates } from "../../lib/server/db/schema";
import type { PublicRepository } from "../../lib/server/github/repository";
import { checkPublicPackage } from "../../lib/server/npm/public-package";
import { createOrRenewBrowserSession, findBrowserSession } from "../../lib/server/sessions/browser";
import { parsePackageName } from "./package-name";

const linksPerRepository = 20;

type LinkResult =
  | { error: string }
  | { session: Awaited<ReturnType<typeof createOrRenewBrowserSession>> };

export async function listRepositoryPackages(repositoryId: bigint, token?: string) {
  if (!token) return [];
  const db = getDatabase();
  const session = await findBrowserSession(db, token, new Date());
  if (!session) return [];

  return db.select({ id: npmPackages.id, name: npmPackages.name, lastSuccess: sourceStates.lastSuccessAt, status: sourceStates.status })
    .from(repoPackageLinks)
    .innerJoin(npmPackages, eq(npmPackages.id, repoPackageLinks.packageId))
    .leftJoin(sourceStates, and(eq(sourceStates.source, "npm"), eq(sourceStates.subjectKey, sql`${npmPackages.id}::text`)))
    .where(and(eq(repoPackageLinks.workspaceId, session.workspaceId), eq(repoPackageLinks.repositoryId, repositoryId)))
    .orderBy(npmPackages.name);
}

// Scheduled collection reads active links so the final unlink removes sync demand.
export async function listLinkedNpmPackages(now = new Date()) {
  const db = getDatabase();
  return db.selectDistinct({ id: npmPackages.id, name: npmPackages.name })
    .from(repoPackageLinks)
    .innerJoin(npmPackages, eq(npmPackages.id, repoPackageLinks.packageId))
    .innerJoin(repositories, eq(repositories.id, repoPackageLinks.repositoryId))
    .where(and(eq(repositories.publicAvailable, true), exists(
      db.select({ id: browserSessions.id }).from(browserSessions).where(and(
        eq(browserSessions.workspaceId, repoPackageLinks.workspaceId),
        gt(browserSessions.expiresAt, now),
      )),
    )));
}

export async function linkNpmPackage(repository: PublicRepository, input: string, token?: string): Promise<LinkResult> {
  const name = parsePackageName(input);
  if (!name) return { error: "Enter a package name such as react or @types/react." };

  let isPublic: boolean;
  try {
    isPublic = await checkPublicPackage(name);
  } catch {
    return { error: "npm couldn’t verify this package right now. Try again in a moment." };
  }
  if (!isPublic) return { error: "Package not found in the public npm registry." };

  const db = getDatabase();
  const publicRepository = and(eq(repositories.id, repository.id), eq(repositories.publicAvailable, true));
  const [known] = await db.select({ id: repositories.id }).from(repositories).where(publicRepository);
  if (!known) await getPublicCatalog(repository.owner);

  return db.transaction<LinkResult>(async (tx) => {
    // Serialize link additions to this repository so concurrent submissions respect the cap.
    const [target] = await tx.select({ id: repositories.id }).from(repositories).where(publicRepository).for("update");
    if (!target) return { error: "Look up the account again before linking a package." };
    const now = new Date();
    const existing = await findBrowserSession(tx, token, now);
    if (existing) {
      const owned = and(eq(repoPackageLinks.workspaceId, existing.workspaceId), eq(repoPackageLinks.repositoryId, repository.id));
      const [duplicate] = await tx.select({ id: npmPackages.id }).from(repoPackageLinks)
        .innerJoin(npmPackages, eq(npmPackages.id, repoPackageLinks.packageId))
        .where(and(owned, eq(npmPackages.name, name)));
      if (duplicate) return { error: "This package is already linked." };
      const [total] = await tx.select({ value: count() }).from(repoPackageLinks).where(owned);
      if (total.value >= linksPerRepository) return { error: "This repository can have up to 20 linked packages in this browser." };
    }

    await tx.insert(npmPackages).values({ name }).onConflictDoNothing();
    const [pkg] = await tx.select({ id: npmPackages.id }).from(npmPackages).where(eq(npmPackages.name, name));
    const session = await createOrRenewBrowserSession(tx, existing, token, now);
    await tx.insert(repoPackageLinks).values({
      workspaceId: session.workspaceId, repositoryId: repository.id, packageId: pkg.id,
    }).onConflictDoNothing();
    await tx.insert(sourceStates).values({
      source: "npm", subjectKey: pkg.id, status: "queued", nextDueAt: now,
    }).onConflictDoNothing();
    return { session };
  });
}

export async function unlinkNpmPackage(repositoryId: bigint, packageId: string, token?: string) {
  if (!token) return;
  const db = getDatabase();
  const session = await findBrowserSession(db, token, new Date());
  if (!session) return;

  await db.delete(repoPackageLinks).where(and(
    eq(repoPackageLinks.workspaceId, session.workspaceId),
    eq(repoPackageLinks.repositoryId, repositoryId),
    eq(repoPackageLinks.packageId, packageId),
  ));
}
