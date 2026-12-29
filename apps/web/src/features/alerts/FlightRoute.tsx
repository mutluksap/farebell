import { airportLabel, ISTANBUL_ALL, type Airport } from "@flight-radar/shared";
import styles from "./FlightRoute.module.scss";
import commonStyles from "./alerts.module.scss";

type Props = { origin: Airport; destination: Airport; large?: boolean };

/** Airport codes with a plane between them. Read aloud as "İstanbul (SAW), Berlin (BER)". */
export function FlightRoute({ origin, destination, large = false }: Props) {
  return (
    <>
      <span className={commonStyles.srOnly}>
        {airportLabel(origin)} → {airportLabel(destination)}
      </span>
      <span className={large ? `${styles.route} ${styles.large}` : styles.route} aria-hidden="true">
        <Place airport={origin} />
        <span className={styles.path}>
          <svg width="26" height="18" viewBox="-13 -9 26 18" fill="currentColor">
            <path d="M12 0 3-1.600-2-9h-3l2.400 7.400H-8l-2.600-3h-2L-11 0l-1.600 4.600h2l2.600-3h5.400L-5 9h3l5-7.400z" />
          </svg>
        </span>
        <Place airport={destination} />
      </span>
    </>
  );
}

function Place({ airport: { code, city } }: { airport: Airport }) {
  const all = code === ISTANBUL_ALL;
  return (
    <span className={styles.place}>
      <span className={styles.code}>{all ? "IST" : code}</span>
      <span className={styles.city}>{all ? `${city} (tümü)` : city}</span>
    </span>
  );
}
