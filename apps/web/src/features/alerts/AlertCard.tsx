import { type Alert, filterText, formatPrice, priceChange, sourceName, tripText } from "@flight-radar/shared";
import { Link } from "react-router";
import styles from "./alerts.module.scss";
import { FlightRoute } from "./FlightRoute.tsx";
import { checkMessage, formatTime, statusNames } from "./format.ts";
import { PriceChangeText } from "./PriceChangeText.tsx";

export function AlertCard({ alert, now }: { alert: Alert; now: number }) {
  const { latestFare: fare, startPrice, targetPriceTotal: target, status } = alert;
  const change = priceChange(startPrice, fare?.totalPrice);
  const message = checkMessage(alert, now);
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
          <p className={styles.muted}>
            {sourceName(fare.source)} · {formatTime(fare.observedAt)}
          </p>
        </div>
      )}
      {limits.length > 0 && <p className={styles.muted}>{limits.join(" · ")}</p>}
      {message && <p className={styles.message}>{message}</p>}
    </li>
  );
}
