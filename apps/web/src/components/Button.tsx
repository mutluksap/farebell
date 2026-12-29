import type { ComponentProps } from "react";
import styles from "./Button.module.scss";

type Props = ComponentProps<"button"> & { variant?: "primary" | "secondary" | "danger" };

export function Button({ variant = "primary", type = "button", className, ...props }: Props) {
  return <button type={type} className={[styles.button, styles[variant], className].join(" ")} {...props} />;
}
