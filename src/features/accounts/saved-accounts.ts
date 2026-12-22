import "server-only";

import { and, count, desc, eq, exists, gt, sql } from "drizzle-orm";
import { getDatabase } from "../../lib/server/db/client";
import { browserSessions, githubAccounts, savedAccounts } from "../../lib/server/db/schema";
import { createOrRenewBrowserSession, findBrowserSession } from "../../lib/server/sessions/browser";

const savesPerWorkspace = 20;
const monitoredAccountsLimit = 50;

type DatabaseReader = Pick<ReturnType<typeof getDatabase>, "select" | "selectDistinct">;

type SaveResult =
  | { error: string }
  | { login: string; session: Awaited<ReturnType<typeof createOrRenewBrowserSession>> };

function activeAccountEnrollments(db: DatabaseReader, now: Date) {
  return db.selectDistinct({ accountId: savedAccounts.accountId })
    .from(savedAccounts)
    .where(exists(db.select({ id: browserSessions.id }).from(browserSessions).where(and(
      eq(browserSessions.workspaceId, savedAccounts.workspaceId),
      gt(browserSessions.expiresAt, now),
    ))));
}

// The daily sync worklist can use this query when scheduled collection is added.
export async function listMonitoredAccounts(now = new Date()) {
  return activeAccountEnrollments(getDatabase(), now);
}

export async function listSavedAccounts(token: string | undefined) {
  if (!token) return [];
  const db = getDatabase();
  const session = await findBrowserSession(db, token, new Date());
  if (!session) return [];

  return db.select({
    id: githubAccounts.id,
    login: githubAccounts.login,
    name: githubAccounts.name,
    kind: githubAccounts.kind,
  }).from(savedAccounts)
    .innerJoin(githubAccounts, eq(savedAccounts.accountId, githubAccounts.id))
    .where(eq(savedAccounts.workspaceId, session.workspaceId))
    .orderBy(desc(savedAccounts.savedAt), githubAccounts.login);
}

export async function isAccountSaved(token: string | undefined, accountId: bigint) {
  if (!token) return false;
  const db = getDatabase();
  const session = await findBrowserSession(db, token, new Date());
  if (!session) return false;

  const [saved] = await db.select({ id: savedAccounts.accountId }).from(savedAccounts)
    .where(and(eq(savedAccounts.workspaceId, session.workspaceId), eq(savedAccounts.accountId, accountId)));
  return Boolean(saved);
}

export async function saveAccountForBrowser(accountId: bigint, token: string | undefined, now: Date) {
  return getDatabase().transaction<SaveResult>(async (tx) => {
    // Successful saves share this lock so concurrent requests cannot exceed the global cap.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('reposignal.saved_accounts'))`);
    const [account] = await tx.select({ login: githubAccounts.login }).from(githubAccounts)
      .where(eq(githubAccounts.id, accountId));
    if (!account) return { error: "Look up this account again before saving." } as const;

    const existing = await findBrowserSession(tx, token, now);
    const [alreadySaved] = existing
      ? await tx.select({ id: savedAccounts.accountId }).from(savedAccounts).where(and(
          eq(savedAccounts.workspaceId, existing.workspaceId),
          eq(savedAccounts.accountId, accountId),
        ))
      : [];

    if (!alreadySaved) {
      if (existing) {
        const [total] = await tx.select({ value: count() }).from(savedAccounts)
          .where(eq(savedAccounts.workspaceId, existing.workspaceId));
        if (total.value >= savesPerWorkspace) {
          return { error: "You can save up to 20 accounts. Remove one to save another." } as const;
        }
      }

      const enrolled = await activeAccountEnrollments(tx, now);
      if (enrolled.length >= monitoredAccountsLimit && !enrolled.some((row) => row.accountId === accountId)) {
        return { error: "Monitoring is at capacity. Try again later." } as const;
      }
    }

    const session = await createOrRenewBrowserSession(tx, existing, token, now);
    await tx.insert(savedAccounts).values({ workspaceId: session.workspaceId, accountId })
      .onConflictDoNothing();
    return { login: account.login, session } as const;
  });
}

export async function removeAccountForBrowser(accountId: bigint, token: string | undefined, now: Date) {
  if (!token) return undefined;
  const db = getDatabase();
  return db.transaction(async (tx) => {
    const session = await findBrowserSession(tx, token, now);
    if (!session) return undefined;

    const [removed] = await tx.delete(savedAccounts)
      .where(and(eq(savedAccounts.workspaceId, session.workspaceId), eq(savedAccounts.accountId, accountId)))
      .returning({ accountId: savedAccounts.accountId });
    if (!removed) return undefined;

    const [account] = await tx.select({ login: githubAccounts.login }).from(githubAccounts)
      .where(eq(githubAccounts.id, removed.accountId));
    return account?.login;
  });
}
