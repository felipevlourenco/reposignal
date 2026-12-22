import "server-only";

import { Octokit } from "@octokit/rest";

// Upstream HTTP failures are handled by callers. Preserve diagnostics as warnings.
export const github = new Octokit({
  log: { debug: () => {}, info: () => {}, warn: console.warn, error: console.warn },
});
export const githubHeaders = { "x-github-api-version": "2022-11-28" };

export function githubStatus(error: unknown) {
  return error instanceof Error && "status" in error ? error.status : undefined;
}
