import "server-only";

import { z } from "zod";
import { github, githubHeaders } from "./client";
import type { PublicRepository } from "./repository";

const releasePayload = z.object({
  id: z.number().int().positive(),
  tag_name: z.string().min(1),
  published_at: z.iso.datetime({ offset: true }),
  prerelease: z.boolean(),
  assets: z.array(z.unknown()),
});

const assetPayload = z.object({
  id: z.number().int().positive(),
  name: z.string().min(1),
  download_count: z.number().int().nonnegative(),
});

export type ReleaseFile = {
  id: bigint;
  filename: string;
  downloads: bigint;
};

export type ReleaseVersion = {
  id: bigint;
  tag: string;
  publishedAt: Date;
  htmlUrl: string;
  isPrerelease: boolean;
  files: ReleaseFile[];
};

export async function fetchReleaseInventory(repository: PublicRepository) {
  const request = {
    owner: repository.owner,
    repo: repository.name,
    per_page: 100,
    headers: githubHeaders,
    request: { signal: AbortSignal.timeout(15_000) },
  };
  const versions = new Map<number, z.infer<typeof releasePayload>>();
  for await (const { data } of github.paginate.iterator(github.rest.repos.listReleases, request)) {
    for (const entry of data) {
      if (entry.draft || entry.published_at === null) continue;
      const release = releasePayload.parse(entry);
      versions.set(release.id, release);
    }
  }

  const inventory: ReleaseVersion[] = [];
  const assetIds = new Set<bigint>();
  const published = [...versions.values()];
  // Limit concurrent asset listings while sharing one deadline across all pages.
  for (let offset = 0; offset < published.length; offset += 4) {
    const batch = await Promise.all(published.slice(offset, offset + 4).map(async (release) => {
      const files = new Map<bigint, ReleaseFile>();
      // GitHub lists uploaded assets separately from its generated source archives.
      if (release.assets.length > 0) {
        for await (const { data } of github.paginate.iterator(github.rest.repos.listReleaseAssets, {
          ...request,
          release_id: release.id,
        })) {
          for (const entry of data) {
            if (entry.state !== "uploaded") continue;
            const asset = assetPayload.parse(entry);
            const id = BigInt(asset.id);
            files.set(id, { id, filename: asset.name, downloads: BigInt(asset.download_count) });
          }
        }
      }

      return {
        id: BigInt(release.id),
        tag: release.tag_name,
        publishedAt: new Date(release.published_at),
        htmlUrl: `${repository.url}/releases/tag/${encodeURIComponent(release.tag_name)}`,
        isPrerelease: release.prerelease,
        files: [...files.values()],
      };
    }));
    for (const version of batch) {
      for (const file of version.files) {
        if (assetIds.has(file.id)) throw new Error("An asset appeared under multiple GitHub releases.");
        assetIds.add(file.id);
      }
      inventory.push(version);
    }
  }
  return inventory;
}
