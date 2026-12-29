import { NavLink, Outlet } from "react-router";
import { Shell } from "../../components/Shell.tsx";
import { usePushSync } from "../../features/profile/usePushSync.ts";
import styles from "./AppLayout.module.scss";

export function AppLayout() {
  usePushSync();

  return (
    <Shell
      nav={
        <nav aria-label="Ana menü">
          <NavLink to="/profil" className={styles.profile} aria-label="Profil">
            <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
              <circle cx="10" cy="6" r="4" />
              <path d="M2 19q0-7 8-7t8 7z" />
            </svg>
          </NavLink>
        </nav>
      }
    >
      <Outlet />
    </Shell>
  );
}
