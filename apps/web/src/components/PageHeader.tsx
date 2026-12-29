import type { ReactNode } from "react";
import { Link } from "react-router";
import { FlightPicture } from "./FlightPicture.tsx";
import { PageTitle } from "./PageTitle.tsx";
import styles from "./PageHeader.module.scss";

type Props = {
  title: string; // of the browser tab
  children?: ReactNode; // content of the heading, if it is not the title
  picture?: boolean;
  back?: boolean;
  action?: ReactNode;
};

export function PageHeader({ title, children = title, picture = false, back = false, action }: Props) {
  return (
    <div className={picture ? `${styles.header} ${styles.picture}` : styles.header}>
      <PageTitle>{title}</PageTitle>
      <div className={styles.content}>
        {picture && <FlightPicture />}
        {back && (
          <Link to="/" className={styles.back}>
            <span aria-hidden="true">‹ </span>Alarmlarım
          </Link>
        )}
        <h1>{children}</h1>
        {action}
      </div>
    </div>
  );
}
