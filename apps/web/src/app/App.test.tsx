import { renderToString } from "react-dom/server";
import { expect, it } from "vitest";
import { App } from "./App.tsx";

it("renders the product name", () => {
  expect(renderToString(<App />)).toContain("Uçuş Fiyat Alarmı");
});
