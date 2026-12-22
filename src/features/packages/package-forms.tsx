"use client";

import { useActionState } from "react";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { linkRepositoryPackage, syncRepositoryPackage, unlinkRepositoryPackage } from "./actions";
import styles from "./packages.module.css";

export function LinkPackageForm({ owner, repo }: { owner: string; repo: string }) {
  const [state, action, pending] = useActionState(
    linkRepositoryPackage.bind(null, owner, repo),
    { error: null, input: "" },
  );

  return (
    <form className={styles.form} action={action}>
      <Input
        id="npm-package"
        label="Public npm package"
        name="package"
        defaultValue={state.input}
        error={state.error ?? undefined}
        autoCapitalize="none"
        spellCheck={false}
        maxLength={214}
        required
      />
      <Button type="submit" disabled={pending}>{pending ? "Linking…" : "Link package"}</Button>
      <span className={styles.srOnly} role="status">{state.error}</span>
    </form>
  );
}

export function UnlinkPackageForm({ owner, repo, id, name }: {
  owner: string;
  repo: string;
  id: string;
  name: string;
}) {
  const [state, action, pending] = useActionState(
    unlinkRepositoryPackage.bind(null, owner, repo, id),
    { error: null },
  );

  return (
    <form className={styles.unlink} action={action}>
      <Button type="submit" variant="quiet" aria-label={`Unlink ${name}`} disabled={pending}>
        {pending ? "Unlinking…" : "Unlink"}
      </Button>
      {state.error && <p className={styles.error} role="alert">{state.error}</p>}
    </form>
  );
}

export function SyncPackageForm({ owner, repo, id, name }: {
  owner: string; repo: string; id: string; name: string;
}) {
  const [state, action, pending] = useActionState(
    syncRepositoryPackage.bind(null, owner, repo, id),
    { error: null },
  );

  return (
    <form className={styles.unlink} action={action}>
      <Button type="submit" variant="secondary" aria-label={`Sync ${name} now`} disabled={pending}>
        {pending ? "Syncing…" : "Sync now"}
      </Button>
      {state.error && <p className={styles.error} role="alert">{state.error}</p>}
    </form>
  );
}
