import type { ReactNode } from "react";
import styles from "./Notice.module.scss";

type Props = { tone: "error" | "success" | "warning"; children: ReactNode };

const roles = { error: "alert", success: "status", warning: undefined } as const;

export function Notice({ tone, children }: Props) {
  return (
    <div className={`${styles.notice} ${styles[tone]}`} role={roles[tone]}>
      {children}
    </div>
  );
}
