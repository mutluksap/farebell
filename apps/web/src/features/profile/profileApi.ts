import type {
  DeleteAccountInput,
  NotificationInfo,
  NotificationSettings,
  PushDeviceInput,
  PushEndpoint,
} from "@flight-radar/shared";
import { api } from "../../app/api.ts";

export const profileApi = api.injectEndpoints({
  endpoints: (build) => ({
    getNotifications: build.query<NotificationInfo, void>({
      query: () => "/me/notifications",
    }),
    updateNotifications: build.mutation<NotificationSettings, NotificationSettings>({
      query: (body) => ({ url: "/me/notifications", method: "PATCH", body }),
      async onQueryStarted(settings, { dispatch, queryFulfilled }) {
        const patch = dispatch(profileApi.util.updateQueryData("getNotifications", undefined, (info) => ({ ...info, ...settings })));
        try {
          await queryFulfilled;
        } catch {
          patch.undo();
        }
      },
    }),
    addPushDevice: build.mutation<null, PushDeviceInput>({
      query: (body) => ({ url: "/me/push", method: "POST", body }),
    }),
    removePushDevice: build.mutation<null, PushEndpoint>({
      query: (body) => ({ url: "/me/push", method: "DELETE", body }),
    }),
    savePhoto: build.mutation<null, Blob>({
      query: (body) => ({ url: "/me/photo", method: "PUT", body, headers: { "content-type": "image/jpeg" } }),
      invalidatesTags: ["Session"],
    }),
    removePhoto: build.mutation<null, void>({
      query: () => ({ url: "/me/photo", method: "DELETE" }),
      invalidatesTags: ["Session"],
    }),
    deleteAccount: build.mutation<null, DeleteAccountInput>({
      query: (body) => ({ url: "/me", method: "DELETE", body }),
    }),
  }),
});

export const {
  useGetNotificationsQuery,
  useUpdateNotificationsMutation,
  useAddPushDeviceMutation,
  useRemovePushDeviceMutation,
  useSavePhotoMutation,
  useRemovePhotoMutation,
  useDeleteAccountMutation,
} = profileApi;
