import { describe, expect, it } from "vitest";
import { completeNpmTotal, npmBuckets, npmCoverage, npmGrowth } from "../../src/lib/metrics/npm";

describe("npm download coverage", () => {
  it("preserves explicit zero, keeps absent days empty, and withholds partial growth", () => {
    const range = { from: "2026-03-02", to: "2026-03-04" };
    const points = [{ day: "2026-03-02", downloads: 0n }, { day: "2026-03-04", downloads: 5n }];
    const incomplete = npmCoverage(points, range);

    expect(incomplete).toEqual({ downloads: 5n, observedDays: 2, expectedDays: 3 });
    expect(completeNpmTotal(incomplete)).toBeNull();
    expect(npmBuckets(points, range, "daily", false).map(({ current }) => completeNpmTotal(current)))
      .toEqual([0n, null, 5n]);
    expect(npmGrowth(incomplete, { downloads: 4n, observedDays: 3, expectedDays: 3 })).toBeNull();
  });

  it("uses UTC Monday–Sunday buckets and aligns clipped week spans in the previous period", () => {
    const range = { from: "2026-03-05", to: "2026-03-10" };
    const rows = npmBuckets([], range, "weekly", true);
    expect(rows).toEqual([
      {
        current: { from: "2026-03-05", to: "2026-03-08", downloads: null, observedDays: 0, expectedDays: 4 },
        previous: { from: "2026-02-27", to: "2026-03-02", downloads: null, observedDays: 0, expectedDays: 4 },
      },
      {
        current: { from: "2026-03-09", to: "2026-03-10", downloads: null, observedDays: 0, expectedDays: 2 },
        previous: { from: "2026-03-03", to: "2026-03-04", downloads: null, observedDays: 0, expectedDays: 2 },
      },
    ]);
  });
});
