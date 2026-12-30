import { NavLink, Outlet } from "react-router";
import { Shell } from "../../components/Shell.tsx";
import { useSession } from "../../features/auth/useSession.ts";
import { Avatar } from "../../features/profile/Avatar.tsx";
import { usePushSync } from "../../features/profile/usePushSync.ts";
import styles from "./AppLayout.module.scss";

export function AppLayout() {
  usePushSync();
  const user = useSession().data?.user;

  return (
    <Shell
      nav={
        <nav aria-label="Ana menü">
          <NavLink to="/profil" className={styles.profile} aria-label="Profil">
            <Avatar user={user} />
          </NavLink>
        </nav>
      }
    >
      <Outlet />
    </Shell>
  );
}
