import type { SessionUser } from "@flight-radar/shared";
import { LoadError } from "../../components/LoadError.tsx";
import { Bone, Loading } from "../../components/Loading.tsx";
import { PageHeader } from "../../components/PageHeader.tsx";
import { Section } from "../../components/Section.tsx";
import { useListAccountsQuery } from "../auth/authApi.ts";
import { SignOutButton } from "../auth/SignOutButton.tsx";
import { useSession } from "../auth/useSession.ts";
import { AccountSection, AccountSkeleton } from "./AccountSection.tsx";
import { DeleteAccountSection } from "./DeleteAccountSection.tsx";
import { DetailsSection } from "./DetailsSection.tsx";
import { NotificationSection, NotificationSkeleton } from "./NotificationSection.tsx";
import { PasswordSection } from "./PasswordSection.tsx";
import { PhotoSkeleton } from "./PhotoField.tsx";

export function ProfilePage() {
  const user = useSession().data?.user;

  return (
    <>
      <PageHeader title="Profil" back />
      {user ? (
        <Sections user={user} />
      ) : (
        <Loading>
          <Section title="Bilgilerin">
            <PhotoSkeleton />
            <Bone height="3.75rem" />
            <Bone height="3.25rem" />
          </Section>
          <Section title="Hesap">
            <AccountSkeleton />
          </Section>
          <Section title="Bildirimler">
            <NotificationSkeleton />
          </Section>
        </Loading>
      )}
    </>
  );
}

function Sections({ user }: { user: SessionUser }) {
  const { data: accounts, error, refetch } = useListAccountsQuery();
  const hasPassword = accounts?.some((account) => account.providerId === "credential");
  const hasGoogle = __GOOGLE_SIGN_IN__ ? accounts?.some((account) => account.providerId === "google") : undefined;

  return (
    <>
      <DetailsSection user={user} />
      <AccountSection user={user} hasGoogle={hasGoogle} />
      <NotificationSection />
      {accounts ? (
        <>
          <PasswordSection email={user.email} hasPassword={hasPassword === true} />
          <DeleteAccountSection hasPassword={hasPassword === true} />
        </>
      ) : error ? (
        <LoadError error={error} onRetry={refetch} />
      ) : (
        <Loading>
          <Section title="Şifre">
            <Bone height="3.75rem" />
            <Bone height="5.25rem" />
            <Bone height="3.25rem" />
          </Section>
          <Section title="Hesabı sil">
            <p>
              <Bone width="80%" />
            </p>
            <Bone height="3.25rem" />
          </Section>
        </Loading>
      )}
      <SignOutButton />
    </>
  );
}
