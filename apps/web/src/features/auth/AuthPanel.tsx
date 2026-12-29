import type { ReactNode } from "react";
import { PageHeader } from "../../components/PageHeader.tsx";
import { Shell } from "../../components/Shell.tsx";
import styles from "./AuthPanel.module.scss";

export function AuthPanel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Shell narrow>
      <PageHeader title={title} picture />
      <div className={styles.body}>{children}</div>
    </Shell>
  );
}
