import { Navigate, Outlet, useLocation } from "react-router";
import { LoadError } from "../components/LoadError.tsx";
import { Loading } from "../components/Loading.tsx";
import { useSession } from "../features/auth/useSession.ts";
import { redirectFor, type Access } from "./redirect.ts";
import styles from "./RequireAccess.module.scss";

export function RequireAccess({ access }: { access: Access }) {
  const { pathname, search, state } = useLocation();
  const { data: session, error, refetch } = useSession();

  if (session === undefined) {
    return <main className={styles.screen}>{error ? <LoadError error={error} onRetry={refetch} /> : <Loading />}</main>;
  }

  const target = redirectFor(access, session !== null, (state as { from?: string } | null)?.from);
  if (!target) return <Outlet />;
  // A link in a mail opens its page after the sign-in.
  return <Navigate to={target} state={access === "user" ? { from: pathname + search } : null} replace />;
}
