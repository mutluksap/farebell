import { airportLabel, ISTANBUL_ALL, type Airport } from "@flight-radar/shared";
import { Bone } from "../../components/Loading.tsx";
import { PLANE } from "../../components/plane.ts";
import styles from "./FlightRoute.module.scss";
import commonStyles from "./alerts.module.scss";

type Props = { origin: Airport | undefined; destination: Airport | undefined; large?: boolean };

/** Airport codes with a plane between them. Read aloud as "İstanbul (SAW), Berlin (BER)". Without airports: still loading. */
export function FlightRoute({ origin, destination, large = false }: Props) {
  return (
    <>
      <span className={commonStyles.srOnly}>
        {origin && destination ? `${airportLabel(origin)} → ${airportLabel(destination)}` : "Yükleniyor…"}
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

function Place({ airport }: { airport: Airport | undefined }) {
  if (!airport) {
    return (
      <span className={styles.place}>
        <span className={styles.code}>
          <Bone width="4rem" />
        </span>
        <span className={styles.city}>
          <Bone width="3.5rem" />
        </span>
      </span>
    );
  }

  const { code, city } = airport;
  const all = code === ISTANBUL_ALL;
  return (
    <span className={styles.place}>
      <span className={styles.code}>{all ? "IST" : code}</span>
      <span className={styles.city}>{all ? `${city} (tümü)` : city}</span>
    </span>
  );
}
