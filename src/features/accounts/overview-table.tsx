import Form from "next/form";
import Link from "next/link";
import { Button } from "../../components/ui/button";
import { DateRangeFields } from "../../components/ui/date-range-fields";
import { datePresets, previousRange, trailingRange } from "../../lib/metrics/dates";
import type { PublicCatalog } from "../../lib/server/github/public";
import { repositoryPath, withRepositoryDates } from "../repositories/navigation";
import { accountPath } from "./login";
import { overviewHref, type selectOverviewRows, type OverviewQuery } from "./overview-query";
import styles from "./overview-table.module.css";

const numbers = new Intl.NumberFormat("en-US");
const sortColumns = [
  { key: "stars", label: "Stars" },
  { key: "forks", label: "Forks" },
] as const;

export function OverviewTable({
  login,
  selection,
  hasRepositories,
  query,
  latestDay,
  dateError,
}: {
  login: string;
  selection: ReturnType<typeof selectOverviewRows<PublicCatalog["repositories"][number]>>;
  hasRepositories: boolean;
  query: OverviewQuery;
  latestDay: string;
  dateError: boolean;
}) {
  const { rows, total, page, pageCount, start } = selection;
  const previous = query.compare ? previousRange(query.range) : null;

  return (
    <section aria-labelledby="public-repositories">
      <h2 id="public-repositories">Public repositories</h2>
      <Form action={accountPath(login)} className={styles.controls}
        key={`${query.range.from}:${query.range.to}:${query.hideForks}:${query.hideArchived}:${query.compare}:${dateError}`}
      >
        <input type="hidden" name="sort" value={query.sort} />
        <input type="hidden" name="dir" value={query.dir} />
        <DateRangeFields range={query.range} latestDay={latestDay} />
        <nav className={styles.options} aria-label="Date presets">
          {datePresets.map((days) => {
            const range = trailingRange(days, latestDay);
            const selected = query.range.from === range.from && query.range.to === range.to;
            return (
              <Link key={days} href={overviewHref(login, { ...query, range, page: 1 })}
                aria-current={selected ? "true" : undefined} prefetch={false}
              >
                Last {days} days
              </Link>
            );
          })}
        </nav>
        {dateError && <p className={styles.error} role="alert">
          Choose up to 90 completed UTC days with the start on or before the end. Showing the last 28 days.
        </p>}
        <div className={styles.options}>
          <label><input type="checkbox" name="hideForks" value="1" defaultChecked={query.hideForks} /> Hide forks</label>
          <label><input type="checkbox" name="hideArchived" value="1" defaultChecked={query.hideArchived} /> Hide archived</label>
          <label><input type="checkbox" name="compare" value="1" defaultChecked={query.compare} /> Compare previous period</label>
        </div>
        <div><Button type="submit" variant="secondary">Apply filters</Button></div>
        {previous && <p>Previous period (UTC) {previous.from} to {previous.to}</p>}
      </Form>
      <p className={styles.caption}>Stars and forks show the latest totals. Date controls are ready for historical metrics.</p>
      {rows.length === 0 ? (
        !hasRepositories ? <p>This account has no public repositories.</p> : (
          <p>
            No repositories match these filters.{" "}
            <Link href={overviewHref(login, { ...query, hideForks: false, hideArchived: false, page: 1 })}>
              Clear filters
            </Link>
          </p>
        )
      ) : (
        <>
          <p>Showing {numbers.format(start + 1)}–{numbers.format(start + rows.length)} of {numbers.format(total)}</p>
          <div className={styles.tableRegion} role="region" aria-labelledby="public-repositories" tabIndex={0}>
            <table className={styles.table} aria-labelledby="public-repositories">
              <thead>
                <tr>
                  <th scope="col">Repository</th>
                  {sortColumns.map(({ key, label }) => {
                    const active = query.sort === key;
                    const nextDir = active && query.dir === "desc" ? "asc" : "desc";
                    return (
                      <th key={key} scope="col" aria-sort={active
                        ? query.dir === "asc" ? "ascending" : "descending"
                        : undefined}
                      >
                        <Link className={styles.sort} prefetch={false}
                          aria-label={`Sort by ${label}, ${nextDir === "asc" ? "ascending" : "descending"}`}
                          href={overviewHref(login, { ...query, sort: key, dir: nextDir, page: 1 })}
                        >
                          {label} <span aria-hidden="true">{active ? (query.dir === "asc" ? "↑" : "↓") : "↕"}</span>
                        </Link>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {rows.map((repo) => (
                  <tr key={repo.id.toString()}>
                    <th scope="row">
                      <Link href={withRepositoryDates(repositoryPath(login, repo.name), query)} prefetch={false}>
                        {repo.name}
                      </Link>
                      {(repo.isFork || repo.isArchived) && (
                        <span className={styles.repoFlags}>
                          {repo.isFork && <span>Fork</span>}
                          {repo.isArchived && <span>Archived</span>}
                        </span>
                      )}
                      {repo.description && <span className={styles.description}>{repo.description}</span>}
                    </th>
                    <td>{numbers.format(repo.latestStars)}</td>
                    <td>{numbers.format(repo.latestForks)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {pageCount > 1 && <nav className={styles.options} aria-label="Repository pages">
            {page > 1 && <Link href={overviewHref(login, { ...query, page: page - 1 })} prefetch={false}>Previous</Link>}
            <span>Page {page} of {pageCount}</span>
            {page < pageCount && <Link href={overviewHref(login, { ...query, page: page + 1 })} prefetch={false}>Next</Link>}
          </nav>}
        </>
      )}
    </section>
  );
}
