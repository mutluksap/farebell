import { renderToString } from "react-dom/server";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router";
import { expect, it } from "vitest";
import { App } from "./App.tsx";
import { store } from "./store.ts";

const render = (path: string) =>
  renderToString(
    <Provider store={store}>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </Provider>,
  );

it("does not flash the login form while the session is loading", () => {
  const html = render("/giris");
  expect(html).toContain("Yükleniyor");
  expect(html).not.toContain("<form");
});

it("shows the frame of the page while the session is loading", () => {
  const html = render("/alarm/1");
  expect(html).toContain("Alarmlarım");
  expect(html).toContain("Yükleniyor");
});

it("shows a not found page for unknown addresses", () => {
  expect(render("/yok")).toContain("Sayfa bulunamadı");
});

it("asks for a new link when the reset link is invalid", () => {
  expect(render("/sifre-sifirla?error=INVALID_TOKEN")).toContain("Yeni bağlantı iste");
});
