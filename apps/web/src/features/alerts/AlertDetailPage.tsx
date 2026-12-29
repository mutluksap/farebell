import { airportLabel, type Alert } from "@flight-radar/shared";
import { useRef } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { errorMessage } from "../../app/errorMessage.ts";
import { Button } from "../../components/Button.tsx";
import buttonStyles from "../../components/Button.module.scss";
import { ButtonLink } from "../../components/ButtonLink.tsx";
import dialogStyles from "../../components/Dialog.module.scss";
import { LoadError } from "../../components/LoadError.tsx";
import { Loading } from "../../components/Loading.tsx";
import { Notice } from "../../components/Notice.tsx";
import { PageTitle } from "../../components/PageTitle.tsx";
import { Section } from "../../components/Section.tsx";
import { AlertNotFound } from "./AlertNotFound.tsx";
import styles from "./alerts.module.scss";
import {
  alertsApi,
  useDeleteAlertMutation,
  useGetAlertQuery,
  useGetPriceHistoryQuery,
  useUpdateAlertMutation,
} from "./alertsApi.ts";
import {
  checkMessage,
  filterText,
  formatPrice,
  formatTime,
  httpsUrl,
  priceChange,
  sourceName,
  statusNames,
  totalText,
  transferText,
  tripText,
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
  const { now, pollingInterval } = useSearchWindow(alert ? [alert] : []);
  alertsApi.endpoints.getAlert.useQuerySubscription(id, { pollingInterval, skipPollingIfUnfocused: true });

  if (error && "status" in error && error.status === 404) return <AlertNotFound />;
  if (!alert) {
    return (
      <>
        <PageTitle>Alarm</PageTitle>
        {error ? <LoadError error={error} onRetry={refetch} /> : <Loading />}
      </>
    );
  }

  const route = `${airportLabel(alert.origin)} → ${airportLabel(alert.destination)}`;
  const message = checkMessage(alert, now);

  return (
    <>
      <PageTitle>{route}</PageTitle>
      <Link to="/" className={styles.back}>
        ← Alarmlarım
      </Link>
      <div className={styles.intro}>
        <h1>{route}</h1>
        <p>{tripText(alert)}</p>
        <p>{filterText(alert)}</p>
        <span className={`${styles.badge} ${styles[alert.status]}`}>{statusNames[alert.status]}</span>
      </div>
      {message && (
        <p className={styles.message} role="status">
          {message}
        </p>
      )}
      <Fare alert={alert} />
      <PriceSummary alert={alert} />
      <History alert={alert} />
      <Actions alert={alert} />
    </>
  );
}

function Fare({ alert }: { alert: Alert }) {
  const fare = alert.latestFare;
  const url = alert.status === "expired" ? null : httpsUrl(fare?.url ?? null);

  return (
    <Section title="Son bulunan bilet">
      {fare ? (
        <>
          <div>
            <p className={styles.price}>{formatPrice(fare.totalPrice)}</p>
            {alert.adults > 1 && <p>Kişi başı {formatPrice(fare.totalPrice / alert.adults)}</p>}
          </div>
          <dl className={styles.facts}>
            <dt>Havayolu</dt>
            <dd>{fare.airline ?? "Belirtilmedi"}</dd>
            {fare.flightNumbers.length > 0 && (
              <>
                <dt>Uçuş</dt>
                <dd>{fare.flightNumbers.join(", ")}</dd>
              </>
            )}
            <dt>Aktarma</dt>
            <dd>{transferText(fare.transfers)}</dd>
            <dt>Kaynak</dt>
            <dd>{sourceName(fare.source)}</dd>
            <dt>Görüldü</dt>
            <dd>{formatTime(fare.observedAt)}</dd>
          </dl>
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
        </>
      ) : (
        <p className={styles.muted}>Henüz fiyat yok.</p>
      )}
    </Section>
  );
}

function PriceSummary({ alert }: { alert: Alert }) {
  const change = priceChange(alert.startPrice, alert.latestFare?.totalPrice);

  return (
    <Section title="Fiyat takibi">
      <dl className={styles.facts}>
        <dt>Başlangıç fiyatı</dt>
        <dd>{alert.startPrice === null ? "Henüz yok" : formatPrice(alert.startPrice)}</dd>
        <dt>Hedef fiyat</dt>
        <dd>{alert.targetPriceTotal === null ? "Yok, her belirgin düşüş" : totalText(alert.targetPriceTotal, alert.adults)}</dd>
      </dl>
      {change && <PriceChangeText change={change} />}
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
        <h2 id="delete-alert-title">Alarm silinsin mi?</h2>
        <p>Bu alarm için artık haber vermeyiz. Bu işlem geri alınamaz.</p>
        {removal.error && <Notice tone="error">{errorMessage(removal.error)}</Notice>}
        {/* First button on purpose: the dialog focuses it when opened. */}
        <Button variant="secondary" onClick={() => dialog.current?.close()}>
          Vazgeç
        </Button>
        <Button variant="danger" disabled={removal.isLoading} onClick={handleDelete}>
          Alarmı sil
        </Button>
      </dialog>
    </>
  );
}
