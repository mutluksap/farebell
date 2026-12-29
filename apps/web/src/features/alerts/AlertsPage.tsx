import { Notice } from "../../components/Notice.tsx";
import { PageTitle } from "../../components/PageTitle.tsx";
import { ResendVerification } from "../auth/ResendVerification.tsx";
import { useSession } from "../auth/useSession.ts";
import styles from "./AlertsPage.module.scss";

export function AlertsPage() {
  const user = useSession().data?.user;

  return (
    <>
      <PageTitle>Alarmlarım</PageTitle>
      <h1>Alarmlarım</h1>
      {user && !user.emailVerified && (
        <Notice tone="warning">
          <p>
            <strong>E-postanı doğrula.</strong> Alarm kurabilmen için {user.email} adresini doğrulaman gerekiyor.
          </p>
          <ResendVerification email={user.email} />
        </Notice>
      )}
      <section className={styles.empty}>
        <h2>Henüz alarm yok</h2>
        <p>Çok yakında buradan uçuş seçip fiyat alarmı kurabileceksin.</p>
      </section>
    </>
  );
}
