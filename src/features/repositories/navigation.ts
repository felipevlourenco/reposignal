import { accountPath } from "../accounts/login";
import type { DateRange } from "../../lib/metrics/dates";

export function parseRepositoryName(value: string) {
  return /^[a-z\d_.-]{1,100}$/i.test(value) && value !== "." && value !== ".." ? value : null;
}

export function repositoryPath(login: string, name: string) {
  return `${accountPath(login)}/${encodeURIComponent(name)}`;
}

export function withRepositoryDates(path: string, query: { range: DateRange; compare: boolean }) {
  const params = new URLSearchParams({ from: query.range.from, to: query.range.to });
  if (query.compare) params.set("compare", "1");
  return `${path}?${params}`;
}
