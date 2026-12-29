import { errorMessage } from "../../app/errorMessage.ts";
import { LoadError } from "../../components/LoadError.tsx";
import { Bone, Loading } from "../../components/Loading.tsx";
import { Notice } from "../../components/Notice.tsx";
import { PushToggle, pushLabel } from "./PushToggle.tsx";
import { useGetNotificationsQuery, useUpdateNotificationsMutation } from "./profileApi.ts";
import { Section } from "../../components/Section.tsx";
import styles from "../../components/Toggle.module.scss";

const mailLabel = "Fiyat düşünce mail gönder";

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
          {mailLabel}
        </label>
      ) : error ? (
        <LoadError error={error} onRetry={refetch} />
      ) : (
        <Loading>
          <NotificationSkeleton />
        </Loading>
      )}
      {updateError && <Notice tone="error">{errorMessage(updateError)}</Notice>}
      {data?.pushKey && <PushToggle pushKey={data.pushKey} />}
    </Section>
  );
}

export const NotificationSkeleton = () => (
  <>
    <ToggleSkeleton label={mailLabel} />
    <ToggleSkeleton label={pushLabel} />
  </>
);

const ToggleSkeleton = ({ label }: { label: string }) => (
  <div className={styles.toggle}>
    <Bone width="3rem" height="1.75rem" />
    {label}
  </div>
);
