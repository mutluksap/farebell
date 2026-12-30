import { formatPrice, MAX_ADULTS, MIN_BAG_KG, NEARBY_DAYS, todayInIstanbul, type Alert } from "@flight-radar/shared";
import { useId, useState, type FormEvent } from "react";
import { flushSync } from "react-dom";
import { useNavigate, useParams } from "react-router";
import { errorMessage } from "../../app/errorMessage.ts";
import { Button } from "../../components/Button.tsx";
import { ButtonLink } from "../../components/ButtonLink.tsx";
import { LoadError } from "../../components/LoadError.tsx";
import { Bone, Loading } from "../../components/Loading.tsx";
import { Notice } from "../../components/Notice.tsx";
import { PageHeader } from "../../components/PageHeader.tsx";
import { TextField } from "../../components/TextField.tsx";
import fieldStyles from "../../components/TextField.module.scss";
import toggleStyles from "../../components/Toggle.module.scss";
import { useSession } from "../auth/useSession.ts";
import { AirportCombobox } from "./AirportCombobox.tsx";
import { changedFields, emptyForm, formFromAlert, parseAlertForm, parseTargetPrice, type AlertFormErrors } from "./alertForm.ts";
import { AlertNotFound } from "./AlertNotFound.tsx";
import styles from "./alerts.module.scss";
import { useCreateAlertMutation, useGetAlertQuery, useUpdateAlertMutation } from "./alertsApi.ts";
import { TripDates } from "./TripDates.tsx";
import { VerifyEmailNotice } from "./VerifyEmailNotice.tsx";

export function AlertFormPage() {
  const { id } = useParams();
  return id ? <EditAlert key={id} id={id} /> : <NewAlert />;
}

function NewAlert() {
  const user = useSession().data?.user;
  return (
    <>
      <PageHeader title="Yeni alarm" />
      {!user ? (
        <Loading>
          <FormSkeleton />
        </Loading>
      ) : user.emailVerified ? (
        <AlertForm />
      ) : (
        <VerifyEmailNotice email={user.email} />
      )}
    </>
  );
}

function EditAlert({ id }: { id: string }) {
  const signedIn = Boolean(useSession().data);
  // Not `data`, which keeps the previous user's alert when the session changes.
  const { currentData: alert, error, refetch } = useGetAlertQuery(id, { skip: !signedIn, refetchOnMountOrArgChange: true });

  if (error && "status" in error && error.status === 404) return <AlertNotFound />;

  return (
    <>
      <PageHeader title="Alarmı düzenle" />
      {alert ? (
        <AlertForm alert={alert} />
      ) : error ? (
        <LoadError error={error} onRetry={refetch} />
      ) : (
        <Loading>
          <p className={styles.muted}>
            <Bone width="100%" />
            <Bone width="60%" />
          </p>
          <FormSkeleton />
        </Loading>
      )}
    </>
  );
}

const FormSkeleton = () => (
  <>
    <div className={styles.route}>
      <Bone height="3.75rem" />
      <Bone height="3.75rem" />
    </div>
    <Bone height="3.75rem" />
    <Bone height="3.75rem" />
    <Bone height="3.25rem" />
  </>
);

