import { ButtonLink } from "../../components/ButtonLink.tsx";
import { LoadError } from "../../components/LoadError.tsx";
import { Loading } from "../../components/Loading.tsx";
import { PageTitle } from "../../components/PageTitle.tsx";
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

  return (
    <>
      <PageTitle>Alarmlarım</PageTitle>
      <h1>Alarmlarım</h1>
      {user && !user.emailVerified && <VerifyEmailNotice email={user.email} />}
      {user?.emailVerified && <ButtonLink to="/alarm/yeni">Yeni alarm</ButtonLink>}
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
