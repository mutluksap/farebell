import type { PriceChange } from "@flight-radar/shared";
import styles from "./alerts.module.scss";

export function PriceChangeText({ change }: { change: PriceChange }) {
  return (
    <p className={`${styles.chip} ${styles[change.direction]}`}>
      <span className={styles.srOnly}>Başlangıca göre </span>
      {change.text}
    </p>
  );
}
