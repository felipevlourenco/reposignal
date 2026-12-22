import { describe, expect, it } from "vitest";
import { overviewHref, parseOverviewQuery, selectOverviewRows } from "../../src/features/accounts/overview-query";
import { previousRange } from "../../src/lib/metrics/dates";

const now = new Date("2026-03-01T04:30:00Z");
const base = parseOverviewQuery({}, now).query;

function repository(id: number, name: string, stars: bigint, forks: bigint) {
  return { id: BigInt(id), name, latestStars: stars, latestForks: forks, isFork: false, isArchived: false };
}

describe("overview URL controls", () => {
  it("round-trips the applied filters, sort, dates, comparison, and page", () => {
    const query = {
      ...base,
      mode: "growth",
      sort: "forks",
      dir: "asc",
      hideForks: true,
      hideArchived: true,
      compare: true,
      range: { from: "2026-01-03", to: "2026-01-07" },
      page: 2,
    } as const;

    const url = new URL(overviewHref("felipevlourenco", query), "http://localhost");
    expect(url.pathname).toBe("/accounts/felipevlourenco");
    expect(parseOverviewQuery(Object.fromEntries(url.searchParams), now)).toMatchObject({
      query,
      dateError: false,
    });
    expect(previousRange(query.range)).toEqual({ from: "2025-12-29", to: "2026-01-02" });
  });

  it.each([
    { from: "2026-02-29", to: "2026-02-28" },
    { from: "2026-03-01", to: "2026-03-02" },
    { from: "2025-11-29", to: "2026-02-28" },
    { from: "2026-02-10", to: "2026-02-09" },
    { from: "2026-02-10" },
  ])("falls back to the last completed 28 UTC days for invalid dates %o", (dates) => {
    const result = parseOverviewQuery({ ...dates, page: "NaN", hideArchived: "1" }, now);
    expect(result.dateError).toBe(true);
    expect(result.query).toMatchObject({
      range: { from: "2026-02-01", to: "2026-02-28" },
      page: 1,
      hideArchived: true,
    });
  });
});

