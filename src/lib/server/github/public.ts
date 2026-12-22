import "server-only";

import { Octokit } from "@octokit/rest";
import { z } from "zod";
import { parseGitHubLogin } from "../../../features/accounts/login";
import type { githubAccounts, repositories } from "../db/schema";

const github = new Octokit();
const headers = { "x-github-api-version": "2022-11-28" };

const accountPayload = z.object({
  id: z.number().int().positive(),
  login: z.string().refine((value) => parseGitHubLogin(value) === value),
  type: z.enum(["User", "Organization"]),
  name: z.string().nullish(),
  avatar_url: z.url().nullish(),
});

const repoPayload = z.object({
  id: z.number().int().positive(),
  name: z.string().min(1),
  owner: z.object({ id: z.number().int().positive() }),
  private: z.boolean(),
  visibility: z.string().optional(),
  description: z.string().nullable(),
  language: z.string().nullable(),
  fork: z.boolean(),
  archived: z.boolean(),
  stargazers_count: z.number().int().nonnegative(),
  forks_count: z.number().int().nonnegative(),
});

export type PublicCatalog = {
  account: typeof githubAccounts.$inferSelect;
  repositories: (typeof repositories.$inferSelect)[];
  observedAt: Date;
};

export function githubStatus(error: unknown) {
  return error instanceof Error && "status" in error ? error.status : undefined;
}

export async function fetchPublicCatalog(login: string): Promise<PublicCatalog | null> {
  const observedAt = new Date();
  const request = { signal: AbortSignal.timeout(12_000) };
  const response = await github.request("GET /users/{username}", {
    username: login,
    headers,
    request,
  }).catch((error: unknown) => {
    if (githubStatus(error) === 404) return null;
    throw error;
  });
  if (!response) return null;

  const profile = accountPayload.parse(response.data);
  const account: PublicCatalog["account"] = {
    id: BigInt(profile.id),
    login: profile.login,
    kind: profile.type === "Organization" ? "org" : "user",
    name: profile.name ?? null,
    avatarUrl: profile.avatar_url ?? null,
    profileUrl: `https://github.com/${profile.login}`,
  };
  const options = { per_page: 100, headers, request } as const;
  const pages = account.kind === "org"
    ? github.paginate.iterator("GET /orgs/{org}/repos", {
        ...options,
        org: account.login,
        type: "public",
      })
    : github.paginate.iterator("GET /users/{username}/repos", {
        ...options,
        username: account.login,
        type: "owner",
      });

  const catalog = new Map<bigint, PublicCatalog["repositories"][number]>();
  for await (const { data } of pages) {
    for (const entry of data) {
      // Ignore non-public or transferred rows before reading their other fields.
      if (
        entry.private !== false ||
        ("visibility" in entry && entry.visibility !== undefined && entry.visibility !== "public") ||
        entry.owner?.id !== profile.id
      ) continue;

      const repo = repoPayload.parse(entry);
      const id = BigInt(repo.id);
      catalog.set(id, {
        id,
        accountId: account.id,
        name: repo.name,
        htmlUrl: `${account.profileUrl}/${encodeURIComponent(repo.name)}`,
        description: repo.description,
        language: repo.language,
        isFork: repo.fork,
        isArchived: repo.archived,
        publicAvailable: true,
        latestStars: BigInt(repo.stargazers_count),
        latestForks: BigInt(repo.forks_count),
        observedAt,
      });
    }
  }

  return { account, repositories: Array.from(catalog.values()), observedAt };
}
