import { type Alert, filterText, formatPrice, legName, priceChange, sourceName, tripText } from "@flight-radar/shared";
import { Link } from "react-router";
import { Bone } from "../../components/Loading.tsx";
import styles from "./alerts.module.scss";
import { BaggageText } from "./BaggageText.tsx";
import { FlightRoute } from "./FlightRoute.tsx";
import { cheaperDate, checkMessage, formatTime, shiftText, statusNames } from "./format.ts";
import { PriceChangeText } from "./PriceChangeText.tsx";

export function AlertCard({ alert, now }: { alert: Alert; now: number }) {
  const { latestFare: fare, startPrice, targetPriceTotal: target, status } = alert;
  const change = priceChange(startPrice, fare?.totalPrice);
  const message = checkMessage(alert, now);
  const cheaper = status === "expired" ? null : cheaperDate(alert, now);
  const limits = [
    startPrice !== null && `Başlangıç ${formatPrice(startPrice)}`,
    target !== null && `Hedef ${formatPrice(target)}`,
  ].filter(Boolean);

  return (
    <li className={styles.card}>
      <h2>
        <Link to={`/alarm/${alert.id}`} className={styles.cardLink}>
          <FlightRoute origin={alert.origin} destination={alert.destination} />
        </Link>
      </h2>
      <div className={styles.row}>
        <p className={`${styles.trip} ${styles.muted}`}>
          {tripText(alert)} · {filterText(alert)}
        </p>
        <span className={`${styles.status} ${styles[status]}`}>{statusNames[status]}</span>
      </div>
      {fare && (
        <div>
          <div className={styles.row}>
            <p className={styles.price}>{formatPrice(fare.totalPrice)}</p>
            {change && <PriceChangeText change={change} />}
          </div>
          {alert.adults > 1 && <p className={styles.muted}>Kişi başı {formatPrice(fare.totalPrice / alert.adults)}</p>}
          {fare.legs.length > 0 && (
            <p className={styles.legText}>
              {fare.legs.map((leg, i) => `${legName(i)} ${leg.departsAt.slice(11)}`).join(" · ")}
            </p>
          )}
          <BaggageText fare={fare} adults={alert.adults} />
          <p className={styles.muted}>
            {sourceName(fare.source)} · {formatTime(fare.observedAt)}
          </p>
        </div>
      )}
      {limits.length > 0 && <p className={styles.muted}>{limits.join(" · ")}</p>}
      {cheaper && (
        <div>
          <p className={styles.saving}>
            {shiftText(alert, cheaper)} gidersen {formatPrice(cheaper.fare.totalPrice)}
          </p>
          <p className={styles.muted}>
            {sourceName(cheaper.fare.source)} · {formatTime(cheaper.fare.observedAt)}
          </p>
        </div>
      )}
      {message && <p className={styles.message}>{message}</p>}
    </li>
  );
}

export const AlertCardSkeleton = () => (
  <div className={styles.card}>
    <div>
      <FlightRoute origin={undefined} destination={undefined} />
    </div>
    <p className={styles.muted}>
      <Bone width="60%" />
    </p>
    <div>
      <p className={styles.price}>
        <Bone width="6rem" />
      </p>
      <p className={styles.legText}>
        <Bone width="55%" />
      </p>
      <p className={styles.legText}>
        <Bone width="65%" />
      </p>
      <p className={styles.muted}>
        <Bone width="45%" />
      </p>
    </div>
    <p className={styles.muted}>
      <Bone width="70%" />
    </p>
  </div>
);
