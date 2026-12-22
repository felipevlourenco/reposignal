import { redirect } from "next/navigation";
import { Suspense } from "react";
import { parseOverviewQuery } from "@/features/accounts/overview-query";
import { ActivityPanel, ActivityPanelLoading } from "@/features/repositories/activity-panel";
import { RepositoryCounterTrends } from "@/features/repositories/counter-trends";
import { RepositoryReleaseDownloads } from "@/features/repositories/release-downloads";
import { repositoryPath, withRepositoryDates } from "@/features/repositories/navigation";
import { getPublicRepository } from "@/lib/server/github/repository";
import { previousRange } from "@/lib/metrics/dates";
import styles from "./repository.module.css";

export default async function RepositoryActivity({ params, searchParams }: PageProps<"/accounts/[login]/[repo]">) {
  const [{ login, repo }, rawQuery] = await Promise.all([params, searchParams]);
  const result = await getPublicRepository(login, repo);
  if (result.kind !== "ready") return null;

  const { repository } = result;
  const { query } = parseOverviewQuery(rawQuery);
  if (login !== repository.owner || repo !== repository.name) {
    redirect(withRepositoryDates(repositoryPath(repository.owner, repository.name), query));
  }

  const previous = query.compare ? previousRange(query.range) : null;

  return (
    <>
      <p className={styles.period}>
        Selected period (UTC) {query.range.from} to {query.range.to}
        {previous && <> · Previous period {previous.from} to {previous.to}</>}
        <span>Recent activity shows the latest updates across all dates.</span>
      </p>
      <Suspense fallback={<p role="status">Loading repository trends…</p>}>
        <RepositoryCounterTrends repositoryId={repository.id} range={query.range} compare={query.compare} />
      </Suspense>
      <Suspense fallback={<p role="status">Loading release downloads…</p>}>
        <RepositoryReleaseDownloads repository={repository} />
      </Suspense>
      <div className={styles.activity}>
        <Suspense fallback={<ActivityPanelLoading title="Recent issues" />}>
          <ActivityPanel repository={repository} kind="issue" />
        </Suspense>
        <Suspense fallback={<ActivityPanelLoading title="Recent pull requests" />}>
          <ActivityPanel repository={repository} kind="pull" />
        </Suspense>
      </div>
    </>
  );
}
