import { inclusiveDays, previousRange, shiftUtcDay, type DateRange } from "./dates";

export type NpmObservation = { day: string; downloads: bigint };
export type NpmCoverage = { downloads: bigint | null; observedDays: number; expectedDays: number };
export type NpmBucket = NpmCoverage & DateRange;

export function completeNpmTotal(coverage: NpmCoverage) {
  return coverage.observedDays === coverage.expectedDays ? coverage.downloads : null;
}

export function npmGrowth(current: NpmCoverage, previous?: NpmCoverage) {
  const currentTotal = completeNpmTotal(current);
  const previousTotal = previous && completeNpmTotal(previous);
  return currentTotal === null || previousTotal == null ? null : currentTotal - previousTotal;
}

export function npmCoverage(observations: NpmObservation[], range: DateRange): NpmCoverage {
  let total = 0n;
  let observedDays = 0;
  for (const { day, downloads } of observations) {
    if (day < range.from || day > range.to) continue;
    total += downloads;
    observedDays++;
  }
  return { downloads: observedDays > 0 ? total : null, observedDays, expectedDays: inclusiveDays(range) };
}

export function npmBuckets(
  observations: NpmObservation[],
  range: DateRange,
  cadence: "daily" | "weekly",
  compare: boolean,
) {
  const prior = compare ? previousRange(range) : undefined;
  const offset = inclusiveDays(range);
  const values = new Map(observations.map(({ day, downloads }) => [day, downloads]));

  function bucket(from: string, to: string): NpmBucket {
    const days: NpmObservation[] = [];
    for (let day = from; day <= to; day = shiftUtcDay(day, 1)) {
      const downloads = values.get(day);
      if (downloads !== undefined) days.push({ day, downloads });
    }
    return { from, to, ...npmCoverage(days, { from, to }) };
  }

  const rows: { current: NpmBucket; previous?: NpmBucket }[] = [];
  for (let from = range.from; from <= range.to;) {
    const weekday = new Date(from).getUTCDay();
    const sunday = shiftUtcDay(from, (7 - weekday) % 7);
    const to = cadence === "daily" ? from : sunday < range.to ? sunday : range.to;
    rows.push({
      current: bucket(from, to),
      previous: prior && bucket(shiftUtcDay(from, -offset), shiftUtcDay(to, -offset)),
    });
    from = shiftUtcDay(to, 1);
  }
  return rows;
}
