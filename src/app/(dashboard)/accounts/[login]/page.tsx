import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getPublicCatalog } from "@/features/accounts/catalog";
import { accountPath, parseGitHubLogin } from "@/features/accounts/login";
import { SavedAccountForm } from "@/features/accounts/saved-account-form";
import { isAccountSaved } from "@/features/accounts/saved-accounts";
import { readBrowserToken } from "@/lib/server/sessions/browser";
import styles from "./overview.module.css";

const pageSize = 25;
const numbers = new Intl.NumberFormat("en-US");
const timestamp = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});
const names = new Intl.Collator("en", { sensitivity: "base" });

export default async function AccountOverview({ params, searchParams }: PageProps<"/accounts/[login]">) {
  const [{ login }, { page: pageParam }] = await Promise.all([params, searchParams]);
  const validLogin = parseGitHubLogin(login);
  if (!validLogin) notFound();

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
          <a href={accountPath(validLogin)}>Try again</a>
          <Link href="/">Look up another account</Link>
        </div>
      </section>
    );
  }

  const { account, repositories, observedAt } = result.catalog;
  const sorted = repositories.toSorted((a, b) => names.compare(a.name, b.name));
  const pageCount = Math.max(1, Math.ceil(sorted.length / pageSize));
  const requested = typeof pageParam === "string" && /^[1-9]\d*$/.test(pageParam)
    ? Number(pageParam)
    : 1;
  const page = Math.min(requested, pageCount);
  if (account.login !== login || requested !== page) redirect(accountPath(account.login, page));

  const saved = await isAccountSaved(await readBrowserToken(), account.id).catch(() => null);
  const start = (page - 1) * pageSize;
  const rows = sorted.slice(start, start + pageSize);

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

      <h2 id="public-repositories">Public repositories</h2>
      {rows.length === 0 ? <p>This account has no public repositories.</p> : (
        <>
          <p>Showing {numbers.format(start + 1)}–{numbers.format(start + rows.length)} of {numbers.format(sorted.length)}</p>
          <div className={styles.tableRegion} role="region" aria-labelledby="public-repositories" tabIndex={0}>
            <table className={styles.table} aria-labelledby="public-repositories">
              <thead>
                <tr>
                  <th scope="col">Repository</th>
                  <th scope="col">Stars</th>
                  <th scope="col">Forks</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((repo) => (
                  <tr key={repo.id.toString()}>
                    <th scope="row">
                      <a href={repo.htmlUrl}>{repo.name}</a>
                      {repo.description && <span className={styles.description}>{repo.description}</span>}
                    </th>
                    <td>{numbers.format(repo.latestStars)}</td>
                    <td>{numbers.format(repo.latestForks)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {pageCount > 1 && <nav className={styles.links} aria-label="Repository pages">
            {page > 1 && <Link href={accountPath(account.login, page - 1)} prefetch={false}>Previous</Link>}
            <span>Page {page} of {pageCount}</span>
            {page < pageCount && <Link href={accountPath(account.login, page + 1)} prefetch={false}>Next</Link>}
          </nav>}
        </>
      )}
    </section>
  );
}
