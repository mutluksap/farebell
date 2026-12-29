import { useEffect, useState } from "react";
import { errorMessage } from "../../app/errorMessage.ts";
import { Notice } from "../../components/Notice.tsx";
import styles from "../../components/Toggle.module.scss";
import { useAddPushDeviceMutation, useRemovePushDeviceMutation } from "./profileApi.ts";
import { getSubscription, pushProblem, subscribe, toDevice } from "./push.ts";

export const pushLabel = "Fiyat düşünce bu cihaza bildirim gönder";

const problems = {
  add_to_home_screen:
    "iPhone'da bildirim almak için uygulamayı ana ekrana ekle: Safari'de Paylaş düğmesine, sonra Ana Ekrana Ekle'ye dokun. Uygulamayı oradan açıp bu sayfaya geri dön.",
  update_ios: "Bildirim almak için telefonunu iOS 16.4 veya daha yeni bir sürüme güncelle.",
  unsupported: "Bu tarayıcı bildirim göstermeyi desteklemiyor.",
};

/** Notifications on this device. Every phone and browser is turned on by itself. */
export function PushToggle({ pushKey }: { pushKey: string }) {
  const [problem] = useState(pushProblem);
  const [isOn, setIsOn] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [addDevice] = useAddPushDeviceMutation();
  const [removeDevice] = useRemovePushDeviceMutation();

  useEffect(() => {
    getSubscription().then((subscription) => setIsOn(subscription !== null), () => {});
  }, []);

  if (problem) return <p>{problems[problem]}</p>;

  async function turnOn() {
    const subscription = await subscribe(pushKey);
    if (!subscription) {
      setError("Bildirimlere izin verilmedi. Cihazının ayarlarından Uçuş Alarmı'nın bildirimlerini açıp tekrar dene.");
      return;
    }
    const result = await addDevice(toDevice(subscription, true));
    if (result.error) {
      await subscription.unsubscribe();
      setError(errorMessage(result.error));
    } else setIsOn(true);
  }

  async function turnOff() {
    const subscription = await getSubscription();
    if (subscription) {
      const result = await removeDevice({ endpoint: subscription.endpoint });
      if (result.error) return setError(errorMessage(result.error));
      await subscription.unsubscribe();
    }
    setIsOn(false);
  }

  async function handleChange() {
    if (isBusy) return;
    setIsBusy(true);
    setError(null);
    try {
      await (isOn ? turnOff() : turnOn());
    } catch {
      setError("Değişiklik yapılamadı. İnternetini kontrol edip tekrar dene.");
    }
    setIsBusy(false);
  }

  return (
    <>
      <label className={styles.toggle}>
        {/* Not `disabled`: that would take the keyboard focus away on every change. */}
        <input type="checkbox" checked={isOn} aria-disabled={isBusy} onChange={handleChange} />
        {pushLabel}
      </label>
      {isBusy && !isOn && <p role="status">Açılıyor…</p>}
      {error && <Notice tone="error">{error}</Notice>}
    </>
  );
}
