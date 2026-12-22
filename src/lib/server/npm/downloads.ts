import "server-only";

import { z } from "zod";
import { isUtcDay, type DateRange } from "../../metrics/dates";
import { isPublishedNpmPackage } from "./public-package";

const downloadDay = z.object({
  day: z.string().refine(isUtcDay),
  downloads: z.number().int().nonnegative(),
});

export async function fetchNpmDownloads(name: string, { from, to }: DateRange) {
  const signal = AbortSignal.timeout(10_000);
  const response = await fetch(
    `https://api.npmjs.org/downloads/range/${from}:${to}/${encodeURIComponent(name)}`,
    { cache: "no-store", redirect: "error", signal },
  );
  if (!response.ok) {
    if (response.status === 404 && await isPublishedNpmPackage(name, signal)) return [];
    throw new Error("npm download history is unavailable.");
  }

  const payload = z.object({ package: z.literal(name), downloads: z.array(downloadDay) })
    .parse(await response.json());
  const seen = new Set<string>();
  return payload.downloads.map(({ day, downloads }) => {
    if (day < from || day > to || seen.has(day)) {
      throw new Error("npm returned an invalid download date.");
    }
    seen.add(day);
    return { day, downloads: BigInt(downloads) };
  });
}
