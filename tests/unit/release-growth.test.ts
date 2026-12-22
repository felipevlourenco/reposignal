import { describe, expect, it } from "vitest";
import { alignDailySeries, comparisonDelta } from "../../src/lib/metrics/comparison";
import { previousRange } from "../../src/lib/metrics/dates";
import { dailyReleaseChanges, releaseGrowth, type ReleaseScanDay } from "../../src/lib/metrics/releases";

const window = { from: "2026-03-04", to: "2026-03-05" };
const scan = (day: number, entries: [bigint, bigint][]): ReleaseScanDay => ({
  day: `2026-03-0${day}`,
  assets: new Map(entries),
});

describe("release download growth", () => {
  it("uses exact window endpoints and aligns the equal-length prior period across gaps", () => {
    const history = [
      scan(5, [[1n, 135n]]), scan(3, [[1n, 110n]]), scan(2, [[1n, 104n]]), scan(1, [[1n, 100n]]),
    ];
    const previous = previousRange(window);
    expect(releaseGrowth(history, window)).toEqual({ kind: "known", downloads: 25n });
    expect(releaseGrowth(history, previous)).toEqual({ kind: "known", downloads: 10n });
    const dates = alignDailySeries(dailyReleaseChanges(history, window), dailyReleaseChanges(history, previous));
    expect(dates[0]).toEqual({
      current: { day: "2026-03-04", change: { kind: "missing" } },
      previous: { day: "2026-03-02", change: { kind: "known", downloads: 4n } },
    });
    expect(dates[1].current.change).toEqual({ kind: "missing" });
    expect(comparisonDelta(25n, 10n)).toBe(15n);
    expect(comparisonDelta(0n, null)).toBeNull();
  });

  it.each([
    { reason: "a deleted file", end: [] },
    { reason: "a replaced file", end: [[2n, 120n]] },
    { reason: "an added file", end: [[1n, 120n], [2n, 10n]] },
    { reason: "a counter reset", end: [[1n, 2n]] },
  ] satisfies { reason: string; end: [bigint, bigint][] }[])("marks $reason as incomplete", ({ end }) => {
    const history = [scan(3, [[1n, 100n]]), scan(4, [[1n, 105n]]), scan(5, end)];
    expect(releaseGrowth(history, window)).toEqual({ kind: "incomplete" });
    expect(dailyReleaseChanges(history, window)[1].change).toEqual({ kind: "incomplete" });
  });

  it("detects resets and file replacements that recover before the last snapshot", () => {
    for (const middle of [scan(4, [[1n, 10n]]), scan(4, [[2n, 110n]])]) {
      expect(releaseGrowth([
        scan(3, [[1n, 100n]]), middle, scan(5, [[1n, 120n]]),
      ], window)).toEqual({ kind: "incomplete" });
    }
  });

  it("distinguishes a known zero on complete empty scans from a missing boundary", () => {
    const history = [scan(3, []), scan(4, []), scan(5, [])];
    expect(releaseGrowth(history, window)).toEqual({ kind: "known", downloads: 0n });
    expect(releaseGrowth(history.slice(1), window)).toEqual({ kind: "missing" });
    expect(releaseGrowth(history.slice(0, 2), window)).toEqual({ kind: "missing" });
  });
});
