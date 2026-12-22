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

type RepositoryResult =
  | { kind: "ready"; repository: PublicRepository }
  | { kind: "missing" | "unavailable" };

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
    return { kind: githubStatus(error) === 404 ? "missing" : "unavailable" };
  }
});
