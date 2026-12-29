import type { Alert, AlertStatus } from "@flight-radar/shared";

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

export const transferText = (transfers: number): string => (transfers === 0 ? "Direkt" : `${transfers} aktarma`);
