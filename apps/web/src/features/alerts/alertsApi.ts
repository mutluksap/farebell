import type { Airport, Alert, AlertInput, AlertUpdate, PricePoint, SentNotification } from "@flight-radar/shared";
import { api } from "../../app/api.ts";

const list = { type: "Alerts", id: "LIST" } as const;
const one = (id: string) => ({ type: "Alerts", id }) as const;

export const alertsApi = api.injectEndpoints({
  endpoints: (build) => ({
    searchAirports: build.query<Airport[], string>({
      query: (q) => ({ url: "/airports", params: { q } }),
    }),
    getAlerts: build.query<Alert[], void>({
      query: () => "/alerts",
      providesTags: [list],
    }),
    getAlert: build.query<Alert, string>({
      query: (id) => `/alerts/${encodeURIComponent(id)}`,
      providesTags: (_, __, id) => [one(id)],
    }),
    // `checkedAt` is not sent: a new check gives a new cache key, so the history is read again.
    getPriceHistory: build.query<PricePoint[], { id: string; checkedAt: string | null }>({
      query: ({ id }) => `/alerts/${encodeURIComponent(id)}/history`,
      providesTags: (_, __, { id }) => [one(id)],
    }),
    getSentNotifications: build.query<SentNotification[], { id: string; checkedAt: string | null }>({
      query: ({ id }) => `/alerts/${encodeURIComponent(id)}/notifications`,
      providesTags: (_, __, { id }) => [one(id)],
    }),
    createAlert: build.mutation<Alert, AlertInput>({
      query: (body) => ({ url: "/alerts", method: "POST", body }),
      invalidatesTags: (_, error) => (error ? [] : [list]),
    }),
    updateAlert: build.mutation<Alert, { id: string; changes: AlertUpdate }>({
      query: ({ id, changes }) => ({ url: `/alerts/${encodeURIComponent(id)}`, method: "PATCH", body: changes }),
      invalidatesTags: (_, error, { id }) => (error ? [] : [list, one(id)]),
      async onQueryStarted({ id }, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(alertsApi.util.updateQueryData("getAlert", id, () => data));
        } catch {
          // The error is shown by the caller.
        }
      },
    }),
    // Not the alert's own tag: its page is still open and would ask for the deleted alert.
    deleteAlert: build.mutation<null, string>({
      query: (id) => ({ url: `/alerts/${encodeURIComponent(id)}`, method: "DELETE" }),
      invalidatesTags: (_, error) => (error ? [] : [list]),
    }),
  }),
});

export const {
  useSearchAirportsQuery,
  useGetAlertsQuery,
  useGetAlertQuery,
  useGetPriceHistoryQuery,
  useGetSentNotificationsQuery,
  useCreateAlertMutation,
  useUpdateAlertMutation,
  useDeleteAlertMutation,
} = alertsApi;
