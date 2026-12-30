// The demo sends nothing and keeps nothing but the language, and it gives way to a sign-in.
import { expect, test, type Page } from "@playwright/test";

import { alertRows, blockOutside, mockApi } from "./support/api";
import { SESSION_KEY, chooseLanguage, findAlert, findDelegate, seedSession, signIn, signOut, type Role } from "./support/flows";

const LABEL = "Mode demo:";
const HOME = { delegate: "/dashboard", regional: "/regional-dashboard" };
const BUTTON = { delegate: "Delegat de vendes", regional: "Direcció regional" };
type Demo = keyof typeof HOME;

async function enter(page: Page, role: Demo) {
  await page.goto("/demo");
  await page.getByRole("button", { name: BUTTON[role] }).click();
  await expect(page).toHaveURL(new RegExp(`${HOME[role]}$`));
}

/** Leaves and waits for the landing page: the address changes before the page does. */
async function leave(page: Page) {
  await page.getByRole("button", { name: /Sortir de la demo/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: /Cada clínica compra amb un ritme\./ })).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
}

/** Records and aborts everything that is not a static file of the app. Call before the page loads. */
async function watch(page: Page, baseURL: string) {
  const origin = new URL(baseURL).origin;
  const statics = ["document", "script", "stylesheet", "image", "font"];
  const isStatic = (url: string, method: string, type: string) =>
    new URL(url).origin === origin &&
    new URL(url).search === "" && // an image address must not carry data out
    !new URL(url).pathname.startsWith("/api/") &&
    method === "GET" &&
    statics.includes(type);
  const sent: string[] = [];
  await blockOutside(page, baseURL);
  await page.context().route("**/*", (route) => {
    const request = route.request();
    return isStatic(request.url(), request.method(), request.resourceType()) ? route.fallback() : route.abort();
  });
  // beacons do not all pass through `route`, so the record is taken from the requests themselves
  page.context().on("request", (request) => {
    if (!isStatic(request.url(), request.method(), request.resourceType())) {
      sent.push(`${request.method()} ${new URL(request.url()).pathname}`);
    }
  });
  page.on("websocket", (socket) => sent.push(`WS ${socket.url()}`));
  return sent;
}

test("a visitor uses the demo in both roles: nothing is sent, only the language is stored", async ({ page, baseURL }) => {
  const sent = await watch(page, baseURL!);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "mediaDevices", {
      get() {
        throw new Error("no microphone in the demo");
      },
    }),
  );

  for (const role of ["delegate", "regional"] as const) {
    await enter(page, role);
    for (const path of Object.values(HOME)) {
      await page.goto(path);
      await expect(page.getByText(LABEL)).toBeVisible();
      await page.reload();
      await expect(page.getByText(LABEL)).toBeVisible();
      await expect(page).toHaveURL(new RegExp(`${path}$`));
    }
    await page.goto("/unknown");
    await expect(page).toHaveURL(new RegExp(`${HOME[role]}$`));
    expect(sent).toEqual([]);

    await leave(page);
    // the old landing page asks GitHub for its pictures until T23
    await page.waitForLoadState("networkidle");
    sent.length = 0;
    await page.goto(HOME[role]);
    await expect(page).toHaveURL(/\/demo$/);
    expect(sent).toEqual([]);
  }

  expect(errors).toEqual([]);
  expect(await page.context().cookies()).toEqual([]);
  expect(
    await page.evaluate(async () => ({
      local: Object.keys(localStorage),
      session: Object.keys(sessionStorage),
      databases: (await indexedDB.databases()).length,
      workers: (await navigator.serviceWorker.getRegistrations()).length,
    })),
  ).toEqual({ local: ["app_lang"], session: [], databases: 0, workers: 0 });

  // The recorder is not blind.
  await page.evaluate(async () => {
    await fetch("/api/agents").catch(() => {});
    const image = new Image();
    image.src = "/favicon.svg?x=1"; // a static file, but its address carries data
    await image.decode().catch(() => {});
    navigator.sendBeacon("/beacon", "x");
  });
  await expect.poll(() => sent).toEqual(["GET /api/agents", "GET /favicon.svg", "POST /beacon"]);
});

