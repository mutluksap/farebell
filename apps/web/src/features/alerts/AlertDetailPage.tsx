import {
  airportLabel,
  type Alert,
  baggageLines,
  baggageTitle,
  DEFAULT_MIN_DROP_PERCENT,
  filterText,
  formatPrice,
  legName,
  legText,
  priceChange,
  type SentNotification,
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
import { Bone, Loading } from "../../components/Loading.tsx";
import { Notice } from "../../components/Notice.tsx";
import { PageHeader } from "../../components/PageHeader.tsx";
import { Section } from "../../components/Section.tsx";
import { useSession } from "../auth/useSession.ts";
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
  statusNames,
  transferText,
} from "./format.ts";
import { NearbyDates } from "./NearbyDates.tsx";
import { PriceChart, PriceChartSkeleton } from "./PriceChart.tsx";
import { PriceChangeText } from "./PriceChangeText.tsx";
import { PriceComment } from "./PriceComment.tsx";
import { useSearchWindow } from "./useSearchWindow.ts";

export function AlertDetailPage() {
  const { id = "" } = useParams();
  return <Detail key={id} id={id} />;
}

function Detail({ id }: { id: string }) {
  const signedIn = Boolean(useSession().data);
  // Not `data`, which keeps the previous user's alert when the session changes.
  const { currentData, error, refetch } = useGetAlertQuery(id, {
    skip: !signedIn,
    refetchOnMountOrArgChange: true,
    refetchOnFocus: true,
  });
  // Coming from the list, the alert is there at once.
  const { listed } = alertsApi.endpoints.getAlerts.useQueryState(undefined, {
    selectFromResult: ({ currentData: alerts }) => ({ listed: alerts?.find((alert) => alert.id === id) }),
  });
  const alert = currentData ?? (error ? undefined : listed);
  const { now, nearbyIsLate, pollingInterval } = useSearchWindow(alert ? [alert] : []);
  alertsApi.endpoints.getAlert.useQuerySubscription(id, { skip: !signedIn, pollingInterval, skipPollingIfUnfocused: true });

  if (error && "status" in error && error.status === 404) return <AlertNotFound />;

  const title = alert ? `${airportLabel(alert.origin)} → ${airportLabel(alert.destination)}` : "Alarm";
  return (
    <>
      <PageHeader title={title} back>
        {alert || !error ? <FlightRoute origin={alert?.origin} destination={alert?.destination} large /> : title}
      </PageHeader>
      {alert ? (
        <Content alert={alert} now={now} nearbyIsLate={nearbyIsLate} />
      ) : error ? (
        <LoadError error={error} onRetry={refetch} />
      ) : (
        <Loading>
          <Skeleton />
        </Loading>
      )}
    </>
  );
}

function Content({ alert, now, nearbyIsLate }: { alert: Alert; now: number; nearbyIsLate: boolean }) {
  const message = checkMessage(alert, now);

  return (
    <>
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
      <Fare alert={alert} now={now} />
      {alert.nearbyDates && alert.status !== "expired" && <NearbyDates alert={alert} now={now} isLate={nearbyIsLate} />}
      <History alert={alert} />
      <SentNews alert={alert} />
      <Actions alert={alert} />
    </>
  );
}

const Skeleton = () => (
  <>
    <p className={styles.trip}>
      <Bone width="65%" />
    </p>
    <div className={styles.fare}>
      <div>
        <p className={styles.mainPrice}>
          <Bone width="10rem" />
        </p>
        <p className={styles.comment}>
          <Bone width="80%" />
        </p>
        <p className={styles.muted}>
          <Bone width="45%" />
        </p>
      </div>
      <div>
        <div className={`${styles.facts} ${styles.legs}`}>
          <FactSkeleton />
          <FactSkeleton />
        </div>
        <p className={styles.muted}>
          <Bone width="75%" />
        </p>
      </div>
      <div className={styles.facts}>
        <FactSkeleton />
      </div>
      <Bone height="3.25rem" />
      <div className={styles.facts}>
        <FactSkeleton />
        <FactSkeleton />
        <FactSkeleton />
        <FactSkeleton />
        <FactSkeleton />
      </div>
    </div>
  </>
);

const FactSkeleton = () => (
  <div>
    <p className={styles.muted}>
      <Bone width="40%" />
    </p>
    <p>
      <Bone width="75%" />
    </p>
  </div>
);

function Fare({ alert, now }: { alert: Alert; now: number }) {
  const { latestFare: fare, startPrice, targetPriceTotal: target } = alert;
  const url = alert.status === "expired" ? null : httpsUrl(fare?.url ?? null);
  const change = priceChange(startPrice, fare?.totalPrice);
  const baggage = baggageLines(fare?.legs ?? []);

  return (
    <section className={styles.fare} aria-label="Son bulunan bilet">
      {fare ? (
        <div>
          <div className={styles.row}>
            <p className={styles.mainPrice}>{formatPrice(fare.totalPrice)}</p>
            {change && <PriceChangeText change={change} />}
          </div>
          {alert.adults > 1 && <p>Kişi başı {formatPrice(fare.totalPrice / alert.adults)}</p>}
          <PriceComment alert={alert} now={now} />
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
      {baggage.length > 0 && (
        <dl className={styles.facts}>
          <Fact name={baggageTitle(alert.adults)}>
            {baggage.map((line) => (
              <p key={line}>{line}</p>
            ))}
          </Fact>
        </dl>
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
      {url && alert.withBag && (
        <p className={styles.muted}>Açılan sayfada fiyatlar valizsiz görünebilir. Uçuşu seçince valizli paketi işaretle.</p>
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
                      <span className={styles.muted}>{formatTime(point.observedAt)}</span>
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
        <Loading>
          <PriceChartSkeleton />
          <p className={styles.checks}>
            <Bone width="8rem" />
          </p>
        </Loading>
      )}
    </Section>
  );
}

const channelsText = (channels: SentNotification["channels"]) =>
  channels.length === 2 ? "Mail ve telefon bildirimi" : channels[0] === "push" ? "Telefon bildirimi" : "Mail";

function SentNews({ alert }: { alert: Alert }) {
  const { id, lastCheckedAt: checkedAt, targetPriceTotal: target } = alert;
  const { data, error, refetch } = useGetSentNotificationsQuery(
    { id, checkedAt },
    { refetchOnMountOrArgChange: true, refetchOnFocus: true }, // back from the mail program or a notification
  );

  return (
    <Section title="Gönderilen bildirimler">
      {data ? (
        <>
          {data.length > 0 && (
            <ol className={styles.history}>
              {data.map(({ sentAt, type, priceTotal, channels }) => (
                <li key={sentAt}>
                  <span className={styles.muted}>
                    {formatTime(sentAt)} · {type === "TARGET_REACHED" ? "Hedefe indi" : "Fiyat düştü"}
                    <br />
                    {channelsText(channels)}
                  </span>
                  <strong>{formatPrice(priceTotal)}</strong>
                </li>
              ))}
            </ol>
          )}
          <p className={styles.muted}>
            {target === null
              ? `Fiyat en az %${DEFAULT_MIN_DROP_PERCENT} düşünce haber veririz, küçük oynamalarda vermeyiz.`
              : "Fiyat hedefine inince haber veririz."}
          </p>
        </>
      ) : error ? (
        <LoadError error={error} onRetry={refetch} />
      ) : (
        <Loading>
          <p className={styles.muted}>
            <Bone width="100%" />
            {target === null && <Bone width="40%" />}
          </p>
        </Loading>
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
