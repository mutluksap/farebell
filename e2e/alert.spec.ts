import { expect, test } from "@playwright/test";
import { startApp } from "./app.ts";

let app: Awaited<ReturnType<typeof startApp>>;
test.beforeAll(async () => {
  app = await startApp();
});
test.afterAll(() => app?.stop());

test("from signing up to the mail about a lower price", async ({ page }) => {
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(error.message));
  page.on("response", (response) => {
    if (response.status() >= 500) problems.push(`${response.status()} ${response.url()}`);
  });
  const button = (name: string | RegExp) => page.getByRole("button", { name, exact: true });

  await test.step("sign up and verify the address", async () => {
    await page.goto("/kayit");
    await page.getByLabel("Ad", { exact: true }).fill("Deniz");
    await page.getByLabel("E-posta").fill("deniz@example.com");
    await page.getByLabel("Şifre").fill("correct-horse");
    await button("Kayıt ol").click();
    await expect(page.getByText("adresine bir doğrulama bağlantısı gönderdik")).toBeVisible();

    await page.goto(await app.mailedLink("/eposta-dogrula"));
    await expect(page.getByRole("heading", { name: "E-postan doğrulandı" })).toBeVisible();
    await page.getByRole("link", { name: "Devam et" }).click();
  });

  await test.step("add a photo", async () => {
    const profile = page.getByRole("link", { name: "Profil" });
    await profile.click();
    const chooser = page.waitForEvent("filechooser");
    await button("Fotoğraf ekle").click();
    await (await chooser).setFiles("apps/web/public/apple-touch-icon.png");
    await expect(button("Fotoğrafı kaldır")).toBeVisible();
    await expect(profile.getByRole("presentation")).toHaveJSProperty("naturalWidth", 256);
    await page.getByRole("link", { name: "Alarmlarım" }).click();
  });

  await test.step("create an alert", async () => {
    await page.getByRole("link", { name: "Yeni alarm kur" }).click();
    await page.getByRole("combobox", { name: "Nereden" }).fill("istanbul");
    await page.getByRole("option", { name: "İstanbul (tümü)" }).click();
    await page.getByRole("combobox", { name: "Nereye" }).fill("berlin");
    await page.getByRole("option", { name: /BER/ }).click();

    await button(/^Gidiş/).click();
    await button("Sonraki ay").click();
    const days = page.getByRole("grid").getByRole("button");
    await days.nth(9).click();
    await days.nth(16).click();
    await button("Tamam, 7 gece").click();
    await page.getByLabel("Valizli bilet ara").check();
    await page.getByLabel("Tarihlerim esnek").check();
    await button("Alarm kur").click();
  });

  const fare = page.getByRole("region", { name: "Son bulunan bilet" });
  const mails = page.locator("section").filter({ has: page.getByRole("heading", { name: "Gönderilen bildirimler" }) });

  await test.step("the first price arrives by itself", async () => {
    await expect(fare.getByRole("link", { name: "Satın al" })).toBeVisible();
    await expect(fare.getByText(/düştü|arttı/)).toBeHidden();
    await expect(fare).toContainText("20 kg valiz, 8 kg el bagajı");
    await expect(fare).toContainText("Fiyat yorumu için 7 günlük kayıt gerekiyor.");
    await expect(mails).toContainText("Fiyat en az %2 düşünce haber veririz");
    await expect(mails.getByRole("listitem")).toHaveCount(0);
  });

  await test.step("the days around the trip follow, a click shows the ticket", async () => {
    const nearby = page.locator("section").filter({ has: page.getByRole("heading", { name: "Yakın tarihler" }) });
    const dates = nearby.getByRole("button");
    await expect(dates).toHaveCount(7, { timeout: 30_000 }); // one search after the other
    const chosen = dates.nth(3);
    await expect(chosen).toContainText("seçtiğin tarih");
    await expect(dates.filter({ hasText: "en ucuzu" })).toHaveCount(1);
    const ticket = nearby.getByText("Seçtiğin tarih", { exact: true });
    await chosen.click();
    await expect(ticket).toBeVisible();
    await expect(nearby.getByRole("link", { name: /^Satın al/ })).toBeVisible();
    await chosen.click();
    await expect(ticket).toBeHidden();
  });

  await test.step("a lower price sends one mail", async () => {
    // The invented prices cannot be lowered, so the known ones are raised.
    await app.pool.query("update price_snapshots set total_price = total_price * 1.5");
    await app.pool.query("update alerts set start_price = start_price * 1.5, reference_price = reference_price * 1.5");

    const output = await app.checkPrices();
    expect(output.match(/--- email to deniz@example\.com\nFiyat düştü: /g)).toHaveLength(1);
    const secondRun = await app.checkPrices();
    expect(secondRun).toContain('"ok":1');
    expect(secondRun).not.toContain("--- email to");

    await page.reload();
    await expect(fare.getByText(/düştü/)).toBeVisible();
    await expect(mails.getByRole("listitem")).toHaveText(/Fiyat düştü/);

    const stopLink = output.match(/Bu alarmı durdur: (\S+)/)![1]!;
    await page.goto(stopLink);
    await button("Alarmı durdur").click();
    await expect(page.getByRole("heading", { name: "Alarm durduruldu" })).toBeVisible();
    await page.goto("/");
    await expect(page.getByRole("listitem").getByText("Duraklatıldı")).toBeVisible();
  });

  expect(problems).toEqual([]);
});

