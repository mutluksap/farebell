import { useRef, type FormEvent } from "react";
import { useDispatch } from "react-redux";
import { useNavigate } from "react-router";
import { api } from "../../app/api.ts";
import { errorMessage } from "../../app/errorMessage.ts";
import { Button } from "../../components/Button.tsx";
import dialogStyles from "../../components/Dialog.module.scss";
import { Notice } from "../../components/Notice.tsx";
import { Section } from "../../components/Section.tsx";
import { TextField } from "../../components/TextField.tsx";
import { formValue } from "../auth/formValue.ts";
import { useDeleteAccountMutation } from "./profileApi.ts";
import { getSubscription } from "./push.ts";

export function DeleteAccountSection({ hasPassword }: { hasPassword: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const [deleteAccount, { isLoading, error, reset }] = useDeleteAccountMutation();
  const dispatch = useDispatch();
  const navigate = useNavigate();

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const password = hasPassword ? formValue(event.currentTarget, "password") : undefined;
    const result = await deleteAccount({ password });
    if (result.error) return;
    await getSubscription().then((subscription) => subscription?.unsubscribe()).catch(() => {});
    dispatch(api.util.resetApiState());
    navigate("/giris", { replace: true, state: { notice: "Hesabın silindi." } });
  }

  function handleClose() {
    form.current?.reset();
    reset();
  }

  return (
    <Section title="Hesabı sil">
      <p>Hesabın ve bütün verilerin silinir.</p>
      <Button variant="danger" onClick={() => dialog.current?.showModal()}>
        Hesabımı sil
      </Button>
      <dialog ref={dialog} className={dialogStyles.dialog} aria-labelledby="delete-title" onClose={handleClose}>
        <form ref={form} onSubmit={handleSubmit}>
          <h2 id="delete-title">Hesabın silinsin mi?</h2>
          <p>Hesabın ve bütün verilerin kalıcı olarak silinir. Bu işlem geri alınamaz.</p>
          {hasPassword && (
            <TextField label="Şifren" name="password" type="password" autoComplete="current-password" required />
          )}
          {error && <Notice tone="error">{errorMessage(error)}</Notice>}
          <div className={dialogStyles.actions}>
            {/* First button on purpose: without a password field the dialog focuses it when opened. */}
            <Button variant="secondary" onClick={() => dialog.current?.close()}>
              Vazgeç
            </Button>
            <Button type="submit" variant="danger" disabled={isLoading}>
              Kalıcı olarak sil
            </Button>
          </div>
        </form>
      </dialog>
    </Section>
  );
}
