import type { SessionUser } from "@flight-radar/shared";
import { api } from "../../app/api.ts";
import { errorCode } from "../../app/errorMessage.ts";

export type Session = { user: SessionUser; session: { id: string } } | null;
export type Account = { id: string; providerId: "credential" | "google" };

type Credentials = { email: string; password: string };

const post = (url: string, body: object) => ({ url, method: "POST", body });

export const authApi = api.injectEndpoints({
  endpoints: (build) => ({
    getSession: build.query<Session, void>({
      query: () => "/auth/get-session",
      providesTags: ["Session"],
      async onQueryStarted(_, { dispatch, getState, queryFulfilled }) {
        const previous = authApi.endpoints.getSession.select()(getState()).data?.user.id;
        try {
          const { data } = await queryFulfilled;
          // The session ended or changed elsewhere: drop the previous user's cached data.
          if (previous && previous !== data?.user.id) dispatch(api.util.resetApiState());
        } catch {
          // The error is shown by the query's subscribers.
        }
      },
    }),
    listAccounts: build.query<Account[], void>({
      query: () => "/auth/list-accounts",
    }),
    signUp: build.mutation<unknown, Credentials & { name: string }>({
      query: (body) => post("/auth/sign-up/email", body),
    }),
    signIn: build.mutation<unknown, Credentials>({
      query: (body) => post("/auth/sign-in/email", body),
    }),
    signInSocial: build.mutation<{ url: string }, { callbackURL: string; errorCallbackURL: string }>({
      query: (body) => post("/auth/sign-in/social", { provider: "google", ...body }),
    }),
    signOut: build.mutation<unknown, void>({
      query: () => post("/auth/sign-out", {}),
    }),
    // A GET in Better Auth. As a query, React's double effects in development do not repeat it.
    verifyEmail: build.query<unknown, string>({
      query: (token) => ({ url: "/auth/verify-email", params: { token } }),
      async onQueryStarted(_, { dispatch, queryFulfilled }) {
        const verified = await queryFulfilled.then(() => true, () => false);
        if (verified) dispatch(api.util.invalidateTags(["Session"]));
      },
    }),
    sendVerificationEmail: build.mutation<unknown, { email: string }>({
      query: (body) => post("/auth/send-verification-email", body),
      invalidatesTags: (_, error) => (errorCode(error) === "EMAIL_ALREADY_VERIFIED" ? ["Session"] : []),
    }),
    requestPasswordReset: build.mutation<unknown, { email: string; redirectTo: string }>({
      query: (body) => post("/auth/request-password-reset", body),
    }),
    resetPassword: build.mutation<unknown, { newPassword: string; token: string }>({
      query: (body) => post("/auth/reset-password", body),
    }),
    changePassword: build.mutation<unknown, { currentPassword: string; newPassword: string }>({
      query: (body) => post("/auth/change-password", { ...body, revokeOtherSessions: true }),
      invalidatesTags: ["Session"],
    }),
    updateUser: build.mutation<unknown, { name: string }>({
      query: (body) => post("/auth/update-user", body),
      invalidatesTags: ["Session"],
    }),
  }),
});

export const {
  useListAccountsQuery,
  useSignUpMutation,
  useSignInMutation,
  useSignInSocialMutation,
  useSignOutMutation,
  useVerifyEmailQuery,
  useSendVerificationEmailMutation,
  useRequestPasswordResetMutation,
  useResetPasswordMutation,
  useChangePasswordMutation,
  useUpdateUserMutation,
} = authApi;
