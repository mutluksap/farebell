import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "@flight-radar/shared";
import type { FormEvent } from "react";
import { errorMessage } from "../../app/errorMessage.ts";
import { Button } from "../../components/Button.tsx";
import { Notice } from "../../components/Notice.tsx";
import { TextField } from "../../components/TextField.tsx";
import { appUrl } from "../auth/appUrl.ts";
import { useChangePasswordMutation, useRequestPasswordResetMutation } from "../auth/authApi.ts";
import { formValue } from "../auth/formValue.ts";
import { Section } from "../../components/Section.tsx";

export function PasswordSection({ email, hasPassword }: { email: string; hasPassword: boolean }) {
  return (
    <Section title="Şifre">
      {hasPassword ? <ChangePassword email={email} /> : <SetPassword email={email} />}
    </Section>
  );
}

function ChangePassword({ email }: { email: string }) {
  const [changePassword, { isLoading, isSuccess, error }] = useChangePasswordMutation();

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const result = await changePassword({
      currentPassword: formValue(form, "currentPassword"),
      newPassword: formValue(form, "newPassword"),
    });
    if (!result.error) form.reset();
  }

  return (
    <form onSubmit={handleSubmit}>
      {/* Lets password managers know which account is being updated. */}
      <input type="email" autoComplete="username" value={email} readOnly hidden />
      <TextField label="Mevcut şifre" name="currentPassword" type="password" autoComplete="current-password" required />
      <TextField
        label="Yeni şifre"
        name="newPassword"
        type="password"
        autoComplete="new-password"
        hint={`En az ${PASSWORD_MIN_LENGTH} karakter.`}
        minLength={PASSWORD_MIN_LENGTH}
        maxLength={PASSWORD_MAX_LENGTH}
        required
      />
      {error && <Notice tone="error">{errorMessage(error)}</Notice>}
      {isSuccess && <Notice tone="success">Şifren değişti. Diğer cihazlardaki oturumlar kapatıldı.</Notice>}
      <Button type="submit" disabled={isLoading}>
        Şifreyi değiştir
      </Button>
    </form>
  );
}

function SetPassword({ email }: { email: string }) {
  const [requestReset, { isLoading, isSuccess, error }] = useRequestPasswordResetMutation();

  return (
    <>
      <p>Henüz şifren yok. Belirlemen için e-postana bir bağlantı gönderelim.</p>
      <Button
        variant="secondary"
        onClick={() => requestReset({ email, redirectTo: appUrl("/sifre-sifirla") })}
        disabled={isLoading}
      >
        Şifre belirle
      </Button>
      {isSuccess && <Notice tone="success">Bağlantıyı {email} adresine gönderdik.</Notice>}
      {error && <Notice tone="error">{errorMessage(error)}</Notice>}
    </>
  );
}
