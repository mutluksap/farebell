import { errorMessage } from "../../app/errorMessage.ts";
import { Button } from "../../components/Button.tsx";
import { Notice } from "../../components/Notice.tsx";
import { useSendVerificationEmailMutation } from "./authApi.ts";

export function ResendVerification({ email }: { email: string }) {
  const [send, { isLoading, isSuccess, error }] = useSendVerificationEmailMutation();

  return (
    <>
      <Button
        variant="secondary"
        onClick={() => send({ email })}
        disabled={isLoading}
      >
        Tekrar gönder
      </Button>
      {isSuccess && <Notice tone="success">Mail gönderildi. Gelen kutunu ve spam klasörünü kontrol et.</Notice>}
      {error && <Notice tone="error">{errorMessage(error)}</Notice>}
    </>
  );
}