test("notifications on a device stay on for the user who signs out, and only for them", async ({ page }) => {
  // No push service here: the browser's subscription is made up, and the server never hears of it.
  await page.addInitScript(() => {
    const keys = { p256dh: "B".repeat(87), auth: "a".repeat(22) };
    const unsubscribe = async () => Boolean(localStorage.setItem("unsubscribed", "yes"));
    const subscription = { endpoint: "https://web.push.apple.com/made-up", toJSON: () => ({ keys }), unsubscribe };
    const getSubscription = async () => (localStorage.getItem("unsubscribed") ? null : subscription);
    const { serviceWorker } = navigator as unknown as { serviceWorker: { getRegistration: () => Promise<unknown> } };
    serviceWorker.getRegistration = async () => ({ pushManager: { getSubscription } });
  });
  const calls: string[] = [];
  let status = 204;
  await page.route("**/api/me/push", (route) => {
    calls.push(route.request().method());
    return route.fulfill({ status });
  });
  const isUnsubscribed = () => page.evaluate(() => localStorage.getItem("unsubscribed") === "yes");
  const signUp = async (name: string) => {
    await page.goto("/kayit");
    await page.getByLabel("Ad", { exact: true }).fill(name);
    await page.getByLabel("E-posta").fill(`${name}@example.com`);
    await page.getByLabel("Şifre").fill("correct-horse");
    await page.getByRole("button", { name: "Kayıt ol" }).click();
    await expect(page.getByText("adresine bir doğrulama bağlantısı gönderdik")).toBeVisible();
    await page.goto("/profil");
  };
  const signOut = async () => {
    await page.getByRole("button", { name: "Çıkış yap" }).click();
    await expect(page.getByRole("button", { name: "Giriş yap", exact: true })).toBeVisible();
    expect(calls.at(-1)).toBe("DELETE");
  };

  await signUp("ada");
  await expect.poll(() => calls).toEqual(["POST"]);
  await signOut();
  await page.getByLabel("E-posta").fill("ada@example.com");
  await page.getByLabel("Şifre").fill("correct-horse");
  await page.getByRole("button", { name: "Giriş yap", exact: true }).click();
  await expect.poll(() => calls.at(-1)).toBe("POST");

  await page.goto("/profil");
  await signOut();
  await signUp("ege");
  await expect.poll(isUnsubscribed).toBe(true);
  expect(calls.at(-1)).toBe("DELETE");

  // The server still has the device, so the subscription must go.
  await page.evaluate(() => localStorage.removeItem("unsubscribed"));
  status = 500;
  await signOut();
  expect(await isUnsubscribed()).toBe(true);
});
