import { type Alert, type AlertStatus, formatDate, type NearbyFare, tripText } from "@flight-radar/shared";
import { nightsBetween } from "./tripDates.ts";

const time = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
export const formatTime = (iso: string): string => time.format(new Date(iso));

export const statusNames: Record<AlertStatus, string> = {
  active: "Aktif",
  paused: "Duraklatıldı",
  expired: "Süresi doldu",
};

export const SEARCH_WINDOW_MS = 2 * 60 * 1000;

/** Until when a first price is expected right away, 0 if none is. */
export function searchDeadline(alert: Alert): number {
  if (alert.status === "expired" || alert.lastCheckedAt !== null) return 0;
  return Date.parse(alert.createdAt) + SEARCH_WINDOW_MS;
}

export function checkMessage(alert: Alert, now: number): string | null {
  const deadline = searchDeadline(alert);
  if (now < deadline) return "Fiyat aranıyor…";
  if (deadline) return alert.status === "active" ? "İlk fiyat kontrolü bekleniyor" : null; // paused ones are not checked
  if (alert.lastStatus === "no_flights") return "Bu tarihte uçuş bulunamadı";
  if (alert.lastStatus === "error" || alert.lastStatus === "busy") return "Son kontrolde fiyat alınamadı";
  return null;
}

export function httpsUrl(url: string | null): string | null {
  return url?.startsWith("https://") ? url : null;
}

/** "25 Oca 2027" or "25 Oca – 1 Şub 2027" */
export const nearbyDateText = (fare: NearbyFare): string =>
  fare.returnDate === null ? formatDate(fare.departDate) : tripText(fare);

/** "2 gün erken" or "1 gün geç" */
export function shiftText(alert: Pick<Alert, "departDate">, fare: Pick<NearbyFare, "departDate">): string {
  const days = nightsBetween(alert.departDate, fare.departDate);
  return `${Math.abs(days)} gün ${days < 0 ? "erken" : "geç"}`;
}

/** What to say when there is no cheaper ticket to show. */
export function nearbyMessage({ nearby, status, lastStatus }: Alert, isLate: boolean): string | null {
  if (!nearby || nearby.fares.length > 0) return null;
  if (nearby.status === "complete") {
    const noFlights = lastStatus === "no_flights";
    return noFlights ? "Yakın tarihlerde de uçuş yok." : "Yakın tarihlerde belirgin şekilde daha ucuz bilet yok.";
  }
  if (status !== "active") return "Alarm duraklatıldığı için yakın tarihlere bakmıyoruz.";
  if (nearby.status === "incomplete") return "Yakın tarihlerin fiyatını alamadık, bir saat içinde yeniden deneyeceğiz.";
  return isLate ? "Yakın tarihlere bir saat içinde bakacağız." : "Yakın tarihlere bakıyoruz…";
}

export const transferText = (transfers: number): string => (transfers === 0 ? "Direkt" : `${transfers} aktarma`);
