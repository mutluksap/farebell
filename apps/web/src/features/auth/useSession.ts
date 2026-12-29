import { authApi } from "./authApi.ts";

export function useSession() {
  return authApi.useGetSessionQuery(undefined, { refetchOnFocus: true });
}
