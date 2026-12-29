import type { ReactNode } from "react";
import { Link } from "react-router";
import { PageTitle } from "../../components/PageTitle.tsx";
import styles from "./AuthPanel.module.scss";

export function AuthPanel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className={styles.page}>
      <PageTitle>{title}</PageTitle>
      <Link to="/" className={styles.brand}>
        Uçuş Fiyat Alarmı
      </Link>
      <div className={styles.panel}>
        <h1 className={styles.title}>{title}</h1>
        <div className={styles.body}>{children}</div>
      </div>
    </main>
  );
}
