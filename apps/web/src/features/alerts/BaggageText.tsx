import { baggageLines, type LatestFare } from "@flight-radar/shared";
import styles from "./alerts.module.scss";

export const BaggageText = ({ fare, adults }: { fare: LatestFare; adults: number }) =>
  baggageLines(fare.legs).map((line) => (
    <p key={line} className={styles.legText}>
      {line}
      {adults > 1 && " (kişi başı)"}
    </p>
  ));
