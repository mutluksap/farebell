import styles from "./Logo.module.scss";

/** A ringing bell with a plane in it. The same drawing is in public/favicon.svg and public/apple-touch-icon.png. */
export const Logo = () => (
  <svg width="38" height="38" viewBox="0 0 32 32" aria-hidden="true">
    <path
      className={styles.bell}
      transform="rotate(12 16 16) translate(1.3 1.3) scale(.92)"
      d="M16 2.500C9.600 2.500 5.400 7 5.400 12.900c0 5-1.300 7.200-2.700 9-1 1.300-.2 3.100 1.500 3.100h23.600c1.700 0 2.500-1.800 1.500-3.100-1.400-1.800-2.700-4-2.700-9C26.600 7 22.400 2.500 16 2.500zM11.900 27h8.200c.4 0 .7.400.6.800a4.800 4.800 0 0 1-9.400 0c-.1-.4.200-.8.600-.8z"
    />
    <path
      className={styles.plane}
      transform="translate(16.5 14) rotate(-45) scale(.64)"
      d="M12 0 3-1.600-2-9h-3l2.400 7.400H-8l-2.600-3h-2L-11 0l-1.600 4.600h2l2.600-3h5.400L-5 9h3l5-7.400z"
    />
  </svg>
);
