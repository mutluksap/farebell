import {
  airportLabel,
  type Alert,
  DEFAULT_MIN_DROP_PERCENT,
  filterText,
  formatPrice,
  legName,
  legText,
  priceChange,
  sourceName,
  totalText,
  tripText,
} from "@flight-radar/shared";
import { useRef, type ReactNode } from "react";
import { useNavigate, useParams } from "react-router";
import { errorMessage } from "../../app/errorMessage.ts";
import { Button } from "../../components/Button.tsx";
import buttonStyles from "../../components/Button.module.scss";
import { ButtonLink } from "../../components/ButtonLink.tsx";
import dialogStyles from "../../components/Dialog.module.scss";
import { LoadError } from "../../components/LoadError.tsx";
import { Loading } from "../../components/Loading.tsx";
import { Notice } from "../../components/Notice.tsx";
import { PageHeader } from "../../components/PageHeader.tsx";
import { Section } from "../../components/Section.tsx";
import { AlertNotFound } from "./AlertNotFound.tsx";
import styles from "./alerts.module.scss";
import {
  alertsApi,
  useDeleteAlertMutation,
  useGetAlertQuery,
  useGetSentNotificationsQuery,
  useGetPriceHistoryQuery,
  useUpdateAlertMutation,
} from "./alertsApi.ts";
import { FlightRoute } from "./FlightRoute.tsx";
import {
  checkMessage,
  formatTime,
  httpsUrl,
  nearbyDateText,
  nearbyMessage,
  shiftText,
  statusNames,
  transferText,
} from "./format.ts";
import { PriceChart } from "./PriceChart.tsx";
import { PriceChangeText } from "./PriceChangeText.tsx";
import { useSearchWindow } from "./useSearchWindow.ts";

export function AlertDetailPage() {
  const { id = "" } = useParams();
  return <Detail key={id} id={id} />;
}

function Detail({ id }: { id: string }) {
  const { data: alert, error, refetch } = useGetAlertQuery(id, {
    refetchOnMountOrArgChange: true,
    refetchOnFocus: true,
  });
  const { now, nearbyIsLate, pollingInterval } = useSearchWindow(alert ? [alert] : []);
  alertsApi.endpoints.getAlert.useQuerySubscription(id, { pollingInterval, skipPollingIfUnfocused: true });

  if (error && "status" in error && error.status === 404) return <AlertNotFound />;
  if (!alert) {
    return (
      <>
        <PageHeader title="Alarm" back />
        {error ? <LoadError error={error} onRetry={refetch} /> : <Loading />}
      </>
    );
  }

  const message = checkMessage(alert, now);

  return (
    <>
      <PageHeader title={`${airportLabel(alert.origin)} → ${airportLabel(alert.destination)}`} back>
        <FlightRoute origin={alert.origin} destination={alert.destination} large />
      </PageHeader>
      <div className={styles.row}>
        <p className={styles.trip}>
          {tripText(alert)} · {filterText(alert)}
        </p>
        <span className={`${styles.status} ${styles[alert.status]}`}>{statusNames[alert.status]}</span>
      </div>
      {message && (
        <p className={styles.message} role="status">
          {message}
        </p>
      )}
      <Fare alert={alert} />
      {alert.nearby && alert.status !== "expired" && <Nearby alert={alert} isLate={nearbyIsLate} />}
      <History alert={alert} />
      <Mails alert={alert} />
      <Actions alert={alert} />
    </>
  );
}

