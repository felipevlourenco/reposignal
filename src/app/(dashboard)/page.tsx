import { sql } from "drizzle-orm";
import { connection } from "next/server";
import { Suspense } from "react";
import { getDatabase } from "@/lib/server/db/client";
import styles from "./dashboard.module.css";

const databaseLabels = {
  checking: "Checking connection",
  connected: "Connected",
  unconfigured: "Not configured",
  unavailable: "Unavailable",
};

function DatabaseStatusLabel({ state }: { state: keyof typeof databaseLabels }) {
  return (
    <div className={styles.databaseStatus} role="status">
      <span className={styles.databaseLabel}>Database</span>
      <span className={styles.databaseValue} data-state={state}>
        {databaseLabels[state]}
      </span>
    </div>
  );
}

async function DatabaseStatus() {
  await connection();

  if (!process.env.DATABASE_URL) {
    return <DatabaseStatusLabel state="unconfigured" />;
  }

  let state: "connected" | "unavailable";
  try {
    await getDatabase().execute(sql`select 1`);
    state = "connected";
  } catch {
    state = "unavailable";
  }

  return <DatabaseStatusLabel state={state} />;
}

export default function HomePage() {
  return (
    <section className={styles.intro} aria-labelledby="home-title">
      <h1 id="home-title">Public repository analytics</h1>
      <p>Track adoption and activity across public GitHub repositories.</p>
      <Suspense fallback={<DatabaseStatusLabel state="checking" />}>
        <DatabaseStatus />
      </Suspense>
    </section>
  );
}
