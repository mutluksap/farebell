import type { DeleteAccountInput, NotificationSettings } from "@flight-radar/shared";
import { api } from "../../app/api.ts";

export const profileApi = api.injectEndpoints({
  endpoints: (build) => ({
    getNotifications: build.query<NotificationSettings, void>({
      query: () => "/me/notifications",
    }),
    updateNotifications: build.mutation<NotificationSettings, NotificationSettings>({
      query: (body) => ({ url: "/me/notifications", method: "PATCH", body }),
      async onQueryStarted(settings, { dispatch, queryFulfilled }) {
        const patch = dispatch(profileApi.util.updateQueryData("getNotifications", undefined, () => settings));
        try {
          await queryFulfilled;
        } catch {
          patch.undo();
        }
      },
    }),
    deleteAccount: build.mutation<null, DeleteAccountInput>({
      query: (body) => ({ url: "/me", method: "DELETE", body }),
    }),
  }),
});

export const { useGetNotificationsQuery, useUpdateNotificationsMutation, useDeleteAccountMutation } = profileApi;
