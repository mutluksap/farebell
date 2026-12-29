import type { Alert } from "@flight-radar/shared";
import { useEffect, useState } from "react";
import { searchDeadline } from "./format.ts";

/** Polls every 3 seconds only while a first price is expected. `now` moves when that time is over. */
export function useSearchWindow(alerts: Alert[]) {
  const deadline = Math.max(0, ...alerts.map(searchDeadline));
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    if (!deadline) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.max(0, deadline - Date.now()) + 50);
    return () => clearTimeout(timer);
  }, [deadline]);

  return { now, pollingInterval: deadline > now ? 3000 : 0 };
}
