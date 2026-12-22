import { describe, expect, it } from "vitest";
import { counterGrowth, dailyCounterChanges } from "../../src/lib/metrics/repository-counts";

const snapshot = (day: string, stars: bigint, forks: bigint) => ({ day, stars, forks });

describe("daily repository counts", () => {
  it("uses exact window endpoints and keeps gaps for nonconsecutive daily observations", () => {
    const range = { from: "2026-03-02", to: "2026-03-05" };
    const snapshots = [
      snapshot("2026-03-01", 10n, 6n),
      snapshot("2026-03-02", 12n, 6n),
      snapshot("2026-03-04", 13n, 5n),
      snapshot("2026-03-05", 13n, 4n),
    ];
    expect(counterGrowth(snapshots, range)).toEqual({ stars: 3n, forks: -2n });
    expect(dailyCounterChanges(snapshots, range)).toEqual([
      { day: "2026-03-02", delta: { stars: 2n, forks: 0n } },
      { day: "2026-03-03", delta: null },
      { day: "2026-03-04", delta: null },
      { day: "2026-03-05", delta: { stars: 0n, forks: -1n } },
    ]);
  });

  it("keeps a measured zero distinct from a missing exact baseline or end day", () => {
    const range = { from: "2026-03-02", to: "2026-03-02" };
    const samples = [snapshot("2026-03-01", 3n, 1n), snapshot("2026-03-02", 3n, 1n)];
    expect(counterGrowth(samples, range)).toEqual({ stars: 0n, forks: 0n });
    expect(counterGrowth(samples.slice(1), range)).toBeNull();
    expect(counterGrowth(samples.slice(0, 1), range)).toBeNull();
  });
});
