import { useState } from "react";
import { useDispatch } from "react-redux";
import { Link, useNavigate } from "react-router";
import { api } from "../../app/api.ts";
import { errorMessage } from "../../app/errorMessage.ts";
import { Button } from "../../components/Button.tsx";
import { Notice } from "../../components/Notice.tsx";
import { useSignOutMutation } from "./authApi.ts";
import { ResendVerification } from "./ResendVerification.tsx";

type Props = { email: string; checking: boolean; checkError: unknown; onCheck: () => void };

export function VerificationPending({ email, checking, checkError, onCheck }: Props) {
  const [checked, setChecked] = useState(false);
  const [signOut, { isLoading, error }] = useSignOutMutation();
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const failure = error ?? (checked ? checkError : undefined);

  async function handleSignOut() {
    const result = await signOut();
    if (result.error) return;
    dispatch(api.util.resetApiState());
    navigate("/giris", { replace: true });
  }

  return (
    <>
      <p>
        <strong>{email}</strong> adresine bir doğrulama bağlantısı gönderdik. Bağlantıya tıkla.
      </p>
      <Button
        onClick={() => {
          setChecked(true);
          onCheck();
        }}
        disabled={checking}
      >
        Doğruladım
      </Button>
      {checked && !checking && !failure && (
        <Notice tone="warning">
          <p role="status">Henüz doğrulanmamış görünüyor. Maildeki bağlantıya tıklayıp tekrar dene.</p>
        </Notice>
      )}
      {failure !== undefined && <Notice tone="error">{errorMessage(failure)}</Notice>}
      <ResendVerification email={email} />
      <p>
        <Link to="/">Sonra doğrularım</Link>
      </p>
      <Button variant="secondary" onClick={handleSignOut} disabled={isLoading}>
        Çıkış yap
      </Button>
    </>
  );
}
