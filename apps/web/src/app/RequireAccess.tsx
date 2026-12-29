import { Navigate, Outlet, useLocation } from "react-router";
import { LoadError } from "../components/LoadError.tsx";
import { Loading } from "../components/Loading.tsx";
import { useSession } from "../features/auth/useSession.ts";
import { redirectFor, type Access } from "./redirect.ts";
import styles from "./RequireAccess.module.scss";

export function RequireAccess({ access }: { access: Access }) {
  const from = (useLocation().state as { from?: string } | null)?.from;
  const { data: session, error, refetch } = useSession();

  if (session === undefined) {
    if (!error) return <Loading />;
    return (
      <main className={styles.error}>
        <LoadError error={error} onRetry={refetch} />
      </main>
    );
  }

  const target = redirectFor(access, session !== null, from);
  return target ? <Navigate to={target} replace /> : <Outlet />;
}
