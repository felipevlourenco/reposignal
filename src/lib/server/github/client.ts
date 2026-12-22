import "server-only";

import { Octokit } from "@octokit/rest";

export const github = new Octokit();
export const githubHeaders = { "x-github-api-version": "2022-11-28" };

export function githubStatus(error: unknown) {
  return error instanceof Error && "status" in error ? error.status : undefined;
}
