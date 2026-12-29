import type { Alert } from "@flight-radar/shared";
import { useEffect, useState } from "react";
import { searchDeadline } from "./format.ts";

const NEARBY_WINDOW_MS = 5 * 60 * 1000;

/**
 * Polls every 3 seconds only while a price is being looked up. `now` moves when the time for the first
 * one is over. Nearby dates get 5 minutes, what is still missing then is left to the hourly job.
 */
export function useSearchWindow(alerts: Alert[]) {
  const deadline = Math.max(0, ...alerts.map(searchDeadline));
  const [now, setNow] = useState(Date.now);
  const waitsForNearby = alerts.some(
    ({ status, nearbyDates }) => status === "active" && nearbyDates?.some((date) => date.status === "searching"),
  );
  const [nearbyIsLate, setNearbyIsLate] = useState(false);

  useEffect(() => {
    if (!deadline) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.max(0, deadline - Date.now()) + 50);
    return () => clearTimeout(timer);
  }, [deadline]);

  useEffect(() => {
    if (!waitsForNearby) return;
    const timer = setTimeout(() => setNearbyIsLate(true), NEARBY_WINDOW_MS);
    return () => {
      clearTimeout(timer);
      setNearbyIsLate(false);
    };
  }, [waitsForNearby]);

  return { now, nearbyIsLate, pollingInterval: deadline > now || (waitsForNearby && !nearbyIsLate) ? 3000 : 0 };
}
