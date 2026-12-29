import { useDispatch } from "react-redux";
import { Link, NavLink, Outlet, useNavigate } from "react-router";
import { Notice } from "../../components/Notice.tsx";
import { useSignOutMutation } from "../../features/auth/authApi.ts";
import { api } from "../api.ts";
import { errorMessage } from "../errorMessage.ts";
import styles from "./AppLayout.module.scss";

export function AppLayout() {
  const [signOut, { isLoading, error }] = useSignOutMutation();
  const dispatch = useDispatch();
  const navigate = useNavigate();

  async function handleSignOut() {
    const result = await signOut();
    if (result.error) return;
    dispatch(api.util.resetApiState());
    navigate("/giris", { replace: true });
  }

  return (
    <>
      <header className={styles.header}>
        <div className={styles.bar}>
          <Link to="/" className={styles.brand}>
            Uçuş Fiyat Alarmı
          </Link>
          <nav className={styles.nav} aria-label="Ana menü">
            <NavLink to="/" end>
              Alarmlarım
            </NavLink>
            <NavLink to="/profil">Profil</NavLink>
            <button type="button" onClick={handleSignOut} disabled={isLoading}>
              Çıkış
            </button>
          </nav>
        </div>
      </header>
      <main className={styles.page}>
        {error && <Notice tone="error">{errorMessage(error)}</Notice>}
        <Outlet />
      </main>
    </>
  );
}
