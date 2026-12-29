import styles from "./alerts.module.scss";
import type { PriceChange } from "./format.ts";

const marks = { down: "▼", up: "▲", same: "=" };

export function PriceChangeText({ change }: { change: PriceChange }) {
  return (
    <p className={styles[change.direction]}>
      <span aria-hidden="true">{marks[change.direction]} </span>
      {change.text}
    </p>
  );
}
