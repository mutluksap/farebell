import { alertInputError, alertInputSchema, type Airport, type Alert, type AlertInput } from "@flight-radar/shared";
import { alertMessages } from "../../app/errorMessage.ts";

export interface AlertFormValues {
  origin: Airport | null;
  destination: Airport | null;
  departDate: string;
  returnDate: string;
  adults: number;
  directOnly: boolean;
  withBag: boolean;
  flexibleDates: boolean;
  targetPrice: string;
}

export type AlertFormErrors = Partial<Record<keyof AlertInput, string>>;

export const emptyForm: AlertFormValues = {
  origin: null,
  destination: null,
  departDate: "",
  returnDate: "",
  adults: 1,
  directOnly: false,
  withBag: false,
  flexibleDates: false,
  targetPrice: "",
};

export const formFromAlert = (alert: Alert): AlertFormValues => ({
  origin: alert.origin,
  destination: alert.destination,
  departDate: alert.departDate,
  returnDate: alert.returnDate ?? "",
  adults: alert.adults,
  directOnly: alert.directOnly,
  withBag: alert.withBag,
  flexibleDates: alert.flexibleDates,
  targetPrice: alert.targetPriceTotal === null ? "" : String(alert.targetPriceTotal),
});

/** Only what the user changed is sent, so the form does not undo an edit made on another device meanwhile. */
export function changedFields(before: Alert, input: AlertInput): Partial<AlertInput> {
  const old: AlertInput = { ...before, origin: before.origin.code, destination: before.destination.code };
  return Object.fromEntries(Object.entries(input).filter(([field, value]) => old[field as keyof AlertInput] !== value));
}

/** null = empty, NaN = not a whole amount. "8.000" is eight thousand here, never eight. */
export function parseTargetPrice(text: string): number | null {
  const value = text.trim();
  if (!value) return null;
  return /^(\d+|\d{1,3}(\.\d{3})+)$/.test(value) ? Number(value.replaceAll(".", "")) : NaN;
}

const fieldMessages: AlertFormErrors = {
  origin: "Listeden bir havalimanı seç.",
  destination: "Listeden bir havalimanı seç.",
  departDate: "Gidiş tarihini seç.",
  returnDate: "Geçerli bir tarih seç.",
  targetPriceTotal: "Tam TL olarak yaz, örneğin 8000.",
};

const crossFieldFor = {
  same_place: "destination",
  departure_in_past: "departDate",
  return_before_departure: "returnDate",
} as const;

export function parseAlertForm(
  values: AlertFormValues,
  today?: string,
): { input: AlertInput } | { errors: AlertFormErrors } {
  const parsed = alertInputSchema.safeParse({
    origin: values.origin?.code,
    destination: values.destination?.code,
    departDate: values.departDate,
    returnDate: values.returnDate || null,
    adults: values.adults,
    directOnly: values.directOnly,
    withBag: values.withBag,
    flexibleDates: values.flexibleDates,
    targetPriceTotal: parseTargetPrice(values.targetPrice),
  });
  if (!parsed.success) {
    const errors: AlertFormErrors = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path[0] as keyof AlertInput;
      errors[field] = fieldMessages[field];
    }
    return { errors };
  }
  const error = alertInputError(parsed.data, today);
  return error ? { errors: { [crossFieldFor[error]]: alertMessages[error] } } : { input: parsed.data };
}
