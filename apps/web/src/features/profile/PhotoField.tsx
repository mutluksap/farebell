import type { SessionUser } from "@flight-radar/shared";
import { useRef, useState, type ChangeEvent } from "react";
import { errorMessage } from "../../app/errorMessage.ts";
import { Button } from "../../components/Button.tsx";
import { Bone } from "../../components/Loading.tsx";
import { Notice } from "../../components/Notice.tsx";
import { Avatar } from "./Avatar.tsx";
import styles from "./PhotoField.module.scss";
import { photoUrl, squareJpeg } from "./photo.ts";
import { useRemovePhotoMutation, useSavePhotoMutation } from "./profileApi.ts";

type Result = { tone: "success" | "error"; text: string };

export function PhotoField({ user }: { user: SessionUser }) {
  const [savePhoto] = useSavePhotoMutation();
  const [removePhoto] = useRemovePhotoMutation();
  const [isBusy, setIsBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const choose = useRef<HTMLButtonElement>(null);
  const hasPhoto = photoUrl(user) !== null;

  async function run(work: () => Promise<Result>) {
    if (isBusy) return;
    setIsBusy(true);
    setResult(null);
    setResult(await work());
    setIsBusy(false);
  }

  async function save(file: File): Promise<Result> {
    const jpeg = await squareJpeg(file).catch(() => null);
    if (!jpeg) return { tone: "error", text: "Bu dosya fotoğraf olarak açılamadı. JPEG veya PNG seç." };
    const { error } = await savePhoto(jpeg);
    return error ? { tone: "error", text: errorMessage(error) } : { tone: "success", text: "Fotoğrafın kaydedildi." };
  }

  async function remove(): Promise<Result> {
    const { error } = await removePhoto();
    if (error) return { tone: "error", text: errorMessage(error) };
    choose.current?.focus(); // the button that has the focus is about to go
    return { tone: "success", text: "Fotoğrafın kaldırıldı." };
  }

  function handleChange({ currentTarget }: ChangeEvent<HTMLInputElement>) {
    const file = currentTarget.files?.[0];
    if (file) run(() => save(file));
    currentTarget.value = ""; // so that the same file can be chosen again
  }

  return (
    <>
      <div className={styles.row}>
        <div className={styles.frame}>
          <Avatar user={user} />
        </div>
        <div>
          <div className={styles.actions}>
            {/* Not `disabled`: that would take the keyboard focus away. */}
            <Button
              ref={choose}
              variant="secondary"
              aria-disabled={isBusy}
              onClick={() => isBusy || input.current?.click()}
              aria-label={hasPhoto ? "Fotoğrafı değiştir" : undefined}
            >
              {hasPhoto ? "Değiştir" : "Fotoğraf ekle"}
            </Button>
            {user.photoUpdatedAt && (
              <Button variant="secondary" aria-disabled={isBusy} onClick={() => run(remove)} aria-label="Fotoğrafı kaldır">
                Kaldır
              </Button>
            )}
          </div>
          {!user.photoUpdatedAt && user.image && <p className={styles.hint}>Google hesabındaki fotoğrafın.</p>}
        </div>
        <input ref={input} type="file" accept="image/*" hidden onChange={handleChange} />
      </div>
      {result && <Notice tone={result.tone}>{result.text}</Notice>}
    </>
  );
}

export const PhotoSkeleton = () => (
  <div className={styles.row}>
    <div className={styles.frame}>
      <Bone height="100%" />
    </div>
    <Bone width="8rem" height="3.25rem" />
  </div>
);
