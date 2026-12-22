import { latestCompletedDay, parseDateRange, trailingRange, type DateRange } from "../../lib/metrics/dates";
import { accountPath } from "./login";

type QueryParams = Record<string, string | string[] | undefined>;
type Sort = "name" | "stars" | "forks";

export type OverviewQuery = {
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
  const sort = params.sort === "stars" || params.sort === "forks" ? params.sort : "name";
  const parsedPage = typeof params.page === "string" && /^[1-9]\d*$/.test(params.page)
    ? Number(params.page)
    : 1;
  const customRange = parseDateRange(params.from, params.to, latestDay);
  const dateError = (params.from !== undefined || params.to !== undefined) && !customRange;
  const query: OverviewQuery = {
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
  const { range, page, hideArchived, hideForks, compare, sort, dir } = query;
  const params = new URLSearchParams({ from: range.from, to: range.to });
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

export function selectOverviewRows<T extends OverviewRow>(repositories: readonly T[], query: OverviewQuery) {
  const { sort, dir, hideForks, hideArchived } = query;
  const metric = sort === "stars" ? "latestStars" : sort === "forks" ? "latestForks" : null;
  const sorted = repositories.filter((repo) =>
    (!hideForks || !repo.isFork) && (!hideArchived || !repo.isArchived)
  ).sort((a, b) => {
    if (metric && a[metric] !== b[metric]) {
      const byMetric = a[metric] < b[metric] ? -1 : 1;
      return dir === "asc" ? byMetric : -byMetric;
    }
    return names.compare(a.name, b.name) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  });

  const pageCount = Math.max(1, Math.ceil(sorted.length / pageSize));
  const page = Math.min(query.page, pageCount);
  const start = (page - 1) * pageSize;
  return { rows: sorted.slice(start, start + pageSize), total: sorted.length, page, pageCount, start };
}
