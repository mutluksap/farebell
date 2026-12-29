import { Navigate, Outlet, useLocation } from "react-router";
import { LoadError } from "../components/LoadError.tsx";
import { AuthPanel } from "../features/auth/AuthPanel.tsx";
import { useSession } from "../features/auth/useSession.ts";
import { redirectFor, type Access } from "./redirect.ts";

/** While the session loads, the pages show their own outline. They ask for nothing before it is there. */
export function RequireAccess({ access }: { access: Access }) {
  const { pathname, search, state } = useLocation();
  const { data: session, error, refetch } = useSession();

  if (session === undefined) {
    if (!error) return <Outlet />;
    return (
      <AuthPanel title="Sayfa açılamadı">
        <LoadError error={error} onRetry={refetch} />
      </AuthPanel>
    );
  }

  const target = redirectFor(access, session !== null, (state as { from?: string } | null)?.from);
  if (!target) return <Outlet />;
  // A link in a mail opens its page after the sign-in.
  return <Navigate to={target} state={access === "user" ? { from: pathname + search } : null} replace />;
}
