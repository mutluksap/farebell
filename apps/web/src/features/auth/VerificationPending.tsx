import { useState } from "react";
import { Link } from "react-router";
import { errorMessage } from "../../app/errorMessage.ts";
import { Button } from "../../components/Button.tsx";
import { Notice } from "../../components/Notice.tsx";
import { ResendVerification } from "./ResendVerification.tsx";
import { SignOutButton } from "./SignOutButton.tsx";

type Props = { email: string; checking: boolean; checkError: unknown; onCheck: () => void };

export function VerificationPending({ email, checking, checkError, onCheck }: Props) {
  const [checked, setChecked] = useState(false);
  const failure = checked ? checkError : undefined;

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
      <SignOutButton />
    </>
  );
}
