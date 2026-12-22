import Link from "next/link";
import { Suspense } from "react";
import { accountPath } from "@/features/accounts/login";
import { RepositoryBreadcrumb } from "@/features/repositories/repository-breadcrumb";
import { RetryRepository } from "@/features/repositories/retry-repository";
import type { RepositoryFailure } from "@/lib/server/github/repository";
import styles from "./repository.module.css";

const formatRetry = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium", timeStyle: "medium", timeZone: "UTC",
});

export function RepositoryUnavailable({ owner, repo, failure }: {
  owner: string;
  repo: string;
  failure: RepositoryFailure;
}) {
  const title = {
    "rate-limited": "GitHub API limit reached",
    restricted: "GitHub restricted access",
    unavailable: "GitHub is temporarily unavailable",
  }[failure.kind];

  return (
    <section className={`${styles.repository} ${styles.failure}`} aria-labelledby="repository-title">
      <p className={styles.repositoryName}>{owner}/{repo}</p>
      <h1 id="repository-title">{title}</h1>
      {failure.kind === "rate-limited" ? (
        <p>GitHub is temporarily limiting requests from RepoSignal. {failure.retryAt
          ? <>Reload this page after <time dateTime={failure.retryAt}>{formatRetry.format(new Date(failure.retryAt))} UTC</time>.</>
          : "Wait a few minutes, then reload this page."}
        </p>
      ) : failure.kind === "restricted" ? (
        <p>GitHub denied RepoSignal’s public request. Open the repository on GitHub to check its visibility or your access.</p>
      ) : (
        <p>RepoSignal couldn’t load the repository from GitHub. Try again in a moment or open it directly on GitHub.</p>
      )}
      <div className={styles.failureActions}>
        {failure.kind === "unavailable" && <RetryRepository />}
        <a href={`https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`}>Open on GitHub</a>
        <Suspense fallback={<Link href={accountPath(owner)}>Back to account</Link>}>
          <RepositoryBreadcrumb owner={owner} label="Back to account" />
        </Suspense>
      </div>
    </section>
  );
}
