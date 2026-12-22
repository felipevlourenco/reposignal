import Link from "next/link";
import { readBrowserToken } from "../../lib/server/sessions/browser";
import { accountPath } from "./login";
import { SavedAccountForm } from "./saved-account-form";
import { listSavedAccounts } from "./saved-accounts";
import styles from "./saved-accounts.module.css";

export async function SavedAccountsList() {
  const accounts = await listSavedAccounts(await readBrowserToken()).catch(() => null);

  return (
    <section className={styles.section} aria-labelledby="saved">
      <h2 id="saved">Saved accounts</h2>
      {!accounts ? (
        <p role="status">Saved accounts are unavailable. Reload the page to try again.</p>
      ) : accounts.length === 0 ? (
        <p>No saved accounts yet. Save an account from its overview to return to it here.</p>
      ) : (
        <ul className={styles.list}>
          {accounts.map((account) => (
            <li className={styles.row} key={account.id.toString()}>
              <div className={styles.identity}>
                <Link prefetch={false} href={accountPath(account.login)}>{account.name || account.login}</Link>
                <span className={styles.details}>
                  @{account.login} · {account.kind === "org" ? "Organization" : "User"}
                </span>
              </div>
              <SavedAccountForm id={account.id.toString()} login={account.login} operation="remove" />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
