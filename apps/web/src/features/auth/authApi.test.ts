import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { store } from "../../app/store.ts";
import { profileApi } from "../profile/profileApi.ts";
import { authApi } from "./authApi.ts";

let userId: string | null;

beforeEach(() => {
  // Browsers resolve "/api" against the page, Node needs a full address.
  const NodeRequest = Request;
  vi.stubGlobal("Request", function (url: string, init: RequestInit) {
    return new NodeRequest(new URL(url, "http://localhost"), init);
  });
  vi.stubGlobal("fetch", async ({ url }: Request) =>
    Response.json(url.endsWith("/get-session") ? userId && { user: { id: userId } } : { emailAlertsEnabled: true }),
  );
});
afterEach(() => vi.unstubAllGlobals());

const loadSession = () => store.dispatch(authApi.endpoints.getSession.initiate(undefined, { forceRefetch: true }));
const cachedSettings = () => profileApi.endpoints.getNotifications.select()(store.getState()).data;

it.each([
  ["another user signs in", "b"],
  ["the session ends", null],
])("drops the previous user's data when %s", async (_, next) => {
  userId = "a";
  await loadSession();
  await store.dispatch(profileApi.endpoints.getNotifications.initiate());
  await loadSession();
  expect(cachedSettings()).toEqual({ emailAlertsEnabled: true });

  userId = next;
  await loadSession();
  await vi.waitFor(() => expect(cachedSettings()).toBeUndefined());
});
