import type { ComponentProps } from "react";
import styles from "./controls.module.css";

type InputProps = ComponentProps<"input"> & {
  id: string;
  label: string;
  error?: string;
};

export function Input({ id, label, error, className, ...props }: InputProps) {
  const errorId = `${id}-error`;
  const describedBy = [props["aria-describedby"], error && errorId]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={styles.field}>
      <label htmlFor={id}>{label}</label>
      <input
        {...props}
        id={id}
        className={[styles.input, className].filter(Boolean).join(" ")}
        aria-invalid={error ? true : props["aria-invalid"]}
        aria-describedby={describedBy || undefined}
      />
      {error && <span className={styles.error} id={errorId}>{error}</span>}
    </div>
  );
}
