import type { ReactNode } from "react";
import { Link } from "react-router";
import { Logo } from "./Logo.tsx";
import styles from "./Shell.module.scss";

type Props = { narrow?: boolean; nav?: ReactNode; children: ReactNode };

/** The frame of every page. A page starts with a `PageHeader`, which continues the blue of the top bar. */
export function Shell({ narrow = false, nav, children }: Props) {
  return (
    <div className={narrow ? `${styles.shell} ${styles.narrow}` : styles.shell}>
      <header className={styles.bar}>
        <Link to="/" className={styles.brand}>
          <Logo />
          <span>
            Farebell
            {narrow && <small>Uçuş fiyat alarmı</small>}
          </span>
        </Link>
        {nav}
      </header>
      <main className={styles.page}>{children}</main>
    </div>
  );
}
