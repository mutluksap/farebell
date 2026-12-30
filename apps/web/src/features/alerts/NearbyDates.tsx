import { type Alert, formatPrice, legName, legText, type NearbyDate, sourceName } from "@flight-radar/shared";
import { useLayoutEffect, useRef, useState } from "react";
import { Section } from "../../components/Section.tsx";
import alertStyles from "./alerts.module.scss";
import { BaggageText } from "./BaggageText.tsx";
import {
  cheaperDate,
  cheapestOf,
  datesAround,
  formatTime,
  httpsUrl,
  nearbyMessage,
  type PricedDate,
  searchDeadline,
  shiftText,
  shortTripText,
  transferText,
} from "./format.ts";
import styles from "./NearbyDates.module.scss";

/** The prices of the days around the trip next to each other. A click on one shows its ticket. */
export function NearbyDates({ alert, now, isLate }: { alert: Alert; now: number; isLate: boolean }) {
  const strip = useRef<HTMLUListElement>(null);
  const [clicked, setClicked] = useState<string | null>(); // null: closed again
  const dates = datesAround(alert, now);
  const priced = dates.filter((date): date is PricedDate => date.fare !== null);
  const own = priced.find(({ departDate }) => departDate === alert.departDate);
  const cheaper = cheaperDate(alert, now);
  const cheapest = cheapestOf(own ? [own, ...priced] : priced); // the chosen one if others cost the same
  const isSearching = alert.status === "active" && !isLate && alert.nearbyDates!.some(({ status }) => status === "searching");
  // Opens the cheaper date by itself, but not while the prices are still coming in: it would change under the finger.
  const suggested = isSearching ? undefined : cheaper?.departDate;
  const openDate = clicked === undefined ? suggested : clicked;
  const open = priced.find(({ departDate }) => departDate === openDate);
  const message = nearbyMessage(alert, now, isLate);
  const oldest = priced.map(({ fare }) => fare).sort((a, b) => (a.observedAt < b.observedAt ? -1 : 1))[0];
  const sources = [...new Set(priced.map(({ fare }) => sourceName(fare.source)))].join(", ");
  const missingText = ({ departDate, status }: NearbyDate) => {
    if (status === "no_flights") return "Uçuş yok";
    const isExpected = departDate === alert.departDate ? now < searchDeadline(alert) : isSearching;
    return status === "searching" && isExpected ? "Bakılıyor" : "Fiyat yok";
  };

  // Not all of them fit on a phone. Begins with the cheaper date in the middle, or else with the chosen one, and
  // stays where it is after a click.
  const middle = clicked === undefined ? (suggested ?? alert.departDate) : null;
  useLayoutEffect(() => {
    if (!middle) return;
    const list = strip.current!;
    const item = list.querySelector<HTMLElement>(`[data-date="${middle}"]`)!;
    list.scrollLeft = item.offsetLeft - (list.clientWidth - item.offsetWidth) / 2;
  }, [middle]);

  return (
    <Section title="Yakın tarihler">
      {cheaper && (
        <p className={alertStyles.saving}>
          En ucuzu {shiftText(alert, cheaper)}:{" "}
          {own ? `${formatPrice(own.fare.totalPrice - cheaper.fare.totalPrice)} daha ucuz` : formatPrice(cheaper.fare.totalPrice)}
        </p>
      )}
      {message && (
        <p className={alertStyles.muted} role="status">
          {message}
        </p>
      )}
      <ul ref={strip} className={styles.strip}>
        {dates.map((date) => {
          const { departDate, fare } = date;
          const isOwn = departDate === alert.departDate;
          const isCheapest = priced.length > 1 && date === cheapest;
          const className = `${styles.item} ${isOwn ? styles.own : ""} ${isCheapest ? styles.cheapest : ""}`;
          const content = (
            <>
              <span>{shortTripText(date)}</span>{" "}
              <span className={styles.price}>{fare ? formatPrice(fare.totalPrice) : missingText(date)}</span>
              {isOwn && <span className={alertStyles.srOnly}>, seçtiğin tarih</span>}
              {isCheapest && <span className={alertStyles.srOnly}>, en ucuzu</span>}
            </>
          );
          return (
            <li key={departDate} data-date={departDate}>
              {fare ? (
                <button
                  type="button"
                  className={className}
                  aria-expanded={date === open}
                  onClick={() => setClicked(date === open ? null : departDate)}
                >
                  {content}
                </button>
              ) : (
                <div className={className}>{content}</div>
              )}
            </li>
          );
        })}
      </ul>
      {open && <Ticket alert={alert} date={open} ownPrice={own?.fare.totalPrice} />}
      {oldest && (
        <p className={alertStyles.muted}>
          {sources} · En eski fiyat {formatTime(oldest.observedAt)}
        </p>
      )}
    </Section>
  );
}

function Ticket({ alert, date, ownPrice }: { alert: Alert; date: PricedDate; ownPrice: number | undefined }) {
  const { fare } = date;
  const url = httpsUrl(fare.url);
  const isOwn = date.departDate === alert.departDate;
  const difference = ownPrice === undefined ? 0 : fare.totalPrice - ownPrice;

  return (
    <div className={styles.ticket}>
      <div className={alertStyles.row}>
        <strong>{shortTripText(date)}</strong>
        <strong className={styles.ticketPrice}>{formatPrice(fare.totalPrice)}</strong>
      </div>
      <div className={alertStyles.row}>
        <p className={alertStyles.muted}>{isOwn ? "Seçtiğin tarih" : shiftText(alert, date)}</p>
        {difference !== 0 && (
          <p className={difference < 0 ? alertStyles.saving : alertStyles.muted}>
            {formatPrice(Math.abs(difference))} daha {difference < 0 ? "ucuz" : "pahalı"}
          </p>
        )}
      </div>
      {fare.legs.map((leg, i) => (
        <p key={i} className={alertStyles.legText}>
          {legName(i)} {legText(leg)}
        </p>
      ))}
      <BaggageText fare={fare} adults={alert.adults} />
      <div className={alertStyles.row}>
        <p className={alertStyles.muted}>
          {[fare.airline, transferText(fare.transfers)].filter(Boolean).join(" · ")}
          <br />
          {sourceName(fare.source)} · {formatTime(fare.observedAt)}
        </p>
        {url && (
          <a href={url} target="_blank" rel="noopener noreferrer">
            Satın al<span className={alertStyles.srOnly}> {shortTripText(date)} (yeni sekmede açılır)</span>
          </a>
        )}
      </div>
    </div>
  );
}
