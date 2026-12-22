type DatePoint = { day: string };

export function alignDailySeries<T extends DatePoint>(current: T[], previous?: T[]) {
  // Both series include a point for every day in their respective equal-length periods.
  return current.map((point, index) => ({ current: point, previous: previous?.[index] }));
}

export function comparisonDelta(current: bigint | null, previous: bigint | null) {
  return current === null || previous === null ? null : current - previous;
}
