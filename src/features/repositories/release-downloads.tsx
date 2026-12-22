import { ReleaseBars } from "../../components/charts/release-bars";
import type { PublicRepository } from "../../lib/server/github/repository";
import { getLatestReleaseInventory } from "./release-inventory";
import styles from "./release-downloads.module.css";

const numbers = new Intl.NumberFormat("en-US");
const timestamp = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium", timeStyle: "short", timeZone: "UTC",
});

export async function RepositoryReleaseDownloads({ repository }: { repository: PublicRepository }) {
  const inventory = await getLatestReleaseInventory(repository).catch(() => null);
  const versions = inventory?.versions ?? [];
  const filesPresent = versions.some(({ files }) => files.length > 0);
  const chartVersions = versions.slice(0, 8);

  return (
    <section className={styles.panel} aria-labelledby="release-downloads">
      <h2 id="release-downloads">Release downloads</h2>
      {!inventory ? <p role="status">Release downloads are unavailable. Reload to try again.</p> : (
        <>
          <p className={styles.total}>{numbers.format(inventory.downloads)} uploaded asset downloads</p>
          <p className={styles.meta}>
            Latest snapshot · <time dateTime={inventory.observedAt.toISOString()}>{timestamp.format(inventory.observedAt)} UTC</time>
          </p>
          {filesPresent ? (
            <>
              <p className={styles.meta}>Downloads for the latest {chartVersions.length} versions.</p>
              <ReleaseBars versions={chartVersions.map(({ tag, downloads, publishedAt }) => ({
                tag, downloads: downloads.toString(), publishedDay: publishedAt.toISOString().slice(0, 10),
              }))} />
            </>
          ) : <p>{versions.length === 0 ? "No published releases." : "No uploaded release assets."}</p>}
          {versions.length > 0 && (
            <div className={styles.versions}>
              {versions.map(({ id, tag, publishedAt, isPrerelease, htmlUrl, downloads, files }) => (
                <details key={id.toString()}>
                  <summary>
                    <span className={styles.version}>{tag}</span>
                    {isPrerelease && <span className={styles.meta}> · Prerelease</span>}
                    <span className={styles.versionCount}> · {numbers.format(downloads)} downloads</span>
                  </summary>
                  <div className={styles.detail}>
                    <p className={styles.meta}>
                      Published <time dateTime={publishedAt.toISOString()}>{publishedAt.toISOString().slice(0, 10)} UTC</time>
                      {" · "}<a href={htmlUrl}>View release on GitHub</a>
                    </p>
                    {files.length ? (
                      <table aria-label={`Uploaded files for ${tag}`}>
                        <thead><tr><th scope="col">File</th><th scope="col">Downloads</th></tr></thead>
                        <tbody>{files.map(({ id, filename, downloads }) => (
                          <tr key={id.toString()}><th scope="row">{filename}</th><td>{numbers.format(downloads)}</td></tr>
                        ))}</tbody>
                      </table>
                    ) : <p>No uploaded files.</p>}
                  </div>
                </details>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}
