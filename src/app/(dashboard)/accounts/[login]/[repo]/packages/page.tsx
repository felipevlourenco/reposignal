import { redirect } from "next/navigation";
import { parseOverviewQuery } from "@/features/accounts/overview-query";
import { listRepositoryPackages } from "@/features/packages/linked-packages";
import { LinkPackageForm, UnlinkPackageForm } from "@/features/packages/package-forms";
import { repositoryPath, withRepositoryDates } from "@/features/repositories/navigation";
import { getPublicRepository } from "@/lib/server/github/repository";
import { readBrowserToken } from "@/lib/server/sessions/browser";
import styles from "@/features/packages/packages.module.css";

const formatSync = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium", timeStyle: "short", timeZone: "UTC",
});

export default async function RepositoryPackages({
  params, searchParams,
}: PageProps<"/accounts/[login]/[repo]/packages">) {
  const [{ login, repo }, rawQuery] = await Promise.all([params, searchParams]);
  const result = await getPublicRepository(login, repo);
  if (result.kind !== "ready") return null;

  const { repository } = result;
  const { owner, name } = repository;
  const { query } = parseOverviewQuery(rawQuery);
  if (login !== owner || repo !== name) {
    redirect(withRepositoryDates(`${repositoryPath(owner, name)}/packages`, query));
  }

  const links = await listRepositoryPackages(repository.id, await readBrowserToken()).catch(() => null);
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
        <ul className={styles.list}>
          {links.map(({ id, name: packageName, lastSuccess }) => (
            <li className={styles.row} key={id}>
              <div className={styles.info}>
                <a href={`https://www.npmjs.com/package/${packageName}`}>{packageName}</a>
                <span className={styles.status}>{lastSuccess
                  ? <>Last synced <time dateTime={lastSuccess.toISOString()}>{formatSync.format(lastSuccess)} UTC</time></>
                  : "Waiting for first sync"}</span>
              </div>
              <UnlinkPackageForm owner={owner} repo={name} id={id} name={packageName} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
