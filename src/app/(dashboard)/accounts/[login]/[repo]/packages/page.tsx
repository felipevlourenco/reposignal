import Form from "next/form";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { DateRangeFields } from "@/components/ui/date-range-fields";
import { parseOverviewQuery } from "@/features/accounts/overview-query";
import { readPackageDownloads } from "@/features/packages/download-history";
import { listRepositoryPackages } from "@/features/packages/linked-packages";
import { LinkPackageForm, SyncPackageForm, UnlinkPackageForm } from "@/features/packages/package-forms";
import { NpmCoverageValue, PackageDownloads } from "@/features/packages/package-downloads";
import { repositoryPath, withRepositoryDates } from "@/features/repositories/navigation";
import { datePresets, previousRange, trailingRange } from "@/lib/metrics/dates";
import { npmBuckets, npmCoverage } from "@/lib/metrics/npm";
import { getPublicRepository } from "@/lib/server/github/repository";
import { readBrowserToken } from "@/lib/server/sessions/browser";
import styles from "@/features/packages/packages.module.css";

const formatSync = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium", timeStyle: "short", timeZone: "UTC",
});
const staleMs = 36 * 60 * 60_000;

function PackageSyncStatus({ lastSuccess, status, now }: {
  lastSuccess: Date | null;
  status: string | null;
  now: Date;
}) {
  const stale = lastSuccess && now.getTime() - lastSuccess.getTime() > staleMs;
  return (
    <span className={styles.status}>
      {status === "failed" && "Sync failed · "}
      {stale && "Stale · "}
      {lastSuccess
        ? <>Last synced <time dateTime={lastSuccess.toISOString()}>{formatSync.format(lastSuccess)} UTC</time></>
        : status === "failed" ? "No successful sync yet" : "Waiting for first sync"}
    </span>
  );
}

export default async function RepositoryPackages({
  params, searchParams,
}: PageProps<"/accounts/[login]/[repo]/packages">) {
  const [{ login, repo }, rawQuery] = await Promise.all([params, searchParams]);
  const result = await getPublicRepository(login, repo);
  if (result.kind !== "ready") return null;

  const { repository } = result;
  const { owner, name } = repository;
  const now = new Date();
  const { query, dateError, latestDay } = parseOverviewQuery(rawQuery, now);
  const path = `${repositoryPath(owner, name)}/packages`;
  const cadence = rawQuery.cadence === "weekly" ? "weekly" : "daily";
  const prior = query.compare ? previousRange(query.range) : undefined;
  const range = query.range;

  if (login !== owner || repo !== name) {
    const requested = typeof rawQuery.package === "string" ? rawQuery.package : undefined;
    redirect(packageHref(range, cadence, requested));
  }

  const links = await listRepositoryPackages(repository.id, await readBrowserToken()).catch(() => null);
  const active = links?.find(({ id }) => id === rawQuery.package) ?? links?.[0];
  const history = links?.length ? await readPackageDownloads(links.map(({ id }) => id), {
    from: prior?.from ?? range.from, to: range.to,
  }).catch(() => null) : null;
  const points = active ? history?.get(active.id) ?? [] : [];

  function packageHref(dates: typeof range, grouping: "daily" | "weekly", packageId?: string) {
    const url = withRepositoryDates(path, { range: dates, compare: query.compare });
    const extra = new URLSearchParams({ cadence: grouping });
    if (packageId) extra.set("package", packageId);
    return `${url}&${extra}`;
  }

  return (
    <section className={styles.packages} aria-labelledby="packages-title">
      <h2 id="packages-title">Linked npm packages</h2>
      <p>Package links are saved in this browser.</p>
      <LinkPackageForm owner={owner} repo={name} />
      {links === null ? (
        <p role="status">Linked packages are unavailable. Reload to try again.</p>
      ) : links.length === 0 ? (
        <p>No packages linked. Add a public package to start tracking it.</p>
      ) : (
        <>
          <ul className={styles.list}>
            {links.map(({ id, name: packageName, lastSuccess, status }) => (
              <li className={styles.row} key={id}>
                <div className={styles.info}>
                  <a href={`https://www.npmjs.com/package/${packageName}`}>{packageName}</a>
                  <PackageSyncStatus lastSuccess={lastSuccess} status={status} now={now} />
                  {history && <span>Selected period · <NpmCoverageValue coverage={npmCoverage(history.get(id) ?? [], range)} /></span>}
                </div>
                <div className={styles.actions}>
                  <SyncPackageForm owner={owner} repo={name} id={id} name={packageName} />
                  <UnlinkPackageForm owner={owner} repo={name} id={id} name={packageName} />
                </div>
              </li>
            ))}
          </ul>
          {active && <div className={styles.downloadControls}>
            <Form action={path} className={styles.filters} key={`${active.id}:${range.from}:${range.to}:${query.compare}`}>
              <input type="hidden" name="cadence" value={cadence} />
              <label className={styles.choose}>Package
                <select name="package" defaultValue={active.id}>
                  {links.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
                </select>
              </label>
              <DateRangeFields range={range} latestDay={latestDay} />
              <nav className={styles.actions} aria-label="Download date presets">
                {datePresets.map((days) => (
                  <Link prefetch={false} key={days} href={packageHref(trailingRange(days, latestDay), cadence, active.id)}>
                    Last {days} days
                  </Link>
                ))}
              </nav>
              {dateError && <p className={styles.error} role="alert">Choose up to 90 completed UTC days. Showing the last 28 days.</p>}
              <label><input type="checkbox" name="compare" value="1" defaultChecked={query.compare} /> Compare previous period</label>
              <div><Button type="submit" variant="secondary">Apply filters</Button></div>
              {prior && <p className={styles.status}>Previous period (UTC) {prior.from} to {prior.to}</p>}
            </Form>
            <nav className={styles.actions} aria-label="Download grouping">
              <Link prefetch={false} aria-current={cadence === "daily" ? "true" : undefined}
                href={packageHref(range, "daily", active.id)}>Daily</Link>
              <Link prefetch={false} aria-current={cadence === "weekly" ? "true" : undefined}
                href={packageHref(range, "weekly", active.id)}>Weekly</Link>
            </nav>
            {history ? <PackageDownloads name={active.name} cadence={cadence} current={npmCoverage(points, range)}
              previous={prior && npmCoverage(points, prior)} rows={npmBuckets(points, range, cadence, query.compare)}
            /> : <p role="status">npm download history is unavailable. Reload to try again.</p>}
          </div>}
        </>
      )}
    </section>
  );
}
