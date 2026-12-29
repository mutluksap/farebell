import { LoadError } from "../../components/LoadError.tsx";
import { Loading } from "../../components/Loading.tsx";
import { PageHeader } from "../../components/PageHeader.tsx";
import { useListAccountsQuery } from "../auth/authApi.ts";
import { SignOutButton } from "../auth/SignOutButton.tsx";
import { useSession } from "../auth/useSession.ts";
import { AccountSection } from "./AccountSection.tsx";
import { DeleteAccountSection } from "./DeleteAccountSection.tsx";
import { NameSection } from "./NameSection.tsx";
import { NotificationSection } from "./NotificationSection.tsx";
import { PasswordSection } from "./PasswordSection.tsx";

export function ProfilePage() {
  const user = useSession().data?.user;
  const { data: accounts, error, refetch } = useListAccountsQuery();

  if (!user) return <Loading />;

  const hasPassword = accounts?.some((account) => account.providerId === "credential");
  const hasGoogle = __GOOGLE_SIGN_IN__ ? accounts?.some((account) => account.providerId === "google") : undefined;

  return (
    <>
      <PageHeader title="Profil" back />
      <NameSection name={user.name} />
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
        <Loading />
      )}
      <SignOutButton />
    </>
  );
}
