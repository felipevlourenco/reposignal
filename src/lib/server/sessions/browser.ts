import "server-only";

import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import { cookies } from "next/headers";
import type { getDatabase } from "../db/client";
import { browserSessions, workspaces } from "../db/schema";

const cookieName = "reposignal_session";
const sessionDurationMs = 90 * 24 * 60 * 60 * 1_000;

type SessionDatabase = Pick<ReturnType<typeof getDatabase>, "select" | "insert" | "update">;

function tokenHash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function readBrowserToken() {
  return (await cookies()).get(cookieName)?.value;
}

export async function writeBrowserToken(token: string, expiresAt: Date, secure: boolean) {
  (await cookies()).set(cookieName, token, {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    expires: expiresAt,
  });
}

export async function findBrowserSession(db: SessionDatabase, token: string | undefined, now: Date) {
  if (!token || !/^[a-zA-Z0-9_-]{43}$/.test(token)) return undefined;

  const [session] = await db.select({
    id: browserSessions.id,
    workspaceId: browserSessions.workspaceId,
  }).from(browserSessions).where(and(
    eq(browserSessions.cookieTokenHash, tokenHash(token)),
    gt(browserSessions.expiresAt, now),
  ));
  return session;
}

export async function createOrRenewBrowserSession(
  db: SessionDatabase,
  existing: Awaited<ReturnType<typeof findBrowserSession>>,
  token: string | undefined,
  now: Date,
) {
  const expiresAt = new Date(now.getTime() + sessionDurationMs);
  if (existing && token) {
    await db.update(browserSessions).set({ expiresAt }).where(eq(browserSessions.id, existing.id));
    return { workspaceId: existing.workspaceId, token, expiresAt };
  }

  const [workspace] = await db.insert(workspaces).values({}).returning({ id: workspaces.id });
  const newToken = randomBytes(32).toString("base64url");
  await db.insert(browserSessions).values({
    workspaceId: workspace.id,
    cookieTokenHash: tokenHash(newToken),
    expiresAt,
  });
  return { workspaceId: workspace.id, token: newToken, expiresAt };
}
