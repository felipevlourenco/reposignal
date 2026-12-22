import Link from "next/link";
import styles from "./(dashboard)/dashboard.module.css";

export default function NotFound() {
  return (
    <main className={styles.main}>
      <section className={styles.intro}>
        <h1>Page not found</h1>
        <p>Check the GitHub username or organization and try again.</p>
        <p><Link href="/">Back to lookup</Link></p>
      </section>
    </main>
  );
}
