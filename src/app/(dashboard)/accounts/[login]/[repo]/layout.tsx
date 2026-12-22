import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { accountPath } from "@/features/accounts/login";
import { RepositoryBreadcrumb } from "@/features/repositories/repository-breadcrumb";
import { RepositoryTabs } from "@/features/repositories/repository-tabs";
import { getPublicRepository } from "@/lib/server/github/repository";
import { RepositoryUnavailable } from "./repository-unavailable";
import styles from "./repository.module.css";

export default async function RepositoryLayout({ children, params }: LayoutProps<"/accounts/[login]/[repo]">) {
  const { login, repo } = await params;
  const result = await getPublicRepository(login, repo);
  if (result.kind === "missing") notFound();

  if (result.kind !== "ready") {
    return <RepositoryUnavailable owner={login} repo={repo} failure={result} />;
  }

  const { repository } = result;
  return (
    <section className={styles.repository} aria-labelledby="repository-title">
      <nav className={styles.breadcrumb} aria-label="Breadcrumb">
        <Suspense fallback={<Link href={accountPath(repository.owner)}>{repository.owner}</Link>}>
          <RepositoryBreadcrumb owner={repository.owner} />
        </Suspense>
        <span aria-hidden="true">/</span>
        <span aria-current="page">{repository.name}</span>
      </nav>
      <header>
        <h1 id="repository-title">{repository.name}</h1>
        {repository.description && <p>{repository.description}</p>}
        <a href={repository.url}>View on GitHub</a>
      </header>
      <Suspense>
        <RepositoryTabs owner={repository.owner} repo={repository.name} />
      </Suspense>
      {children}
    </section>
  );
}
