import "server-only";

import { createHash } from "node:crypto";
import { isIP } from "node:net";
import { lt, sql } from "drizzle-orm";
import { getDatabase } from "../db/client";
import { savedAccountRateLimits } from "../db/schema";

const requestsPerMinute = 20;
const minuteMs = 60_000;

export function getMutationRequest(headers: { get(name: string): string | null }, vercel: boolean) {
  const rawOrigin = headers.get("origin");
  const origin = rawOrigin ? URL.parse(rawOrigin) : null;
  const host = headers.get("host");
  if (
    !origin ||
    origin.origin !== rawOrigin ||
    origin.host !== host ||
    (vercel ? origin.protocol !== "https:" : !["http:", "https:"].includes(origin.protocol))
  ) return null;

  // Trust the platform's IP header on Vercel. Local requests share one budget.
  const ip = vercel ? headers.get("x-forwarded-for")?.trim() : undefined;
  const clientKey = ip && isIP(ip) ? createHash("sha256").update(ip).digest("hex") : "local";
  return { clientKey, secure: origin.protocol === "https:" };
}

export async function consumeWorkspaceMutationRequest(clientKey: string, now: Date) {
  const db = getDatabase();
  const windowAt = new Date(Math.floor(now.getTime() / minuteMs) * minuteMs);
  await db.delete(savedAccountRateLimits).where(lt(savedAccountRateLimits.windowAt, windowAt));
  const rows = await db.insert(savedAccountRateLimits)
    .values({ clientKey, windowAt, requests: 1 })
    .onConflictDoUpdate({
      target: [savedAccountRateLimits.clientKey, savedAccountRateLimits.windowAt],
      set: { requests: sql`${savedAccountRateLimits.requests} + 1` },
      setWhere: lt(savedAccountRateLimits.requests, requestsPerMinute),
    })
    .returning({ requests: savedAccountRateLimits.requests });
  return rows.length > 0;
}