describe("repository selection", () => {
  it("uses only complete npm totals and growth for ranking", () => {
    const rows = [
      repository(1, "Complete", 0n, 0n),
      repository(2, "Partial", 0n, 0n),
      repository(3, "Measured zero", 0n, 0n),
    ];
    const coverage = (downloads: bigint, observedDays: number) => ({ downloads, observedDays, expectedDays: 2 });
    const npm = new Map([
      [1n, { current: coverage(10n, 2), previous: coverage(14n, 2) }],
      [2n, { current: coverage(100n, 1), previous: coverage(1n, 2) }],
      [3n, { current: coverage(0n, 2), previous: coverage(0n, 2) }],
    ]);
    const query = parseOverviewQuery({ sort: "npmDownloads" }, now).query;
    expect(selectOverviewRows(rows, query, undefined, undefined, undefined, npm).rows.map(({ id }) => id))
      .toEqual([1n, 3n, 2n]);
    expect(selectOverviewRows(rows, { ...query, mode: "growth" }, undefined, undefined, undefined, npm).rows.map(({ id }) => id))
      .toEqual([3n, 1n, 2n]);
  });

  it("sorts release growth with incomplete and missing values last", () => {
    const rows = [
      repository(1, "Incomplete", 0n, 0n),
      repository(2, "Unchanged", 0n, 0n),
      repository(3, "Growth", 0n, 0n),
      repository(4, "Missing", 0n, 0n),
    ];
    const growth = new Map([
      [1n, { current: { kind: "incomplete" } }],
      [2n, { current: { kind: "known", downloads: 0n } }],
      [3n, { current: { kind: "known", downloads: 25n } }],
    ] as const);
    const query = parseOverviewQuery({ mode: "growth", sort: "releaseDownloads" }, now).query;
    expect(selectOverviewRows(rows, query, undefined, undefined, growth).rows.map(({ id }) => id))
      .toEqual([3n, 2n, 1n, 4n]);
    expect(selectOverviewRows(rows, { ...query, dir: "asc" }, undefined, undefined, growth).rows.map(({ id }) => id))
      .toEqual([2n, 3n, 1n, 4n]);
  });

  it("sorts release downloads numerically and keeps unknown totals last", () => {
    const rows = [
      repository(1, "Unknown", 0n, 0n),
      repository(2, "No downloads", 0n, 0n),
      repository(3, "Published", 0n, 0n),
    ];
    const totals = new Map([[2n, { downloads: 0n }], [3n, { downloads: 20n }]]);
    const query = { ...base, sort: "releaseDownloads" } as const;
    expect(selectOverviewRows(rows, { ...query, dir: "desc" }, undefined, totals).rows.map(({ id }) => id))
      .toEqual([3n, 2n, 1n]);
    expect(selectOverviewRows(rows, { ...query, dir: "asc" }, undefined, totals).rows.map(({ id }) => id))
      .toEqual([2n, 3n, 1n]);
  });

  it("sorts signed growth and places missing history after known values in both directions", () => {
    const rows = [
      repository(1, "Unknown", 100n, 0n),
      repository(2, "Unchanged", 1n, 0n),
      repository(3, "Decline", 2n, 0n),
    ];
    const growth = new Map([
      [2n, { stars: 0n, forks: 2n }],
      [3n, { stars: -4n, forks: 1n }],
    ]);
    const query = { ...base, mode: "growth", sort: "stars" } as const;
    expect(selectOverviewRows(rows, { ...query, dir: "desc" }, growth).rows.map(({ id }) => id))
      .toEqual([2n, 3n, 1n]);
    expect(selectOverviewRows(rows, { ...query, dir: "asc" }, growth).rows.map(({ id }) => id))
      .toEqual([3n, 2n, 1n]);
  });

  it("sorts bigint totals in either direction and breaks ties by name and ID", () => {
    const rows = [
      repository(4, "Zebra", 9_007_199_254_740_992n, 0n),
      repository(2, "alpha", 9_007_199_254_740_993n, 2n),
      repository(3, "Alpha", 9_007_199_254_740_993n, 2n),
      repository(1, "Beta", 9_007_199_254_740_993n, 3n),
    ];
    const selectIds = (sort: "stars" | "forks", dir: "asc" | "desc") =>
      selectOverviewRows(rows, { ...base, sort, dir }).rows.map(({ id }) => id);
    expect(selectIds("stars", "desc")).toEqual([2n, 3n, 1n, 4n]);
    expect(selectIds("stars", "asc")).toEqual([4n, 2n, 3n, 1n]);
    expect(selectIds("forks", "desc")).toEqual([1n, 2n, 3n, 4n]);
    expect(selectIds("forks", "asc")).toEqual([4n, 2n, 3n, 1n]);
  });

  it("filters both flags before slicing pages and clamps out-of-range pages", () => {
    const rows = [
      ...Array.from({ length: 26 }, (_, index) =>
        repository(index + 1, `repo-${String(index).padStart(2, "0")}`, BigInt(index), 0n)),
      { ...repository(30, "fork-flag", 99n, 0n), isFork: true },
      { ...repository(31, "archived-flag", 99n, 0n), isArchived: true },
    ];
    expect(selectOverviewRows(rows, { ...base, hideForks: true }).total).toBe(27);
    expect(selectOverviewRows(rows, { ...base, hideArchived: true }).total).toBe(27);

    const query = { ...base, sort: "stars", dir: "desc", hideForks: true, hideArchived: true } as const;
    expect(selectOverviewRows(rows, query)).toMatchObject({ total: 26, pageCount: 2, start: 0 });
    expect(selectOverviewRows(rows, query).rows.map(({ id }) => id)).toEqual(
      Array.from({ length: 25 }, (_, index) => BigInt(26 - index)),
    );
    expect(selectOverviewRows(rows, { ...query, page: 9 })).toMatchObject({
      page: 2, start: 25, rows: [{ id: 1n }],
    });
  });
});
