import { latestCompletedDay, parseDateRange, trailingRange, type DateRange } from "../../lib/metrics/dates";
import { completeNpmTotal, npmGrowth } from "../../lib/metrics/npm";
import type { AccountNpmHistory } from "../packages/download-history";
import type { ReleaseGrowth } from "../../lib/metrics/releases";
import type { RepositoryCounts } from "../../lib/metrics/repository-counts";
import { accountPath } from "./login";

type QueryParams = Record<string, string | string[] | undefined>;
type Sort = "name" | "stars" | "forks" | "releaseDownloads" | "npmDownloads";

export type OverviewQuery = {
  mode: "totals" | "growth";
  sort: Sort;
  dir: "asc" | "desc";
  hideForks: boolean;
  hideArchived: boolean;
  compare: boolean;
  range: DateRange;
  page: number;
};

export function parseOverviewQuery(params: QueryParams, now = new Date()) {
  const latestDay = latestCompletedDay(now);
  const mode = params.mode === "growth" ? "growth" : "totals";
  const sort = params.sort === "stars" || params.sort === "forks" || params.sort === "releaseDownloads" || params.sort === "npmDownloads"
    ? params.sort
    : "name";
  const parsedPage = typeof params.page === "string" && /^[1-9]\d*$/.test(params.page)
    ? Number(params.page)
    : 1;
  const customRange = parseDateRange(params.from, params.to, latestDay);
  const dateError = (params.from !== undefined || params.to !== undefined) && !customRange;
  const query: OverviewQuery = {
    mode,
    sort,
    dir: sort === "name" || params.dir === "asc" ? "asc" : "desc",
    hideForks: params.hideForks === "1",
    hideArchived: params.hideArchived === "1",
    compare: params.compare === "1",
    range: customRange ?? trailingRange(28, latestDay),
    page: Number.isSafeInteger(parsedPage) ? parsedPage : 1,
  };
  return { query, dateError, latestDay };
}

export function overviewHref(login: string, query: OverviewQuery) {
  const { range, page, hideArchived, hideForks, compare, mode, sort, dir } = query;
  const params = new URLSearchParams({ from: range.from, to: range.to });
  if (mode === "growth") params.set("mode", mode);
  if (sort !== "name") {
    params.set("sort", sort);
    params.set("dir", dir);
  }
  if (hideForks) params.set("hideForks", "1");
  if (hideArchived) params.set("hideArchived", "1");
  if (compare) params.set("compare", "1");
  if (page > 1) params.set("page", String(page));
  return `${accountPath(login)}?${params}`;
}

const names = new Intl.Collator("en", { sensitivity: "base" });
const pageSize = 25;

type OverviewRow = {
  id: bigint;
  name: string;
  isFork: boolean;
  isArchived: boolean;
  latestStars: bigint;
  latestForks: bigint;
};

export function selectOverviewRows<T extends OverviewRow>(
  repositories: readonly T[],
  query: OverviewQuery,
  growth?: ReadonlyMap<bigint, RepositoryCounts> | null,
  releaseTotals?: ReadonlyMap<bigint, { downloads: bigint }> | null,
  releaseGrowth?: ReadonlyMap<bigint, { current: ReleaseGrowth }> | null,
  npmHistory?: ReadonlyMap<bigint, AccountNpmHistory> | null,
) {
  const { mode, sort, dir, hideForks, hideArchived } = query;

  function value(row: T, metric: Exclude<Sort, "name">) {
    if (metric === "npmDownloads") {
      const rowHistory = npmHistory?.get(row.id);
      if (!rowHistory) return undefined;
      return (mode === "totals"
        ? completeNpmTotal(rowHistory.current)
        : npmGrowth(rowHistory.current, rowHistory.previous)) ?? undefined;
    }
    if (metric === "releaseDownloads") {
      if (mode === "totals") return releaseTotals?.get(row.id)?.downloads;
      const change = releaseGrowth?.get(row.id)?.current;
      return change?.kind === "known" ? change.downloads : undefined;
    }
    if (mode === "growth") return growth?.get(row.id)?.[metric];
    return metric === "stars" ? row.latestStars : row.latestForks;
  }
  const sorted = repositories.filter((repo) =>
    (!hideForks || !repo.isFork) && (!hideArchived || !repo.isArchived)
  ).sort((a, b) => {
    if (sort !== "name") {
      const first = value(a, sort);
      const second = value(b, sort);
      if (first !== second) {
        if (first === undefined) return 1;
        if (second === undefined) return -1;
        return (first < second ? -1 : 1) * (dir === "asc" ? 1 : -1);
      }
    }
    return names.compare(a.name, b.name) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  });

  const pageCount = Math.max(1, Math.ceil(sorted.length / pageSize));
  const page = Math.min(query.page, pageCount);
  const start = (page - 1) * pageSize;
  return { rows: sorted.slice(start, start + pageSize), total: sorted.length, page, pageCount, start };
}
