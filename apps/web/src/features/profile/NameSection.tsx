import type { FormEvent } from "react";
import { errorMessage } from "../../app/errorMessage.ts";
import { Button } from "../../components/Button.tsx";
import { Notice } from "../../components/Notice.tsx";
import { TextField } from "../../components/TextField.tsx";
import { useUpdateUserMutation } from "../auth/authApi.ts";
import { formValue } from "../auth/formValue.ts";
import { Section } from "../../components/Section.tsx";

export function NameSection({ name }: { name: string }) {
  const [updateUser, { isLoading, isSuccess, error }] = useUpdateUserMutation();

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    updateUser({ name: formValue(event.currentTarget, "name").trim() });
  }

  return (
    <Section title="Bilgilerin">
      <form onSubmit={handleSubmit}>
        <TextField label="Ad" name="name" autoComplete="name" defaultValue={name} required pattern=".*\S.*" />
        {error && <Notice tone="error">{errorMessage(error)}</Notice>}
        {isSuccess && <Notice tone="success">Adın kaydedildi.</Notice>}
        <Button type="submit" disabled={isLoading}>
          Kaydet
        </Button>
      </form>
    </Section>
  );
}
