import type { DateRange } from "../../lib/metrics/dates";
import { counterGrowth, dailyCounterChanges } from "../../lib/metrics/repository-counts";
import { readCounterSnapshots } from "./counter-snapshots";
import { CounterTrend } from "./counter-trend";
import styles from "./counter-trends.module.css";

export async function RepositoryCounterTrends({ repositoryId, range }: {
  repositoryId: bigint;
  range: DateRange;
}) {
  const result = await readCounterSnapshots([repositoryId], range).catch(() => null);
  const snapshots = result?.get(repositoryId) ?? [];
  const growth = counterGrowth(snapshots, range);
  const days = dailyCounterChanges(snapshots, range).map(({ day, delta }) => ({
    day,
    stars: delta?.stars.toString() ?? null,
    forks: delta?.forks.toString() ?? null,
  }));

  return (
    <section className={styles.trends} aria-labelledby="counter-trends">
      <h2 id="counter-trends">Star and fork trends</h2>
      {result ? (
        <CounterTrend days={days} growth={growth && {
          stars: growth.stars.toString(),
          forks: growth.forks.toString(),
        }} />
      ) : <p role="status">Snapshot history is unavailable. Reload to try again.</p>}
    </section>
  );
}
