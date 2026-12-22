import type { PublicRepository } from "../../lib/server/github/repository";
import type { ActivityKind } from "./activity-types";
import { getRecentActivity } from "./recent-activity";
import styles from "./activity-panel.module.css";

const format = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

export function ActivityPanelLoading({ title }: { title: string }) {
  return (
    <section className={styles.panel}>
      <h2>{title}</h2>
      <p role="status">Loading recent activity…</p>
    </section>
  );
}

export async function ActivityPanel({ repository, kind }: {
  repository: PublicRepository;
  kind: ActivityKind;
}) {
  const activity = await getRecentActivity(repository, kind);
  const title = kind === "issue" ? "Recent issues" : "Recent pull requests";
  const label = kind === "issue" ? "issues" : "pull requests";

  return (
    <section className={styles.panel} aria-labelledby={`activity-${kind}`}>
      <h2 id={`activity-${kind}`}>{title}</h2>
      {activity.kind === "unavailable" ? (
        <p role="status">GitHub couldn’t load {label}. Reload to try again.</p>
      ) : (
        <>
          {activity.stale && <p className={styles.warning} role="status">
            GitHub couldn’t refresh {label}. Showing the last successful check.
          </p>}
          {activity.items.length > 0 ? (
            <ul className={styles.list}>
              {activity.items.map((item) => (
                <li key={item.number}>
                  <a href={item.url}>{item.title}</a>
                  <span className={styles.meta}>
                    #{item.number} · <span className={styles.state}>{item.state}</span> · Updated{" "}
                    <time dateTime={item.updatedAt}>{format.format(new Date(item.updatedAt))} UTC</time>
                  </span>
                </li>
              ))}
            </ul>
          ) : <p>{kind === "issue" && !repository.issuesEnabled
            ? "Issues are disabled on GitHub."
            : `No recent ${label}.`}</p>}
          <p className={styles.meta}>
            Last checked <time dateTime={activity.observedAt.toISOString()}>{format.format(activity.observedAt)} UTC</time>
          </p>
        </>
      )}
    </section>
  );
}
