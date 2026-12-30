import type { Alert } from "@flight-radar/shared";
import { Bone } from "../../components/Loading.tsx";
import styles from "./alerts.module.scss";
import { useGetPriceHistoryQuery } from "./alertsApi.ts";
import { hasPriceComment, priceComment } from "./format.ts";

const kindStyles = { lowest: styles.saving, other: styles.comment, too_early: styles.muted };

/** One line under the price, from the same answer as the chart. That one also shows the error, if any. */
export function PriceComment({ alert, now }: { alert: Alert; now: number }) {
  const { id, lastCheckedAt: checkedAt, latestFare: fare } = alert;
  // Not `data`: until the new history is there, that is the one from before the latest price.
  const { currentData: history, isError } = useGetPriceHistoryQuery({ id, checkedAt });
  if (!fare || !hasPriceComment(alert, now) || (isError && !history)) return null;

  const comment = history && priceComment(fare, history);
  return <p className={kindStyles[comment?.kind ?? "other"]}>{comment ? comment.text : <Bone width="80%" />}</p>;
}