function Fare({ alert }: { alert: Alert }) {
  const { latestFare: fare, startPrice, targetPriceTotal: target } = alert;
  const url = alert.status === "expired" ? null : httpsUrl(fare?.url ?? null);
  const change = priceChange(startPrice, fare?.totalPrice);

  return (
    <section className={styles.fare} aria-label="Son bulunan bilet">
      {fare ? (
        <div>
          <div className={styles.row}>
            <p className={styles.mainPrice}>{formatPrice(fare.totalPrice)}</p>
            {change && <PriceChangeText change={change} />}
          </div>
          {alert.adults > 1 && <p>Kişi başı {formatPrice(fare.totalPrice / alert.adults)}</p>}
          <p className={styles.muted}>
            {sourceName(fare.source)} · {formatTime(fare.observedAt)}
          </p>
        </div>
      ) : (
        <p className={styles.muted}>Henüz fiyat yok.</p>
      )}
      {fare && fare.legs.length > 0 && (
        <div>
          <dl className={`${styles.facts} ${styles.legs}`}>
            {fare.legs.map((leg, i) => (
              <Fact key={i} name={legName(i)}>
                {legText(leg)}
              </Fact>
            ))}
          </dl>
          <p className={styles.muted}>Saatler, havalimanlarının yerel saatidir.</p>
        </div>
      )}
      {url && (
        <a
          className={`${buttonStyles.button} ${buttonStyles.primary}`}
          href={url}
          target="_blank"
          rel="noopener noreferrer"
        >
          Satın al<span className={styles.srOnly}> (yeni sekmede açılır)</span>
        </a>
      )}
      <dl className={styles.facts}>
        {fare && (
          <>
            <Fact name="Havayolu">{fare.airline ?? "Belirtilmedi"}</Fact>
            <Fact name="Aktarma">{transferText(fare.transfers)}</Fact>
            {fare.flightNumbers.length > 0 && <Fact name="Uçuş">{fare.flightNumbers.join(", ")}</Fact>}
          </>
        )}
        <Fact name="Başlangıç">{startPrice === null ? "Henüz yok" : formatPrice(startPrice)}</Fact>
        <Fact name="Hedef">{target === null ? "Yok, her belirgin düşüş" : totalText(target, alert.adults)}</Fact>
      </dl>
    </section>
  );
}

const Fact = ({ name, children }: { name: string; children: ReactNode }) => (
  <div>
    <dt>{name}</dt>
    <dd>{children}</dd>
  </div>
);

