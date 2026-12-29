import type { FormEvent } from "react";
import { useDispatch } from "react-redux";
import { Link, useLocation, useSearchParams } from "react-router";
import { api } from "../../app/api.ts";
import { errorMessage } from "../../app/errorMessage.ts";
import { Button } from "../../components/Button.tsx";
import { Notice } from "../../components/Notice.tsx";
import { TextField } from "../../components/TextField.tsx";
import { useSignInMutation } from "./authApi.ts";
import { formValue } from "./formValue.ts";
import { GoogleButton } from "./GoogleButton.tsx";
import { GuestPanel } from "./GuestPanel.tsx";
import { socialErrorMessage } from "./socialError.ts";

export function LoginPage() {
  const [signIn, { isLoading, error }] = useSignInMutation();
  const dispatch = useDispatch();
  const [params] = useSearchParams();
  const notice = (useLocation().state as { notice?: string } | null)?.notice;
  const socialError = params.get("error");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const result = await signIn({ email: formValue(form, "email"), password: formValue(form, "password") });
    if (!result.error) dispatch(api.util.resetApiState());
  }

  return (
    <GuestPanel fields={2} title="Giriş yap">
      {notice && <Notice tone="success">{notice}</Notice>}
      {socialError && <Notice tone="error">{socialErrorMessage(socialError)}</Notice>}
      <form onSubmit={handleSubmit}>
        <TextField label="E-posta" name="email" type="email" autoComplete="email" required />
        <TextField label="Şifre" name="password" type="password" autoComplete="current-password" required />
        {error && <Notice tone="error">{errorMessage(error)}</Notice>}
        <Button type="submit" disabled={isLoading}>
          Giriş yap
        </Button>
      </form>
      <p>
        <Link to="/sifremi-unuttum">Şifremi unuttum</Link>
      </p>
      <GoogleButton errorPath="/giris" />
      <p>
        Hesabın yok mu? <Link to="/kayit">Kayıt ol</Link>
      </p>
    </GuestPanel>
  );
}