// the first notice: a `ui.*` text with a filled placeholder, through t() and format()
for (const [language, title] of [
  ["ca", "Clínica Demo 001 - Est acumula 37 dies de retard"],
  ["es", "Clínica Demo 001 - Este acumula 37 días de retraso"],
  ["en", "Clinic Demo 001 - East is 37 days late"],
] as const) {
  test(`a formatted string of the demo, ${language}`, async ({ page, baseURL }) => {
    await watch(page, baseURL!);
    await page.addInitScript((value) => localStorage.setItem("app_lang", value), language);
    await page.goto("/demo");
    await page.getByRole("button").first().click();
    await page.locator("#bell").click(); // the notices
    await expect(page.getByText(title, { exact: true })).toBeVisible();
  });
}

/** A browser that blocks site data: reading either storage throws. */
const blockStorage = (page: Page) =>
  page.addInitScript(() => {
    for (const name of ["localStorage", "sessionStorage"]) {
      Object.defineProperty(window, name, {
        get() {
          throw new DOMException("blocked", "SecurityError");
        },
      });
    }
  });

for (const path of ["/", "/login"]) {
  test(`with site data blocked, ${path} shows its heading`, async ({ page, baseURL }) => {
    await watch(page, baseURL!);
    await blockStorage(page);
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  });
}

test("with site data blocked, the demo changes its language", async ({ page, baseURL }) => {
  await watch(page, baseURL!);
  await blockStorage(page);
  await enter(page, "delegate");
  await expect(page.getByText(LABEL)).toBeVisible();
  await chooseLanguage(page, "ES");
  await expect(page.locator("html")).toHaveAttribute("lang", "es");
  await expect(page.locator(".demo")).toContainText("Modo demo:");
});

test("an unknown stored value is no demo, and blocked storage keeps the demo in memory", async ({ page, baseURL }) => {
  await watch(page, baseURL!);
  await page.goto("/demo");
  await page.evaluate(() => sessionStorage.setItem("keepinibsa.demo", "admin"));
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/demo$/);

  await blockStorage(page);
  await enter(page, "delegate");
  await expect(page.getByText(LABEL)).toBeVisible();
  await leave(page);
});

test("a stored session is untouched after entering and leaving the demo", async ({ page, baseURL }) => {
  const api = await mockApi(page, baseURL!);
  await seedSession(page, "sales_delegate");
  await page.goto("/demo");
  const session = () => page.evaluate((key) => localStorage.getItem(key), SESSION_KEY);
  const before = await session();

  await enter(page, "delegate");
  await expect(page.getByText(LABEL)).toBeVisible();
  expect(api.requests).toEqual([]);
  await leave(page);
  expect(api.requests).toEqual([]); // the signed-in dashboard did not show on the way out

  expect(await session()).toBe(before);
  await page.goto("/dashboard");
  await expect(await findAlert(page, alertRows[1][0].clientName)).toBeVisible();
  await expect(page.getByText(LABEL)).toHaveCount(0);

  // signing out of the old screens ends on the landing page, not on the demo's
  await signOut(page);
  await expect(page.getByRole("heading", { level: 1, name: /Cada clínica compra amb un ritme\./ })).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
});

for (const role of ["regional_manager", "sales_delegate"] as Role[]) {
  test(`signing in as ${role} ends a running demo`, async ({ page, baseURL }) => {
    const api = await mockApi(page, baseURL!);
    await enter(page, "delegate");
    expect(api.requests).toEqual([]);

    await signIn(page, role);
    const regional = role === "regional_manager";
    await expect(page).toHaveURL(regional ? /\/regional-dashboard$/ : /\/dashboard$/);
    await expect(
      regional
        ? await findDelegate(page, "Delegat de prova 1")
        : await findAlert(page, alertRows[1][0].clientName),
    ).toBeVisible();
    expect(api.requests.map((r) => `${r.method} ${r.path}`)).toContain(
      regional ? "GET /regional-dashboard" : "GET /alerts?agent_id=1",
    );
    await expect(page.getByText(LABEL)).toHaveCount(0);
  });
}
