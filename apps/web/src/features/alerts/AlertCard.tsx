import { airportLabel, type Alert } from "@flight-radar/shared";
import { Link } from "react-router";
import styles from "./alerts.module.scss";
import { checkMessage, filterText, formatPrice, formatTime, priceChange, sourceName, statusNames, totalText, tripText } from "./format.ts";
import { PriceChangeText } from "./PriceChangeText.tsx";

export function AlertCard({ alert, now }: { alert: Alert; now: number }) {
  const fare = alert.latestFare;
  const change = priceChange(alert.startPrice, fare?.totalPrice);
  const message = checkMessage(alert, now);

  return (
    <li className={styles.card}>
      <div className={styles.heading}>
        <h2>
          <Link to={`/alarm/${alert.id}`} className={styles.cardLink}>
            {airportLabel(alert.origin)} → {airportLabel(alert.destination)}
          </Link>
        </h2>
        <span className={`${styles.badge} ${styles[alert.status]}`}>{statusNames[alert.status]}</span>
      </div>
      <div className={styles.muted}>
        <p>{tripText(alert)}</p>
        <p>{filterText(alert)}</p>
      </div>
      {fare && (
        <div>
          <p className={styles.price}>{formatPrice(fare.totalPrice)}</p>
          {alert.adults > 1 && <p>Kişi başı {formatPrice(fare.totalPrice / alert.adults)}</p>}
          <p className={styles.muted}>
            {sourceName(fare.source)} · {formatTime(fare.observedAt)}
          </p>
        </div>
      )}
      {change && <PriceChangeText change={change} />}
      {message && <p className={styles.message}>{message}</p>}
      {alert.targetPriceTotal !== null && <p>Hedef: {totalText(alert.targetPriceTotal, alert.adults)}</p>}
    </li>
  );
}
