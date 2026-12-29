import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "@flight-radar/shared";
import type { FormEvent } from "react";
import { useDispatch } from "react-redux";
import { Link, useNavigate, useSearchParams } from "react-router";
import { api } from "../../app/api.ts";
import { errorMessage } from "../../app/errorMessage.ts";
import { Button } from "../../components/Button.tsx";
import { Notice } from "../../components/Notice.tsx";
import { TextField } from "../../components/TextField.tsx";
import { useSignUpMutation } from "./authApi.ts";
import { formValue } from "./formValue.ts";
import { GoogleButton } from "./GoogleButton.tsx";
import { GuestPanel } from "./GuestPanel.tsx";
import { socialErrorMessage } from "./socialError.ts";

export function RegisterPage() {
  const [signUp, { isLoading, error }] = useSignUpMutation();
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const socialError = useSearchParams()[0].get("error");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const result = await signUp({
      name: formValue(form, "name").trim(),
      email: formValue(form, "email"),
      password: formValue(form, "password"),
    });
    if (result.error) return;
    // Leave the guest-only route before the session reloads as signed in.
    await navigate("/eposta-dogrula", { replace: true });
    dispatch(api.util.resetApiState());
  }

  return (
    <GuestPanel fields={3} title="Kayıt ol">
      {socialError && <Notice tone="error">{socialErrorMessage(socialError)}</Notice>}
      <form onSubmit={handleSubmit}>
        <TextField label="Ad" name="name" autoComplete="name" required pattern=".*\S.*" />
        <TextField label="E-posta" name="email" type="email" autoComplete="email" required />
        <TextField
          label="Şifre"
          name="password"
          type="password"
          autoComplete="new-password"
          hint={`En az ${PASSWORD_MIN_LENGTH} karakter.`}
          minLength={PASSWORD_MIN_LENGTH}
          maxLength={PASSWORD_MAX_LENGTH}
          required
        />
        {error && <Notice tone="error">{errorMessage(error)}</Notice>}
        <Button type="submit" disabled={isLoading}>
          Kayıt ol
        </Button>
      </form>
      <GoogleButton errorPath="/kayit" />
      <p>
        Hesabın var mı? <Link to="/giris">Giriş yap</Link>
      </p>
    </GuestPanel>
  );
}