function AlertForm({ alert: loaded }: { alert?: Alert }) {
  const adultsId = useId();
  const bagHintId = useId();
  const flexibleHintId = useId();
  const [alert] = useState(loaded); // as it was when the form was filled
  const [values, setValues] = useState(() => (alert ? formFromAlert(alert) : emptyForm));
  const [errors, setErrors] = useState<AlertFormErrors>({});
  const [create, creation] = useCreateAlertMutation();
  const [update, updating] = useUpdateAlertMutation();
  const navigate = useNavigate();
  const today = todayInIstanbul();
  const busy = creation.isLoading || updating.isLoading;
  const serverError = creation.error ?? updating.error;
  const target = parseTargetPrice(values.targetPrice);

  function set<K extends keyof typeof values>(key: K, value: (typeof values)[K]) {
    setValues((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({
      ...current,
      [key === "targetPrice" ? "targetPriceTotal" : key]: undefined,
      // It can also be wrong because of the origin.
      ...(key === "origin" && { destination: undefined }),
    }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const result = parseAlertForm(values, today);
    if ("errors" in result) {
      flushSync(() => setErrors(result.errors));
      form.querySelector<HTMLElement>('[aria-invalid="true"], [data-invalid]')?.focus();
      return;
    }
    setErrors({});
    const saved = alert ? await update({ id: alert.id, changes: changedFields(alert, result.input) }) : await create(result.input);
    if (!saved.error) navigate(`/alarm/${saved.data.id}`, { replace: true });
  }

  return (
    <form className={styles.form} onSubmit={handleSubmit} noValidate>
      {alert && <p className={styles.muted}>Rota, tarih, yolcu, direkt veya valiz seçimini değiştirirsen fiyat geçmişi baştan başlar.</p>}
      <div className={styles.route}>
        <AirportCombobox label="Nereden" value={values.origin} error={errors.origin} onChange={(v) => set("origin", v)} />
        <AirportCombobox
          label="Nereye"
          value={values.destination}
          error={errors.destination}
          onChange={(v) => set("destination", v)}
        />
      </div>
      <TripDates
        departDate={values.departDate}
        returnDate={values.returnDate}
        min={today}
        departError={errors.departDate}
        returnError={errors.returnDate}
        onChange={(departDate, returnDate) => {
          set("departDate", departDate);
          set("returnDate", returnDate);
        }}
      />
      <div className={fieldStyles.field}>
        <label htmlFor={adultsId}>Yolcu</label>
        <select id={adultsId} value={values.adults} onChange={(event) => set("adults", Number(event.target.value))}>
          {Array.from({ length: MAX_ADULTS }, (_, i) => (
            <option key={i} value={i + 1}>
              {i + 1} yetişkin
            </option>
          ))}
        </select>
      </div>
      <label className={toggleStyles.toggle}>
        <input type="checkbox" checked={values.directOnly} onChange={(event) => set("directOnly", event.target.checked)} />
        Yalnızca direkt uçuşlar
      </label>
      <div>
        <label className={toggleStyles.toggle}>
          <input
            type="checkbox"
            checked={values.withBag}
            aria-describedby={bagHintId}
            onChange={(event) => set("withBag", event.target.checked)}
          />
          Valizli bilet ara
        </label>
        <p id={bagHintId} className={styles.muted}>
          Kişi başı en az {MIN_BAG_KG} kg valiz içeren en ucuz bilete bakarız. Hedef fiyata da valiz dahildir.
        </p>
      </div>
      <div>
        <label className={toggleStyles.toggle}>
          <input
            type="checkbox"
            checked={values.flexibleDates}
            aria-describedby={flexibleHintId}
            onChange={(event) => set("flexibleDates", event.target.checked)}
          />
          Tarihlerim esnek
        </label>
        <p id={flexibleHintId} className={styles.muted}>
          {NEARBY_DAYS} gün öncesine ve sonrasına kadar bakarız{values.returnDate && ", kalış süren aynı kalır"}. Fiyatları
          alarmın içinde gösteririz, bunlar için bildirim göndermeyiz.
        </p>
      </div>
      <TextField
        label="Hedef fiyat (TL, isteğe bağlı)"
        inputMode="numeric"
        autoComplete="off"
        value={values.targetPrice}
        error={errors.targetPriceTotal}
        hint={
          target && values.adults > 1
            ? `Tüm yolcuların toplamı. Kişi başı ${formatPrice(target / values.adults)}.`
            : "Tüm yolcuların toplamı. Boşsa her belirgin düşüşte haber veririz."
        }
        onChange={(event) => set("targetPrice", event.target.value)}
      />
      {serverError && <Notice tone="error">{errorMessage(serverError)}</Notice>}
      <div className={styles.actions}>
        <Button type="submit" disabled={busy}>
          {alert ? "Kaydet" : "Alarm kur"}
        </Button>
        <ButtonLink variant="secondary" to={alert ? `/alarm/${alert.id}` : "/"}>
          Vazgeç
        </ButtonLink>
      </div>
    </form>
  );
}
