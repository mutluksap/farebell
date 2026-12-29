import { Link, useLocation, useSearchParams } from "react-router";
import { LoadError } from "../../components/LoadError.tsx";
import { Loading } from "../../components/Loading.tsx";
import { Notice } from "../../components/Notice.tsx";
import { errorMessage } from "../../app/errorMessage.ts";
import { useVerifyEmailQuery } from "./authApi.ts";
import { AuthPanel } from "./AuthPanel.tsx";
import { ResendVerification } from "./ResendVerification.tsx";
import { useSession } from "./useSession.ts";
import { VerificationPending } from "./VerificationPending.tsx";

export function VerifyEmailPage() {
  const token = useSearchParams()[0].get("token");
  const { pathname, search } = useLocation();
  const { data: session, error, isFetching, refetch } = useSession();
  const title = "E-postanı doğrula";

  if (session === undefined) {
    return (
      <AuthPanel title={title}>
        {error ? <LoadError error={error} onRetry={refetch} /> : <Loading />}
      </AuthPanel>
    );
  }

  const user = session?.user;

  if (!user) {
    return (
      <AuthPanel title={title}>
        <p>Doğrulamayı tamamlamak için hesabına giriş yap.</p>
        <p>
          <Link to="/giris" state={{ from: pathname + search }}>
            Giriş yap
          </Link>
        </p>
        <p>Bu hesabı sen açmadıysan bu sayfayı kapat.</p>
      </AuthPanel>
    );
  }

  if (user.emailVerified) {
    return (
      <AuthPanel title="E-postan doğrulandı">
        <p>{user.email} adresi doğrulandı, her şey hazır.</p>
        <p>
          <Link to="/">Devam et</Link>
        </p>
      </AuthPanel>
    );
  }

  return (
    <AuthPanel title={title}>
      {token ? (
        <VerificationLink token={token} email={user.email} />
      ) : (
        <VerificationPending email={user.email} checking={isFetching} checkError={error} onCheck={refetch} />
      )}
    </AuthPanel>
  );
}

/** Verifies on arrival. The page above changes once the session reloads as verified. */
function VerificationLink({ token, email }: { token: string; email: string }) {
  const { error } = useVerifyEmailQuery(token);
  if (!error) return <Loading />;

  return (
    <>
      <Notice tone="error">{errorMessage(error)}</Notice>
      <p>Yeni bağlantıyı {email} adresine gönderebiliriz.</p>
      <ResendVerification email={email} />
      <p>
        <Link to="/">Alarmlarıma git</Link>
      </p>
    </>
  );
}
