import { shiftUtcDay, type DateRange } from "./dates";

export type RepositoryCounts = { stars: bigint; forks: bigint };
export type CounterSnapshot = RepositoryCounts & { day: string };
export type CounterDay = { day: string; delta: RepositoryCounts | null };

const numberFormat = new Intl.NumberFormat("en-US", { signDisplay: "exceptZero" });

export function formatCounterChange(value: bigint) {
  return numberFormat.format(value);
}

function changeBetween(before: RepositoryCounts | undefined, after: RepositoryCounts | undefined) {
  if (!before || !after) return null;
  return { stars: after.stars - before.stars, forks: after.forks - before.forks };
}

export function counterGrowth(snapshots: readonly CounterSnapshot[], range: DateRange) {
  const baseline = shiftUtcDay(range.from, -1);
  return changeBetween(
    snapshots.find(({ day }) => day === baseline),
    snapshots.find(({ day }) => day === range.to),
  );
}

export function dailyCounterChanges(snapshots: readonly CounterSnapshot[], range: DateRange): CounterDay[] {
  const byDay = new Map(snapshots.map((snapshot) => [snapshot.day, snapshot]));
  const days: CounterDay[] = [];
  let previous = byDay.get(shiftUtcDay(range.from, -1));
  for (let day = range.from; day <= range.to; day = shiftUtcDay(day, 1)) {
    const current = byDay.get(day);
    days.push({ day, delta: changeBetween(previous, current) });
    previous = current;
  }
  return days;
}
