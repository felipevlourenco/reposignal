"use client";

import { useActionState } from "react";
import { Button } from "../../components/ui/button";
import { changeSavedAccount } from "./actions";
import styles from "./saved-accounts.module.css";

export function SavedAccountForm({
  id,
  login,
  operation,
}: {
  id: string;
  login: string;
  operation: "save" | "remove";
}) {
  const [state, action, pending] = useActionState(
    changeSavedAccount.bind(null, operation, id),
    { error: null },
  );
  const remove = operation === "remove";
  const label = remove ? "Remove" : "Save account";

  return (
    <form className={styles.form} action={action}>
      <Button
        type="submit"
        variant={remove ? "quiet" : "secondary"}
        aria-label={`${label} @${login}`}
        disabled={pending}
      >
        {pending ? (remove ? "Removing…" : "Saving…") : label}
      </Button>
      {state.error && <p className={styles.error} role="alert">{state.error}</p>}
    </form>
  );
}
