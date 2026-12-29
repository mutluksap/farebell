/** The calculations of the trip calendar. Dates are "YYYY-MM-DD" and months "YYYY-MM", both comparable as text. */

const DAY_MS = 24 * 60 * 60 * 1000;
const iso = (time: number) => new Date(time).toISOString().slice(0, 10);

export const addDays = (date: string, days: number): string => iso(Date.parse(date) + days * DAY_MS);
export const nightsBetween = (from: string, to: string): number => (Date.parse(to) - Date.parse(from)) / DAY_MS;
export const monthOf = (date: string): string => date.slice(0, 7);
/** 0 = Monday */
export const weekday = (date: string): number => (new Date(date).getUTCDay() + 6) % 7;

/** The same day in another month, or the last day of that month if it is shorter. */
export function addMonths(date: string, months: number): string {
  const [year, month, day] = date.split("-").map(Number) as [number, number, number];
  const lastDay = new Date(Date.UTC(year, month + months, 0)).getUTCDate();
  return iso(Date.UTC(year, month - 1 + months, Math.min(day, lastDay)));
}

/** The days of a month in weeks from Monday to Sunday, `null` where a week belongs to another month. */
export function weeksOf(month: string): (string | null)[][] {
  const first = `${month}-01`;
  const days = nightsBetween(first, addMonths(first, 1));
  const cells = [
    ...Array<null>(weekday(first)).fill(null),
    ...Array.from({ length: days }, (_, i) => addDays(first, i)),
  ];
  return Array.from({ length: Math.ceil(cells.length / 7) }, (_, week) =>
    Array.from({ length: 7 }, (_, i) => cells[week * 7 + i] ?? null),
  );
}

export interface TripDraft {
  roundTrip: boolean;
  depart: string; // "" = not chosen
  return: string;
  picking: "depart" | "return"; // what the next click on a day sets
}

export function startDraft(depart: string, returnDate: string, picking: TripDraft["picking"], min: string): TripDraft {
  // Dates that are over have to be chosen again.
  const roundTrip = !depart || returnDate !== "" || picking === "return";
  if (!depart || depart < min) return { roundTrip, depart: "", return: "", picking: "depart" };
  return { roundTrip, depart, return: returnDate, picking };
}

export function pickDay(draft: TripDraft, day: string): TripDraft {
  const { roundTrip, depart, picking } = draft;
  if (!roundTrip) return { ...draft, depart: day, return: "" };
  if (picking === "return" && depart && day >= depart) return { ...draft, return: day };
  const keepReturn = picking === "depart" && draft.return >= day;
  return { ...draft, depart: day, return: keepReturn ? draft.return : "", picking: "return" };
}

export const setRoundTrip = (draft: TripDraft, roundTrip: boolean): TripDraft => ({
  ...draft,
  roundTrip,
  return: roundTrip ? draft.return : "",
  picking: roundTrip && draft.depart ? "return" : "depart",
});

export const isComplete = ({ roundTrip, depart, return: back }: TripDraft): boolean =>
  depart !== "" && (!roundTrip || back !== "");

/** The text of the button that closes the calendar. */
export function doneText(draft: TripDraft): string {
  if (!draft.depart) return "Gidiş tarihini seç";
  if (!draft.roundTrip) return "Tamam";
  if (!draft.return) return "Dönüş tarihini seç";
  const nights = nightsBetween(draft.depart, draft.return);
  return nights ? `Tamam, ${nights} gece` : "Tamam, aynı gün dönüş";
}
