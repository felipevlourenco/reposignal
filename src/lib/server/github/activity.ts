import "server-only";

import { z } from "zod";
import type { ActivityItem, ActivityKind } from "../../../features/repositories/activity-types";
import { github, githubHeaders } from "./client";
import type { PublicRepository } from "./repository";

const activityLimit = 5;
const payload = z.object({
  number: z.number().int().positive(),
  title: z.string().min(1),
  state: z.enum(["open", "closed"]),
  updated_at: z.iso.datetime({ offset: true }),
  merged_at: z.iso.datetime({ offset: true }).nullish(),
});

function normalize(row: unknown, repository: PublicRepository, kind: ActivityKind): ActivityItem {
  const item = payload.parse(row);
  return {
    number: item.number,
    title: item.title,
    state: kind === "pull" && item.merged_at ? "merged" : item.state,
    updatedAt: item.updated_at,
    url: `${repository.url}/${kind === "issue" ? "issues" : "pull"}/${item.number}`,
  };
}

export async function fetchRecentActivity(repository: PublicRepository, kind: ActivityKind) {
  const options = {
    owner: repository.owner,
    repo: repository.name,
    state: "all",
    sort: "updated",
    direction: "desc",
    headers: githubHeaders,
    request: { signal: AbortSignal.timeout(10_000) },
  } as const;

  if (kind === "pull") {
    const { data } = await github.rest.pulls.list({ ...options, per_page: activityLimit });
    return data.map((item) => normalize(item, repository, kind));
  }

  if (!repository.issuesEnabled) return [];

  const issues = new Map<number, ActivityItem>();
  for await (const { data } of github.paginate.iterator(github.rest.issues.listForRepo, {
    ...options,
    per_page: 100,
  })) {
    for (const row of data) {
      // GitHub mixes pull requests into this endpoint.
      if ("pull_request" in row) continue;
      const item = normalize(row, repository, kind);
      if (!issues.has(item.number)) issues.set(item.number, item);
      if (issues.size === activityLimit) return [...issues.values()];
    }
  }
  return [...issues.values()];
}
