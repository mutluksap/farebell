import styles from "./Loading.module.scss";

export function Loading() {
  return (
    <p className={styles.loading} role="status">
      Yükleniyor…
    </p>
  );
}