function Nearby({ alert, isLate }: { alert: Alert; isLate: boolean }) {
  const message = nearbyMessage(alert, isLate);
  const ownPrice = alert.lastStatus === "no_flights" ? undefined : alert.latestFare?.totalPrice;

  return (
    <Section title="Yakın tarihler">
      {message ? (
        <p className={styles.muted} role="status">
          {message}
        </p>
      ) : (
        <ul className={styles.nearby}>
          {alert.nearby?.fares.map((fare) => {
            const url = httpsUrl(fare.url);
            const date = nearbyDateText(fare);
            return (
              <li key={fare.departDate}>
                <div className={styles.row}>
                  <strong>{date}</strong>
                  <strong className={styles.nearbyPrice}>{formatPrice(fare.totalPrice)}</strong>
                </div>
                <div className={styles.row}>
                  <p className={styles.muted}>{shiftText(alert, fare)}</p>
                  {ownPrice !== undefined && (
                    <p className={styles.saving}>{formatPrice(ownPrice - fare.totalPrice)} daha ucuz</p>
                  )}
                </div>
                {fare.legs.map((leg, i) => (
                  <p key={i} className={styles.legText}>
                    {legName(i)} {legText(leg)}
                  </p>
                ))}
                <div className={styles.row}>
                  <p className={styles.muted}>
                    {[fare.airline, transferText(fare.transfers)].filter(Boolean).join(" · ")}
                    <br />
                    {sourceName(fare.source)} · {formatTime(fare.observedAt)}
                  </p>
                  {url && (
                    <a href={url} target="_blank" rel="noopener noreferrer">
                      Satın al<span className={styles.srOnly}> {date} (yeni sekmede açılır)</span>
                    </a>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Section>
  );
}

function History({ alert }: { alert: Alert }) {
  const { id, lastCheckedAt: checkedAt, targetPriceTotal } = alert;
  const { data, error, refetch } = useGetPriceHistoryQuery({ id, checkedAt }, { refetchOnMountOrArgChange: true });

  return (
    <Section title="Fiyat geçmişi">
      {data ? (
        data.length ? (
          <>
            {data.length > 1 ? (
              <PriceChart points={data} target={targetPriceTotal} />
            ) : (
              <p className={styles.muted}>Grafik için en az iki fiyat kaydı gerekiyor.</p>
            )}
            <details className={styles.checks}>
              <summary>Son kontroller</summary>
              <ol className={styles.history}>
                {data
                  .slice(-10)
                  .reverse()
                  .map((point) => (
                    <li key={point.observedAt}>
                      <span className={styles.muted}>
                        {formatTime(point.observedAt)} · {sourceName(point.source)}
                      </span>
                      <strong>{formatPrice(point.totalPrice)}</strong>
                    </li>
                  ))}
              </ol>
            </details>
          </>
        ) : (
          <p className={styles.muted}>Henüz fiyat kaydı yok.</p>
        )
      ) : error ? (
        <LoadError error={error} onRetry={refetch} />
      ) : (
        <Loading />
      )}
    </Section>
  );
}

function Mails({ alert }: { alert: Alert }) {
  const { id, lastCheckedAt: checkedAt, targetPriceTotal: target } = alert;
  const { data, error, refetch } = useGetSentNotificationsQuery(
    { id, checkedAt },
    { refetchOnMountOrArgChange: true, refetchOnFocus: true }, // back from the mail program
  );

  return (
    <Section title="Gönderilen mailler">
      {data ? (
        <>
          {data.length > 0 && (
            <ol className={styles.history}>
              {data.map(({ sentAt, type, priceTotal }) => (
                <li key={sentAt}>
                  <span className={styles.muted}>
                    {formatTime(sentAt)} · {type === "TARGET_REACHED" ? "Hedefe indi" : "Fiyat düştü"}
                  </span>
                  <strong>{formatPrice(priceTotal)}</strong>
                </li>
              ))}
            </ol>
          )}
          <p className={styles.muted}>
            {target === null
              ? `Fiyat en az %${DEFAULT_MIN_DROP_PERCENT} düşünce mail göndeririz, küçük oynamalarda göndermeyiz.`
              : "Fiyat hedefine inince mail göndeririz."}
          </p>
        </>
      ) : error ? (
        <LoadError error={error} onRetry={refetch} />
      ) : (
        <Loading />
      )}
    </Section>
  );
}

function Actions({ alert }: { alert: Alert }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [update, updating] = useUpdateAlertMutation();
  const [remove, removal] = useDeleteAlertMutation();
  const navigate = useNavigate();
  const paused = alert.status === "paused";

  async function handleDelete() {
    const result = await remove(alert.id);
    if (!result.error) navigate("/", { replace: true });
  }

  return (
    <>
      {updating.error && <Notice tone="error">{errorMessage(updating.error)}</Notice>}
      <div className={styles.actions}>
        <ButtonLink to={`/alarm/${alert.id}/duzenle`} variant="secondary">
          Düzenle
        </ButtonLink>
        {alert.status !== "expired" && (
          <Button
            variant="secondary"
            // Not `disabled`: that would take the keyboard focus away.
            aria-disabled={updating.isLoading}
            onClick={() => {
              if (!updating.isLoading) update({ id: alert.id, changes: { status: paused ? "active" : "paused" } });
            }}
          >
            {paused ? "Devam ettir" : "Duraklat"}
          </Button>
        )}
        <Button variant="danger" onClick={() => dialog.current?.showModal()}>
          Sil
        </Button>
      </div>
      <dialog ref={dialog} className={dialogStyles.dialog} aria-labelledby="delete-alert-title" onClose={removal.reset}>
        <div>
          <h2 id="delete-alert-title">Alarm silinsin mi?</h2>
          <p>Bu alarm için artık haber vermeyiz. Bu işlem geri alınamaz.</p>
          {removal.error && <Notice tone="error">{errorMessage(removal.error)}</Notice>}
          <div className={dialogStyles.actions}>
            {/* First button on purpose: the dialog focuses it when opened. */}
            <Button variant="secondary" onClick={() => dialog.current?.close()}>
              Vazgeç
            </Button>
            <Button variant="danger" disabled={removal.isLoading} onClick={handleDelete}>
              Alarmı sil
            </Button>
          </div>
        </div>
      </dialog>
    </>
  );
}
