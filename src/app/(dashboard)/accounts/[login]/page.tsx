import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getPublicCatalog } from "@/features/accounts/catalog";
import { parseGitHubLogin } from "@/features/accounts/login";
import { overviewHref, parseOverviewQuery, selectOverviewRows } from "@/features/accounts/overview-query";
import { OverviewTable } from "@/features/accounts/overview-table";
import { SavedAccountForm } from "@/features/accounts/saved-account-form";
import { isAccountSaved } from "@/features/accounts/saved-accounts";
import { readAccountNpmHistory } from "@/features/packages/download-history";
import { readAccountGrowth, readCounterSnapshots } from "@/features/repositories/counter-snapshots";
import { readAccountReleaseGrowth } from "@/features/repositories/release-history";
import { readAccountReleaseTotals } from "@/features/repositories/release-inventory";
import { readBrowserToken } from "@/lib/server/sessions/browser";
import { previousRange } from "@/lib/metrics/dates";
import styles from "./overview.module.css";

const timestamp = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

export default async function AccountOverview({ params, searchParams }: PageProps<"/accounts/[login]">) {
  const [{ login }, rawQuery] = await Promise.all([params, searchParams]);
  const validLogin = parseGitHubLogin(login);
  if (!validLogin) notFound();
  const { query, dateError, latestDay } = parseOverviewQuery(rawQuery);

  const result = await getPublicCatalog(validLogin);
  if (result.kind === "missing") notFound();

  if (result.kind === "unavailable") {
    return (
      <section className={styles.overview} aria-labelledby="account-error">
        <h1 id="account-error">Couldn’t load @{validLogin}</h1>
        <p role="alert">
          {result.rateLimited
            ? "GitHub is temporarily limiting requests. Try again in a few minutes."
            : "RepoSignal couldn’t load this account’s public repositories from GitHub."}
        </p>
        <div className={styles.links}>
          <a href={overviewHref(validLogin, query)}>Try again</a>
          <Link href="/">Look up another account</Link>
        </div>
      </section>
    );
  }

  const { account, repositories, observedAt } = result.catalog;
  const previous = query.mode === "growth" && query.compare ? previousRange(query.range) : undefined;
  const token = await readBrowserToken();
  const [growth, releaseTotals, releaseGrowth, previousGrowth, npmHistory] = await Promise.all([
    query.mode === "growth" ? readAccountGrowth(account.id, query.range).catch(() => null) : undefined,
    query.mode === "totals" ? readAccountReleaseTotals(account.id).catch(() => null) : undefined,
    query.mode === "growth" ? readAccountReleaseGrowth(account.id, query.range, query.compare).catch(() => null) : undefined,
    previous ? readAccountGrowth(account.id, previous).catch(() => null) : undefined,
    readAccountNpmHistory(account.id, query.range, query.compare || query.mode === "growth", token).catch(() => null),
  ]);
  const selection = selectOverviewRows(repositories, query, growth, releaseTotals, releaseGrowth, npmHistory);
  if (account.login !== login || query.page !== selection.page) {
    redirect(overviewHref(account.login, { ...query, page: selection.page }));
  }

  const [saved, snapshots] = await Promise.all([
    isAccountSaved(token, account.id).catch(() => null),
    query.mode === "growth"
      ? readCounterSnapshots(selection.rows.map(({ id }) => id), { from: previous?.from ?? query.range.from, to: query.range.to }).catch(() => undefined)
      : undefined,
  ]);

  return (
    <section className={styles.overview} aria-labelledby="account-title">
      <Link href="/">Look up another account</Link>
      <header className={styles.identity}>
        <h1 id="account-title">{account.name || account.login}</h1>
        <p>
          <a href={account.profileUrl ?? `https://github.com/${account.login}`}>@{account.login}</a>
          {" · "}
          {account.kind === "org" ? "Organization" : "User"}
        </p>
      </header>

      <div className={styles.savedAction}>
        {saved === null ? <p role="status">Saved account status is unavailable.</p> : (
          <>
            {saved && <span role="status">Saved</span>}
            <SavedAccountForm
              key={saved ? "remove" : "save"}
              id={account.id.toString()}
              login={account.login}
              operation={saved ? "remove" : "save"}
            />
          </>
        )}
      </div>

      {result.stale && <p className={styles.warning} role="status">
        GitHub couldn’t refresh this catalog. Showing the last successful lookup.
      </p>}
      <p className={styles.timestamp}>
        Last checked <time dateTime={observedAt.toISOString()}>{timestamp.format(observedAt)} UTC</time>
      </p>

      <OverviewTable
        login={account.login}
        selection={selection}
        hasRepositories={repositories.length > 0}
        query={query}
        latestDay={latestDay}
        dateError={dateError}
        growth={growth}
        snapshots={snapshots}
        releaseTotals={releaseTotals}
        releaseGrowth={releaseGrowth}
        previousGrowth={previousGrowth}
        npmHistory={npmHistory}
      />
    </section>
  );
}
