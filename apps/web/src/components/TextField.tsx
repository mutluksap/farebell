import { useId, type ComponentProps } from "react";
import styles from "./TextField.module.scss";

type Props = ComponentProps<"input"> & { label: string; hint?: string };

export function TextField({ label, hint, ...props }: Props) {
  const id = useId();
  const hintId = `${id}-hint`;
  return (
    <div className={styles.field}>
      <label htmlFor={id}>{label}</label>
      <input id={id} aria-describedby={hint ? hintId : undefined} {...props} />
      {hint && (
        <p id={hintId} className={styles.hint}>
          {hint}
        </p>
      )}
    </div>
  );
}
