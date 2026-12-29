import { createApi, fetchBaseQuery, type BaseQueryFn, type FetchArgs, type FetchBaseQueryError } from "@reduxjs/toolkit/query/react";

const fetchQuery = fetchBaseQuery({ baseUrl: "/api", timeout: 20_000 });

const baseQuery: BaseQueryFn<string | FetchArgs, unknown, FetchBaseQueryError> = async (args, context, options) => {
  const result = await fetchQuery(args, context, options);
  const status = result.error?.status;

  if (status === 429) {
    const retryAfter = Number(result.meta?.response?.headers.get("X-Retry-After"));
    return { error: { status, data: { retryAfter } }, meta: result.meta };
  }
  // A wrong password on sign in is also a 401, the session did not change there.
  if (status === 401 && context.endpoint !== "signIn" && context.endpoint !== "getSession") {
    context.dispatch(api.util.invalidateTags(["Session"]));
  }
  return result;
};

export const api = createApi({
  baseQuery,
  tagTypes: ["Session", "Alerts"],
  endpoints: () => ({}),
});
