import styles from "./FlightPicture.module.scss";
import { PLANE } from "./plane.ts";

/** A plane on its way through the sky, only for the eye. Each part is its own layer, so moving it costs a phone almost nothing. */
export const FlightPicture = () => (
  <div className={styles.picture} aria-hidden="true">
    <Cloud />
    <Cloud />
    <svg className={styles.route} viewBox="0 0 190 130">
      <path d="M6 102A288 288 0 0 0 132 30" />
    </svg>
    <div className={styles.plane}>
      <svg viewBox="0 0 190 130">
        <path transform="translate(142 22) rotate(-42) scale(1.7)" d={PLANE} />
      </svg>
    </div>
  </div>
);

const Cloud = () => (
  <svg className={styles.cloud} viewBox="0 0 190 130">
    <circle cx="128" cy="76" r="36" />
    <circle cx="88" cy="90" r="26" />
    <circle cx="166" cy="90" r="24" />
    <rect x="62" y="84" width="128" height="32" rx="16" />
  </svg>
);
