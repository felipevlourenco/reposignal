import { sql } from "drizzle-orm";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { accountPath, parseGitHubLogin } from "@/features/accounts/login";
import { SavedAccountsList } from "@/features/accounts/saved-accounts-list";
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

export default async function HomePage({ searchParams }: PageProps<"/">) {
  const { login } = await searchParams;
  const entry = typeof login === "string" ? login : "";
  const validLogin = parseGitHubLogin(entry);
  if (validLogin) redirect(accountPath(validLogin));

  const error = login === undefined
    ? undefined
    : "Enter a GitHub username or organization, such as felipevlourenco.";

  return (
    <>
      <section className={styles.intro} aria-labelledby="home-title">
        <h1 id="home-title">Public repository analytics</h1>
        <p>Track adoption and activity across public GitHub repositories.</p>
        <form className={styles.lookupForm} action="/" method="get">
          <Input
            id="github-login"
            name="login"
            label="GitHub username or organization"
            placeholder="felipevlourenco"
            defaultValue={entry}
            autoCapitalize="none"
            spellCheck={false}
            required
            error={error}
          />
          <Button type="submit">Look up</Button>
        </form>
        <Suspense fallback={<DatabaseStatusLabel state="checking" />}>
          <DatabaseStatus />
        </Suspense>
      </section>
      <Suspense fallback={<p role="status">Loading saved accounts…</p>}>
        <SavedAccountsList />
      </Suspense>
    </>
  );
}
