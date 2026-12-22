import Form from "next/form";
import Link from "next/link";
import { CounterLine } from "../../components/charts/counter-line";
import { Button } from "../../components/ui/button";
import { DateRangeFields } from "../../components/ui/date-range-fields";
import { comparisonDelta } from "../../lib/metrics/comparison";
import { datePresets, previousRange, trailingRange, type DateRange } from "../../lib/metrics/dates";
import { npmGrowth } from "../../lib/metrics/npm";
import { dailyCounterChanges, formatCounterChange, type CounterSnapshot, type RepositoryCounts } from "../../lib/metrics/repository-counts";
import type { ReleaseGrowth } from "../../lib/metrics/releases";
import type { PublicCatalog } from "../../lib/server/github/public";
import type { AccountNpmHistory } from "../packages/download-history";
import { NpmCoverageValue } from "../packages/package-downloads";
import type { ReleaseGrowthPeriods } from "../repositories/release-history";
import type { ReleaseTotal } from "../repositories/release-inventory";
import { repositoryPath, withRepositoryDates } from "../repositories/navigation";
import { accountPath } from "./login";
import { overviewHref, type selectOverviewRows, type OverviewQuery } from "./overview-query";
import styles from "./overview-table.module.css";

const numbers = new Intl.NumberFormat("en-US");
const sortColumns = [
  { key: "stars", label: "Stars" },
  { key: "forks", label: "Forks" },
  { key: "releaseDownloads", label: "Release downloads" },
  { key: "npmDownloads", label: "npm downloads" },
] as const;

