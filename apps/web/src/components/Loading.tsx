import type { ReactNode } from "react";
import styles from "./Loading.module.scss";

const lines = (
  <p>
    <Bone width="100%" />
    <Bone width="60%" />
  </p>
);

/** Holds the place of what is still loading, so that the page does not move when it arrives. */
export function Loading({ children = lines }: { children?: ReactNode }) {
  return (
    <div className={styles.loading} role="status">
      <span className={styles.text}>Yükleniyor…</span>
      <div className={styles.outline} aria-hidden="true">
        {children}
      </div>
    </div>
  );
}

/** A grey shape. Without a height it stands for words, and the line keeps the height of its text. */
export function Bone({ width, height }: { width?: string; height?: string }) {
  return <span className={height ? `${styles.bone} ${styles.box}` : styles.bone} style={{ width, height }} />;
}
