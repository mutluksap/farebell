import { errorMessage } from "../../app/errorMessage.ts";
import { LoadError } from "../../components/LoadError.tsx";
import { Loading } from "../../components/Loading.tsx";
import { Notice } from "../../components/Notice.tsx";
import { PushToggle } from "./PushToggle.tsx";
import { useGetNotificationsQuery, useUpdateNotificationsMutation } from "./profileApi.ts";
import { Section } from "../../components/Section.tsx";
import styles from "../../components/Toggle.module.scss";

export function NotificationSection() {
  const { data, error, refetch } = useGetNotificationsQuery();
  const [update, { isLoading, error: updateError }] = useUpdateNotificationsMutation();

  return (
    <Section title="Bildirimler">
      {data ? (
        <label className={styles.toggle}>
          <input
            type="checkbox"
            checked={data.emailAlertsEnabled}
            // Not `disabled`: that would take the keyboard focus away on every change.
            aria-disabled={isLoading}
            onChange={(event) => {
              if (!isLoading) update({ emailAlertsEnabled: event.target.checked });
            }}
          />
          Fiyat düşünce mail gönder
        </label>
      ) : error ? (
        <LoadError error={error} onRetry={refetch} />
      ) : (
        <Loading />
      )}
      {updateError && <Notice tone="error">{errorMessage(updateError)}</Notice>}
      {data?.pushKey && <PushToggle pushKey={data.pushKey} />}
    </Section>
  );
}
