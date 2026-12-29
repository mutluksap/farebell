import type { FormEvent } from "react";
import { Link } from "react-router";
import { errorMessage } from "../../app/errorMessage.ts";
import { Button } from "../../components/Button.tsx";
import { Notice } from "../../components/Notice.tsx";
import { TextField } from "../../components/TextField.tsx";
import { appUrl } from "./appUrl.ts";
import { useRequestPasswordResetMutation } from "./authApi.ts";
import { AuthPanel } from "./AuthPanel.tsx";
import { formValue } from "./formValue.ts";

export function ForgotPasswordPage() {
  const [requestReset, { isLoading, isSuccess, error }] = useRequestPasswordResetMutation();

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    requestReset({ email: formValue(event.currentTarget, "email"), redirectTo: appUrl("/sifre-sifirla") });
  }

  return (
    <AuthPanel title="Şifremi unuttum">
      <form onSubmit={handleSubmit}>
        <TextField label="E-posta" name="email" type="email" autoComplete="email" required />
        {error && <Notice tone="error">{errorMessage(error)}</Notice>}
        {isSuccess && <Notice tone="success">Bu adresle bir hesap varsa şifre sıfırlama bağlantısını gönderdik.</Notice>}
        <Button type="submit" disabled={isLoading}>
          Bağlantı gönder
        </Button>
      </form>
      <p>
        <Link to="/giris">Girişe dön</Link>
      </p>
    </AuthPanel>
  );
}