export function OverviewTable({
  login,
  selection,
  hasRepositories,
  query,
  latestDay,
  dateError,
  growth,
  snapshots,
  releaseTotals,
  releaseGrowth,
  previousGrowth,
  npmHistory,
}: {
  login: string;
  selection: ReturnType<typeof selectOverviewRows<PublicCatalog["repositories"][number]>>;
  hasRepositories: boolean;
  query: OverviewQuery;
  latestDay: string;
  dateError: boolean;
  growth?: Map<bigint, RepositoryCounts> | null;
  snapshots?: Map<bigint, CounterSnapshot[]>;
  releaseTotals?: Map<bigint, ReleaseTotal> | null;
  releaseGrowth?: Map<bigint, ReleaseGrowthPeriods> | null;
  previousGrowth?: Map<bigint, RepositoryCounts> | null;
  npmHistory: Map<bigint, AccountNpmHistory> | null;
}) {
  const { rows, total, page, pageCount, start } = selection;
  const previous = query.compare ? previousRange(query.range) : null;

  return (
    <section aria-labelledby="public-repositories">
      <h2 id="public-repositories">Public repositories</h2>
      <nav className={styles.options} aria-label="Metric mode">
        {(["totals", "growth"] as const).map((mode) => (
          <Link key={mode} href={overviewHref(login, { ...query, mode, page: 1 })}
            aria-current={query.mode === mode ? "true" : undefined} prefetch={false}
          >
            {mode === "totals" ? "Totals" : "Growth"}
          </Link>
        ))}
      </nav>
      <Form action={accountPath(login)} className={styles.controls}
        key={`${query.mode}:${query.range.from}:${query.range.to}:${query.hideForks}:${query.hideArchived}:${query.compare}:${dateError}`}
      >
        {query.mode === "growth" && <input type="hidden" name="mode" value="growth" />}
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
      <p className={styles.caption}>{query.mode === "growth"
        ? "Net change uses the snapshot before the start date and the snapshot on the end date."
        : "Stars, forks, and release downloads show the latest totals. npm downloads use the selected dates."}</p>
      {growth === null && <p className={styles.error} role="status">Star and fork history is unavailable. Reload to try again.</p>}
      {releaseGrowth === null && <p className={styles.error} role="status">Release history is unavailable. Reload to try again.</p>}
      {query.mode === "growth" && previous && <p className={styles.caption}>
        Star sparklines show the current period as a solid line and the previous period as a dashed line.
      </p>}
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
                          {label}{query.mode === "growth" && " change"} <span aria-hidden="true">{active ? (query.dir === "asc" ? "↑" : "↓") : "↕"}</span>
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
                    {query.mode === "growth" ? (
                      <GrowthCells
                        delta={growth?.get(repo.id)}
                        snapshots={snapshots?.get(repo.id)}
                        unavailable={growth === null}
                        previousUnavailable={previousGrowth === null}
                        range={query.range}
                        previousRange={previous ?? undefined}
                        previousDelta={previousGrowth?.get(repo.id)}
                        release={releaseGrowth?.get(repo.id)}
                        releaseUnavailable={releaseGrowth === null}
                      />
                    ) : (
                      <>
                        <td>{numbers.format(repo.latestStars)}</td>
                        <td>{numbers.format(repo.latestForks)}</td>
                        <td>
                          <ReleaseTotalCell value={releaseTotals?.get(repo.id)} unavailable={releaseTotals === null} />
                        </td>
                      </>
                    )}
                    <td>
                      <NpmTotalCell history={npmHistory?.get(repo.id)} unavailable={npmHistory === null} query={query} />
                    </td>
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

function GrowthValue({ value, unavailable, incomplete }: {
  value?: bigint;
  unavailable?: boolean;
  incomplete?: boolean;
}) {
  if (value !== undefined) return formatCounterChange(value);
  if (unavailable) return "Unavailable";
  return incomplete ? "Incomplete history" : "No history";
}

function PeriodComparison({ current, previous, unavailable, incomplete }: {
  current?: bigint;
  previous?: bigint;
  unavailable?: boolean;
  incomplete?: boolean;
}) {
  const change = comparisonDelta(current ?? null, previous ?? null);
  return (
    <div className={styles.description}>
      <div>Previous: <GrowthValue value={previous} unavailable={unavailable} incomplete={incomplete} /></div>
      {change !== null && <div>vs. previous: {formatCounterChange(change)}</div>}
    </div>
  );
}

function releaseChangeValue(change: ReleaseGrowth | undefined) {
  return change?.kind === "known" ? change.downloads : undefined;
}

function starPoints(snapshots: CounterSnapshot[], range: DateRange) {
  return dailyCounterChanges(snapshots, range).map(({ day, delta }) => ({
    day, value: delta?.stars.toString() ?? null,
  }));
}

function GrowthCells({ delta, snapshots, range, unavailable, previousUnavailable, previousRange,
  previousDelta, release, releaseUnavailable }: {
  delta?: RepositoryCounts;
  snapshots?: CounterSnapshot[];
  range: DateRange;
  unavailable: boolean;
  previousUnavailable: boolean;
  previousRange?: DateRange;
  previousDelta?: RepositoryCounts;
  release?: ReleaseGrowthPeriods;
  releaseUnavailable: boolean;
}) {
  const points = snapshots ? starPoints(snapshots, range) : [];
  const priorPoints = previousRange && snapshots && starPoints(snapshots, previousRange);
  const observed = points.filter(({ value }) => value !== null).length;
  const priorObserved = priorPoints?.filter(({ value }) => value !== null).length ?? 0;
  const downloads = releaseChangeValue(release?.current);

  return (
    <>
      <td>
        <GrowthValue value={delta?.stars} unavailable={unavailable} />
        {previousRange && <PeriodComparison current={delta?.stars} previous={previousDelta?.stars} unavailable={previousUnavailable} />}
        {observed + priorObserved > 0 && <CounterLine points={points} previous={priorPoints} metric="stars" compact
          summary={`Daily net star change. Observed ${observed} of ${points.length} days.${priorPoints
            ? ` Previous period: ${priorObserved} of ${priorPoints.length} days.` : ""}`}
        />}
      </td>
      <td>
        <GrowthValue value={delta?.forks} unavailable={unavailable} />
        {previousRange && <PeriodComparison current={delta?.forks} previous={previousDelta?.forks} unavailable={previousUnavailable} />}
      </td>
      <td>
        <GrowthValue value={downloads} unavailable={releaseUnavailable} incomplete={release?.current.kind === "incomplete"} />
        {previousRange && <PeriodComparison current={downloads} previous={releaseChangeValue(release?.previous)}
          unavailable={releaseUnavailable} incomplete={release?.previous?.kind === "incomplete"}
        />}
      </td>
    </>
  );
}

function ReleaseTotalCell({ value, unavailable }: { value?: ReleaseTotal; unavailable: boolean }) {
  if (!value) return unavailable ? "Unavailable" : "Not collected";
  const day = value.observedAt.toISOString().slice(0, 10);

  return (
    <>
      {numbers.format(value.downloads)}
      <time className={styles.description} dateTime={value.observedAt.toISOString()}>{day} UTC</time>
    </>
  );
}

function NpmTotalCell({ history, unavailable, query }: {
  history?: AccountNpmHistory;
  unavailable: boolean;
  query: OverviewQuery;
}) {
  if (unavailable) return "Unavailable";
  if (!history) return "No packages linked";
  const { current, previous } = history;
  const change = npmGrowth(current, previous);
  return (
    <>
      {query.mode === "totals"
        ? <NpmCoverageValue coverage={current} unit="package-days" />
        : change !== null ? formatCounterChange(change) : current.downloads === null && previous?.downloads == null
          ? "No history" : "Incomplete history"}
      {query.compare && previous && (
        <div className={styles.description}>
          {query.mode === "growth" && <div>Current: <NpmCoverageValue coverage={current} unit="package-days" /></div>}
          Previous: <NpmCoverageValue coverage={previous} unit="package-days" />
        </div>
      )}
    </>
  );
}
