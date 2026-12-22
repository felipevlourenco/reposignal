import "server-only";

import { cache } from "react";
import { z } from "zod";
import { parseGitHubLogin } from "../../../features/accounts/login";
import { parseRepositoryName } from "../../../features/repositories/navigation";
import { github, githubHeaders, githubStatus } from "./client";

const payload = z.object({
  id: z.number().int().positive(),
  name: z.string().refine((value) => parseRepositoryName(value) !== null),
  owner: z.object({ login: z.string().refine((value) => parseGitHubLogin(value) === value) }),
  private: z.boolean(),
  visibility: z.string().optional(),
  description: z.string().nullable(),
  has_issues: z.boolean(),
  stargazers_count: z.number().int().nonnegative(),
  forks_count: z.number().int().nonnegative(),
});

export type PublicRepository = {
  id: bigint;
  name: string;
  owner: string;
  description: string | null;
  issuesEnabled: boolean;
  stars: bigint;
  forks: bigint;
  url: string;
};

export type RepositoryFailure =
  | { kind: "rate-limited"; retryAt?: string }
  | { kind: "restricted" }
  | { kind: "unavailable" };

type RepositoryResult =
  | { kind: "ready"; repository: PublicRepository }
  | { kind: "missing" }
  | RepositoryFailure;

function repositoryFailure(error: unknown): RepositoryFailure | { kind: "missing" } {
  const status = githubStatus(error);
  if (status === 404) return { kind: "missing" };
  if (status === 401 || status === 451) return { kind: "restricted" };
  if (status !== 403 && status !== 429) return { kind: "unavailable" };

  const response = error && typeof error === "object" && "response" in error ? error.response : null;
  const headers = response && typeof response === "object" && "headers" in response &&
    response.headers && typeof response.headers === "object"
    ? response.headers as Record<string, string | undefined>
    : {};
  const exhausted = headers["x-ratelimit-remaining"] === "0";
  const retryAfter = headers["retry-after"];
  const message = error instanceof Error ? error.message : "";
  if (status === 403 && !exhausted && !retryAfter && !/rate limit/i.test(message)) {
    return { kind: "restricted" };
  }

  const now = Date.now();
  const after = retryAfter
    ? /^\d+$/.test(retryAfter) ? now + Number(retryAfter) * 1_000 : Date.parse(retryAfter)
    : NaN;
  const reset = exhausted ? Number(headers["x-ratelimit-reset"]) * 1_000 : NaN;
  const retry = Math.max(Number.isFinite(after) ? after : 0, Number.isFinite(reset) ? reset : 0);
  return retry > now && retry <= 8.64e15
    ? { kind: "rate-limited", retryAt: new Date(retry).toISOString() }
    : { kind: "rate-limited" };
}

export const getPublicRepository = cache(async (login: string, repo: string): Promise<RepositoryResult> => {
  const owner = parseGitHubLogin(login);
  if (!owner || !parseRepositoryName(repo)) return { kind: "missing" };

  try {
    const response = await github.rest.repos.get({
      owner,
      repo,
      headers: githubHeaders,
      request: { signal: AbortSignal.timeout(8_000) },
    });
    const data = payload.parse(response.data);
    if (data.private || (data.visibility !== undefined && data.visibility !== "public")) {
      return { kind: "missing" };
    }
    const canonicalOwner = data.owner.login;
    return {
      kind: "ready",
      repository: {
        id: BigInt(data.id),
        name: data.name,
        owner: canonicalOwner,
        description: data.description,
        issuesEnabled: data.has_issues,
        stars: BigInt(data.stargazers_count),
        forks: BigInt(data.forks_count),
        url: `https://github.com/${canonicalOwner}/${encodeURIComponent(data.name)}`,
      },
    };
  } catch (error) {
    return repositoryFailure(error);
  }
});
