import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "@flight-radar/shared";
import type { FormEvent } from "react";
import { useDispatch } from "react-redux";
import { Link, useNavigate, useSearchParams } from "react-router";
import { api } from "../../app/api.ts";
import { errorCode, errorMessage } from "../../app/errorMessage.ts";
import { Button } from "../../components/Button.tsx";
import { Notice } from "../../components/Notice.tsx";
import { TextField } from "../../components/TextField.tsx";
import { useResetPasswordMutation } from "./authApi.ts";
import { AuthPanel } from "./AuthPanel.tsx";
import { formValue } from "./formValue.ts";

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const token = params.get("token");
  const [resetPassword, { isLoading, error }] = useResetPasswordMutation();
  const dispatch = useDispatch();
  const navigate = useNavigate();

  if (!token || params.has("error") || errorCode(error) === "INVALID_TOKEN") {
    return (
      <AuthPanel title="Yeni şifre">
        <Notice tone="error">Bağlantı geçersiz veya süresi dolmuş.</Notice>
        <p>
          <Link to="/sifremi-unuttum">Yeni bağlantı iste</Link>
        </p>
      </AuthPanel>
    );
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>, token: string) {
    event.preventDefault();
    const result = await resetPassword({ newPassword: formValue(event.currentTarget, "password"), token });
    if (result.error) return;
    dispatch(api.util.resetApiState());
    navigate("/giris", { replace: true, state: { notice: "Şifren değişti. Yeni şifrenle giriş yap." } });
  }

  return (
    <AuthPanel title="Yeni şifre">
      <form onSubmit={(event) => handleSubmit(event, token)}>
        <TextField
          label="Yeni şifre"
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
          Şifreyi kaydet
        </Button>
      </form>
    </AuthPanel>
  );
}
