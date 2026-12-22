import { shiftUtcDay, type DateRange } from "./dates";

export type ReleaseScanDay = {
  day: string;
  assets: ReadonlyMap<bigint, bigint>;
};

export type ReleaseGrowth =
  | { kind: "known"; downloads: bigint }
  | { kind: "missing" | "incomplete" };

function assetChange(before: ReleaseScanDay | undefined, after: ReleaseScanDay | undefined): ReleaseGrowth {
  if (!before || !after) return { kind: "missing" };
  if (before.assets.size !== after.assets.size) return { kind: "incomplete" };

  let downloads = 0n;
  for (const [assetId, count] of after.assets) {
    const baseline = before.assets.get(assetId);
    if (baseline === undefined || count < baseline) return { kind: "incomplete" };
    downloads += count - baseline;
  }
  return { kind: "known", downloads };
}

export function releaseGrowth(scans: readonly ReleaseScanDay[], range: DateRange): ReleaseGrowth {
  const baseline = shiftUtcDay(range.from, -1);
  const window = scans.filter(({ day }) => day >= baseline && day <= range.to)
    .toSorted((a, b) => a.day.localeCompare(b.day));
  if (window[0]?.day !== baseline || window.at(-1)?.day !== range.to) {
    return { kind: "missing" };
  }

  let downloads = 0n;
  for (let i = 1; i < window.length; i++) {
    // Check intermediate scans too: an asset can disappear or reset and then recover.
    const change = assetChange(window[i - 1], window[i]);
    if (change.kind !== "known") return change;
    downloads += change.downloads;
  }
  return { kind: "known", downloads };
}

export function dailyReleaseChanges(scans: readonly ReleaseScanDay[], range: DateRange) {
  const byDay = new Map(scans.map((scan) => [scan.day, scan]));
  const days: { day: string; change: ReleaseGrowth }[] = [];
  let previous = byDay.get(shiftUtcDay(range.from, -1));
  for (let day = range.from; day <= range.to; day = shiftUtcDay(day, 1)) {
    const current = byDay.get(day);
    days.push({ day, change: assetChange(previous, current) });
    previous = current;
  }
  return days;
}
