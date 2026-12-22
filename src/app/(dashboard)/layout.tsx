import Link from "next/link";
import type { ReactNode } from "react";
import styles from "./dashboard.module.css";

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <a className={styles.skipLink} href="#main-content">
        Skip to content
      </a>
      <header className={styles.header}>
        <div className={styles.container}>
          <Link className={styles.wordmark} href="/">
            RepoSignal
          </Link>
          <nav className={styles.navigation} aria-label="Main navigation">
            <Link href="/">Lookup</Link>
            <Link href="/#saved">Saved accounts</Link>
          </nav>
        </div>
      </header>
      <main className={styles.main} id="main-content" tabIndex={-1}>
        {children}
      </main>
    </>
  );
}
