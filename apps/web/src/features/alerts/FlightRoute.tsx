import { airportLabel, ISTANBUL_ALL, type Airport } from "@flight-radar/shared";
import { PLANE } from "../../components/plane.ts";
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
            <path d={PLANE} />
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
