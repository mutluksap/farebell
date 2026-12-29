import type { SessionUser } from "@flight-radar/shared";
import { ResendVerification } from "../auth/ResendVerification.tsx";
import { Bone } from "../../components/Loading.tsx";
import { Section } from "../../components/Section.tsx";
import styles from "./AccountSection.module.scss";

export function AccountSection({ user, hasGoogle }: { user: SessionUser; hasGoogle: boolean | undefined }) {
  return (
    <Section title="Hesap">
      <dl className={styles.list}>
        <dt>E-posta</dt>
        <dd>{user.email}</dd>
        <dt>Durum</dt>
        <dd>{user.emailVerified ? "Doğrulandı" : "Doğrulanmadı"}</dd>
        {hasGoogle !== undefined && (
          <>
            <dt>Google hesabı</dt>
            <dd>{hasGoogle ? "Bağlı" : "Bağlı değil"}</dd>
          </>
        )}
      </dl>
      {hasGoogle === false && (
        <p className={styles.hint}>
          {user.emailVerified
            ? "Aynı e-postayla Google ile giriş yaparsan bağlanır."
            : "E-postanı doğruladıktan sonra aynı e-postayla Google ile giriş yaparsan bağlanır."}
        </p>
      )}
      {!user.emailVerified && <ResendVerification email={user.email} />}
    </Section>
  );
}

export const AccountSkeleton = () => (
  <dl className={styles.list}>
    <dt>E-posta</dt>
    <dd>
      <Bone width="70%" />
    </dd>
    <dt>Durum</dt>
    <dd>
      <Bone width="30%" />
    </dd>
  </dl>
);
