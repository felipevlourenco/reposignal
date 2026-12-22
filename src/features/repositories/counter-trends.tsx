import { previousRange, type DateRange } from "../../lib/metrics/dates";
import { counterGrowth, dailyCounterChanges } from "../../lib/metrics/repository-counts";
import { dailyReleaseChanges, releaseGrowth } from "../../lib/metrics/releases";
import { readCounterSnapshots } from "./counter-snapshots";
import { CounterTrend, type MetricPeriod, type Trends } from "./counter-trend";
import { readReleaseScans } from "./release-history";
import styles from "./counter-trends.module.css";

export async function RepositoryCounterTrends({ repositoryId, range, compare }: {
  repositoryId: bigint;
  range: DateRange;
  compare: boolean;
}) {
  const previous = compare ? previousRange(range) : undefined;
  const readRange = { from: previous?.from ?? range.from, to: range.to };
  const [counters, releases] = await Promise.all([
    readCounterSnapshots([repositoryId], readRange).catch(() => null),
    readReleaseScans({ repositoryId }, readRange).catch(() => null),
  ]);
  const snapshots = counters?.get(repositoryId) ?? [];
  const scans = releases?.get(repositoryId) ?? [];

  function period(window: DateRange): Record<keyof Trends, MetricPeriod> {
    const growth = counterGrowth(snapshots, window);
    const days = dailyCounterChanges(snapshots, window);
    const release = releaseGrowth(scans, window);
    const counterLabel = counters ? "No history for this period" : "Snapshot history unavailable";

    return {
      stars: {
        points: days.map(({ day, delta }) => ({ day, value: delta?.stars.toString() ?? null, reason: counterLabel })),
        value: growth?.stars.toString() ?? null,
        emptyLabel: counterLabel,
      },
      forks: {
        points: days.map(({ day, delta }) => ({ day, value: delta?.forks.toString() ?? null, reason: counterLabel })),
        value: growth?.forks.toString() ?? null,
        emptyLabel: counterLabel,
      },
      "release downloads": {
        points: dailyReleaseChanges(scans, window).map(({ day, change }) => ({
          day,
          value: change.kind === "known" ? change.downloads.toString() : null,
          reason: releases ? change.kind === "incomplete" ? "Incomplete history" : "No history" : "Snapshot history unavailable",
        })),
        value: release.kind === "known" ? release.downloads.toString() : null,
        emptyLabel: releases
          ? release.kind === "incomplete" ? "Incomplete release history" : "No history for this period"
          : "Snapshot history unavailable",
      },
    };
  }

  const current = period(range);
  const prior = previous && period(previous);
  return (
    <section className={styles.trends} aria-labelledby="counter-trends">
      <h2 id="counter-trends">Repository trends</h2>
      <CounterTrend trends={{
        stars: { current: current.stars, previous: prior?.stars },
        forks: { current: current.forks, previous: prior?.forks },
        "release downloads": { current: current["release downloads"], previous: prior?.["release downloads"] },
      }} />
    </section>
  );
}
