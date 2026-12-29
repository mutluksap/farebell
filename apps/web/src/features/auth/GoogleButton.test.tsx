import { renderToString } from "react-dom/server";
import { Provider } from "react-redux";
import { afterEach, expect, it, vi } from "vitest";
import { store } from "../../app/store.ts";
import { GoogleButton } from "./GoogleButton.tsx";

afterEach(() => vi.unstubAllGlobals());

it.each([true, false])("is shown only when the server has the Google settings: %s", (enabled) => {
  vi.stubGlobal("__GOOGLE_SIGN_IN__", enabled);
  const html = renderToString(
    <Provider store={store}>
      <GoogleButton errorPath="/giris" />
    </Provider>,
  );
  expect(html.includes("Google ile devam et")).toBe(enabled);
});
