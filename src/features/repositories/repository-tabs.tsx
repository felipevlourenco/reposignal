"use client";

import Link from "next/link";
import { useSearchParams, useSelectedLayoutSegment } from "next/navigation";
import { parseOverviewQuery } from "../accounts/overview-query";
import { repositoryPath, withRepositoryDates } from "./navigation";
import styles from "./repository-tabs.module.css";

export function RepositoryTabs({ owner, repo }: { owner: string; repo: string }) {
  const segment = useSelectedLayoutSegment();
  const search = useSearchParams();
  const { query } = parseOverviewQuery(Object.fromEntries(search));
  const path = repositoryPath(owner, repo);

  return (
    <nav className={styles.tabs} aria-label="Repository sections">
      <Link href={withRepositoryDates(path, query)} prefetch={false}
        aria-current={segment === null ? "page" : undefined}>Activity</Link>
      <Link href={withRepositoryDates(`${path}/packages`, query)} prefetch={false}
        aria-current={segment === "packages" ? "page" : undefined}>Packages</Link>
    </nav>
  );
}
