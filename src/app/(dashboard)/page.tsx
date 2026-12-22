import styles from "./dashboard.module.css";

export default function HomePage() {
  return (
    <section className={styles.intro} aria-labelledby="home-title">
      <h1 id="home-title">Public repository analytics</h1>
      <p>Track adoption and activity across public GitHub repositories.</p>
    </section>
  );
}
