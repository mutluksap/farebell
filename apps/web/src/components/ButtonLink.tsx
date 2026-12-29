import { Link, type LinkProps } from "react-router";
import styles from "./Button.module.scss";

export function ButtonLink({ variant = "primary", ...props }: LinkProps & { variant?: "primary" | "secondary" }) {
  return <Link className={`${styles.button} ${styles[variant]}`} {...props} />;
}
