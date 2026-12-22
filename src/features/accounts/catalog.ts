import "server-only";

import { and, eq, sql } from "drizzle-orm";
import { getDatabase } from "../../lib/server/db/client";
import { githubAccounts, repositories, sourceStates } from "../../lib/server/db/schema";
import { githubStatus } from "../../lib/server/github/client";
import { fetchPublicCatalog, type PublicCatalog } from "../../lib/server/github/public";

const cacheTtlMs = 5 * 60_000;
const staleLimitMs = 24 * 60 * 60_000;

type CatalogResult =
  | { kind: "ready"; catalog: PublicCatalog; stale: boolean }
  | { kind: "missing" }
  | { kind: "unavailable"; rateLimited: boolean };

async function readCatalog(login: string): Promise<PublicCatalog | null> {
  const rows = await getDatabase()
    .select({ account: githubAccounts, repo: repositories, observedAt: sourceStates.lastSuccessAt })
    .from(githubAccounts)
    .innerJoin(sourceStates, and(
      eq(sourceStates.source, "catalog"),
      eq(sourceStates.subjectKey, sql`${githubAccounts.id}::text`),
    ))
    .leftJoin(repositories, and(
      eq(repositories.accountId, githubAccounts.id),
      eq(repositories.publicAvailable, true),
    ))
    .where(sql`lower(${githubAccounts.login}) = ${login.toLowerCase()}`);

  const first = rows[0];
  if (!first?.observedAt) return null;
  return {
    account: first.account,
    repositories: rows.flatMap(({ repo }) => repo ? [repo] : []),
    observedAt: first.observedAt,
  };
}

async function writeCatalog({ account, repositories: rows, observedAt }: PublicCatalog) {
  await getDatabase().transaction(async (tx) => {
    // The account row lock serializes complete catalog refreshes for this ID.
    await tx.insert(githubAccounts).values(account).onConflictDoNothing({
      target: githubAccounts.id,
    });
    await tx.select({ id: githubAccounts.id })
      .from(githubAccounts)
      .where(eq(githubAccounts.id, account.id))
      .for("update");

    const subjectKey = account.id.toString();
    const [existing] = await tx.select({ observedAt: sourceStates.lastSuccessAt })
      .from(sourceStates)
      .where(and(eq(sourceStates.source, "catalog"), eq(sourceStates.subjectKey, subjectKey)));
    if (existing?.observedAt && existing.observedAt >= observedAt) return;

    await tx.update(githubAccounts).set(account).where(eq(githubAccounts.id, account.id));
    await tx.update(repositories).set({ publicAvailable: false })
      .where(and(
        eq(repositories.accountId, account.id),
        eq(repositories.publicAvailable, true),
        sql`${repositories.observedAt} <= ${observedAt.toISOString()}::timestamptz`,
      ));

    const sorted = rows.toSorted((a, b) => a.id < b.id ? -1 : 1);
    for (let offset = 0; offset < sorted.length; offset += 500) {
      await tx.insert(repositories).values(sorted.slice(offset, offset + 500)).onConflictDoUpdate({
        target: repositories.id,
        set: {
          accountId: sql`excluded.account_id`,
          name: sql`excluded.name`,
          htmlUrl: sql`excluded.html_url`,
          description: sql`excluded.description`,
          language: sql`excluded.language`,
          isFork: sql`excluded.is_fork`,
          isArchived: sql`excluded.is_archived`,
          publicAvailable: sql`excluded.public_available`,
          latestStars: sql`excluded.latest_stars`,
          latestForks: sql`excluded.latest_forks`,
          observedAt: sql`excluded.observed_at`,
        },
        setWhere: sql`${repositories.observedAt} <= excluded.observed_at`,
      });
    }

    const source = {
      status: "ok",
      lastAttemptAt: observedAt,
      lastSuccessAt: observedAt,
      errorCode: null,
    } as const;
    await tx.insert(sourceStates).values({ source: "catalog", subjectKey, ...source })
      .onConflictDoUpdate({ target: [sourceStates.source, sourceStates.subjectKey], set: source });
  });
}

export async function getPublicCatalog(login: string): Promise<CatalogResult> {
  const cached = await readCatalog(login).catch(() => null);
  if (cached && Date.now() - cached.observedAt.getTime() < cacheTtlMs) {
    return { kind: "ready", catalog: cached, stale: false };
  }

  try {
    const catalog = await fetchPublicCatalog(login);
    if (!catalog) return { kind: "missing" };

    // A DB outage should not block an anonymous live lookup.
    await writeCatalog(catalog).catch(() => {});
    return { kind: "ready", catalog, stale: false };
  } catch (error) {
    const status = githubStatus(error);
    if (cached && Date.now() - cached.observedAt.getTime() < staleLimitMs) {
      return { kind: "ready", catalog: cached, stale: true };
    }
    return { kind: "unavailable", rateLimited: status === 403 || status === 429 };
  }
}
