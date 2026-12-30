import type { SessionUser } from "@flight-radar/shared";
import { useState } from "react";
import styles from "./Avatar.module.scss";
import { photoUrl } from "./photo.ts";

/** Fills the round frame around it with the user's photo, or with a figure if there is none. */
export function Avatar({ user }: { user: SessionUser | undefined }) {
  const [broken, setBroken] = useState<string>();
  const url = user && photoUrl(user);

  if (!url || url === broken) {
    return (
      <svg className={styles.figure} viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
        <circle cx="10" cy="6" r="4" />
        <path d="M2 19q0-7 8-7t8 7z" />
      </svg>
    );
  }
  // Google does not need to know which page its picture is on.
  return <img className={styles.photo} src={url} alt="" referrerPolicy="no-referrer" onError={() => setBroken(url)} />;
}
