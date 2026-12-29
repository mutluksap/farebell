import { ButtonLink } from "../../components/ButtonLink.tsx";
import { LoadError } from "../../components/LoadError.tsx";
import { Loading } from "../../components/Loading.tsx";
import { PageHeader } from "../../components/PageHeader.tsx";
import { useSession } from "../auth/useSession.ts";
import { AlertCard } from "./AlertCard.tsx";
import styles from "./alerts.module.scss";
import { alertsApi, useGetAlertsQuery } from "./alertsApi.ts";
import { useSearchWindow } from "./useSearchWindow.ts";
import { VerifyEmailNotice } from "./VerifyEmailNotice.tsx";

export function AlertsPage() {
  const user = useSession().data?.user;
  const { data: alerts, error, refetch } = useGetAlertsQuery(undefined, {
    refetchOnMountOrArgChange: true,
    refetchOnFocus: true,
  });
  const { now, pollingInterval } = useSearchWindow(alerts ?? []);
  alertsApi.endpoints.getAlerts.useQuerySubscription(undefined, { pollingInterval, skipPollingIfUnfocused: true });

  const watched = alerts?.filter((alert) => alert.status === "active").length;

  return (
    <>
      <PageHeader
        title="Alarmlarım"
        picture
        action={
          user?.emailVerified && (
            <div className={styles.newAlert}>
              <ButtonLink to="/alarm/yeni">Yeni alarm kur</ButtonLink>
            </div>
          )
        }
      >
        {watched ? `${watched} uçuşu izliyoruz` : "Alarmlarım"}
      </PageHeader>
      {user && !user.emailVerified && <VerifyEmailNotice email={user.email} />}
      {alerts ? (
        alerts.length ? (
          <ul className={styles.cards}>
            {alerts.map((alert) => (
              <AlertCard key={alert.id} alert={alert} now={now} />
            ))}
          </ul>
        ) : (
          <section className={styles.empty}>
            <h2>Henüz alarm yok</h2>
            <p>Bir uçuş seç, fiyatını senin yerine izleyelim.</p>
          </section>
        )
      ) : error ? (
        <LoadError error={error} onRetry={refetch} />
      ) : (
        <Loading />
      )}
    </>
  );
}
