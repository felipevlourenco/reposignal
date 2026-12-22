import "server-only";

import { z } from "zod";

export async function checkPublicPackage(name: string) {
  const encoded = encodeURIComponent(name);
  const options = {
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(8_000),
  } as const;

  const downloads = await fetch(`https://api.npmjs.org/downloads/point/last-week/${encoded}`, options);
  if (downloads.ok) {
    z.object({ package: z.literal(name), downloads: z.number().int().nonnegative() })
      .parse(await downloads.json());
  } else if (downloads.status !== 404 && downloads.status !== 410) {
    throw new Error("npm Downloads API is unavailable.");
  }

  return isPublishedNpmPackage(name, options.signal);
}

export async function isPublishedNpmPackage(name: string, signal = AbortSignal.timeout(8_000)) {
  // The public registry confirms that a package is currently published, even with no stats.
  const registry = await fetch(`https://registry.npmjs.org/${encodeURIComponent(name)}`, {
    signal, cache: "no-store", redirect: "error",
    headers: { Accept: "application/vnd.npm.install-v1+json" },
  });
  if (registry.status === 404 || registry.status === 410) return false;
  if (!registry.ok) throw new Error("npm registry is unavailable.");
  const metadata = z.object({
    name: z.literal(name),
    versions: z.record(z.string(), z.unknown()).optional(),
  }).parse(await registry.json());

  return Boolean(metadata.versions && Object.keys(metadata.versions).length);
}
