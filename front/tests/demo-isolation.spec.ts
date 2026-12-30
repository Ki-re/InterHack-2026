// The demo sends nothing and keeps nothing but the language, and it gives way to a sign-in.
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { expect, test, type Page } from "@playwright/test";

import { alertRows, blockOutside, mockApi } from "./support/api";
import { SESSION_KEY, chooseLanguage, findAlert, findDelegate, seedSession, signIn, signOut, type Role } from "./support/flows";

const LABEL = "Mode demo:";
const HOME = { delegate: "/dashboard", regional: "/regional-dashboard" };
const BUTTON = { delegate: "Delegat de vendes", regional: "Direcció regional" };
type Demo = keyof typeof HOME;

async function enter(page: Page, role: Demo) {
  await page.goto("/demo");
  await page.getByRole("button", { name: BUTTON[role] }).locator(".btn").click();
  await expect(page).toHaveURL(new RegExp(`${HOME[role]}$`));
}

/** Leaves and waits for the landing page: the address changes before the page does. */
async function leave(page: Page) {
  await page.getByRole("button", { name: /Sortir de la demo/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: /Cada clínica compra amb un ritme\./ })).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
}

const REGIONAL_PARAMS: Record<string, ReadonlySet<string>> = {
  region: new Set(["south", "canary", "east", "north", "balearic"]),
  manager: new Set(["east-a", "east-b", "north-a", "north-b", "south-a", "south-b", "balearic", "canary"]),
  community: new Set(Array.from({ length: 17 }, (_, i) => String(i + 1).padStart(2, "0"))),
  delegate: new Set(Array.from({ length: 18 }, (_, i) => String(i))),
};

const DEMO_VALUES = new Set(["delegate", "regional"]);

function allowedBuiltImages(): Set<string> {
  const allowed = new Set<string>();
  const pubDir = join(process.cwd(), "public");
  if (existsSync(pubDir)) {
    for (const file of readdirSync(pubDir)) {
      if (/\.(png|jpe?g|webp|svg|ico)$/i.test(file)) allowed.add(`/${file}`);
    }
  }
  const assetsDir = ["node_modules/.e2e/assets", "dist/assets"]
    .map((rel) => join(process.cwd(), rel))
    .find((dir) => existsSync(dir));
  if (assetsDir) {
    for (const file of readdirSync(assetsDir)) {
      if (/\.(png|jpe?g|webp|svg|ico)$/i.test(file)) allowed.add(`/assets/${file}`);
    }
  }
  return allowed;
}

/** Records and aborts everything that is not a static file of the app. Call before the page loads. */
async function watch(page: Page, baseURL: string) {
  const origin = new URL(baseURL).origin;
  const statics = ["document", "script", "stylesheet", "image", "font"];
  const builtImages = allowedBuiltImages();
  const isStatic = (url: string, method: string, type: string) => {
    const parsed = new URL(url);
    const params = [...parsed.searchParams.entries()];
    const demoOnly = params.filter(([key]) => key !== "demo");
    const validDemo =
      !parsed.searchParams.has("demo") ||
      (params.filter(([key]) => key === "demo").length === 1 && DEMO_VALUES.has(parsed.searchParams.get("demo")!));
    const allowedRegionalDoc =
      type === "document" &&
      parsed.pathname.startsWith("/regional-dashboard") &&
      validDemo &&
      demoOnly.every(([key, value]) => key in REGIONAL_PARAMS && REGIONAL_PARAMS[key].has(value));
    const allowedDemoDoc =
      type === "document" &&
      (parsed.pathname.startsWith("/dashboard") ||
        parsed.pathname.startsWith("/assistant") ||
        parsed.pathname.startsWith("/regional-dashboard")) &&
      parsed.searchParams.has("demo") &&
      validDemo &&
      demoOnly.length === 0;
    const allowedImage =
      type !== "image" ||
      (builtImages.size > 0
        ? builtImages.has(parsed.pathname)
        : /^\/(?:assets\/)?[^/]+\.(?:png|jpe?g|webp|svg|ico)$/i.test(parsed.pathname));
    return (
      parsed.origin === origin &&
      (parsed.search === "" || allowedDemoDoc || allowedRegionalDoc) &&
      !parsed.pathname.startsWith("/api/") &&
      method === "GET" &&
      statics.includes(type) &&
      allowedImage
    );
  };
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

  await page.goto("/");
  await page.waitForLoadState("networkidle");
  expect(sent).toEqual([]);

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
    await page.waitForLoadState("networkidle");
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
    const fakeImg = new Image();
    fakeImg.src = "/assets/nonexistent-proof.png";
    await fakeImg.decode().catch(() => {});
    await fetch("/regional-dashboard?region=bogus").catch(() => {});
    navigator.sendBeacon("/beacon", "x");
  });
  await expect
    .poll(() => sent)
    .toEqual([
      "GET /api/agents",
      "GET /favicon.svg",
      "GET /assets/nonexistent-proof.png",
      "GET /regional-dashboard",
      "POST /beacon",
    ]);
});

async function expectCleanStorage(page: Page, { inDemo }: { inDemo: boolean }) {
  await expect(async () => {
    expect(await page.context().cookies()).toEqual([]);
    expect(
      await page.evaluate(async () => ({
        local: Object.keys(localStorage),
        session: Object.keys(sessionStorage),
        databases: (await indexedDB.databases()).length,
        workers: (await navigator.serviceWorker.getRegistrations()).length,
      })),
    ).toEqual({
      local: ["app_lang"],
      session: inDemo ? ["keepinibsa.demo"] : [],
      databases: 0,
      workers: 0,
    });
  }).toPass({ timeout: 2000 });
}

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
    await page.locator("#ro0").click();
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

async function failApi(page: Page) {
  await page.context().route("**/api/**", (route) => route.fulfill({ status: 500, json: { detail: "down" } }));
}

test("demo landing step player, models, team, and chooser stay isolated even when API fails", async ({
  page,
  baseURL,
}) => {
  await failApi(page);
  const sent = await watch(page, baseURL!);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.clock.install();
  await page.goto("/");

  await page.locator("#ix1").click();
  await expect(page.locator("#ply")).toContainText("Pausa");
  await page.clock.fastForward(1000);
  await page.clock.fastForward(1000);
  await expect(page.locator("#ply")).toContainText("Repetir");

  await page.locator("#ix2").click();
  await page.locator("#md1").click();
  await expect(page.locator("#mp1")).toHaveClass(/\bon\b/);

  await page.locator("#ix3").click();
  await page.locator("#tm2").click();
  await expect(page.locator("#tp2")).toHaveClass(/\bon\b/);

  await page.locator("#eroles").click();
  await expect(page.locator("#roles")).toHaveClass(/\bopen\b/);
  await page.keyboard.press("Escape");
  expect(sent).toEqual([]);
});

test("delegate demo tabs, filters, other delegate, and Delegat nou work without API", async ({
  page,
  baseURL,
}) => {
  await failApi(page);
  const sent = await watch(page, baseURL!);
  await enter(page, "delegate");

  for (const tab of ["#t-rest", "#t-attended", "#t-dismissed", "#t-now"]) {
    await page.locator(tab).click();
    await expect(page.locator(tab)).toHaveAttribute("aria-selected", "true");
  }

  await page.locator("#flt").click();
  await page.locator("#q").fill("001");
  await expect(page.locator("#tb .row")).toHaveCount(1);
  await page.locator("#q").fill("");
  await page.locator("#type").selectOption("total");
  await expect(page.locator("#tb .row")).toHaveCount(2);
  await page.locator("#type").selectOption("all");

  await page.locator("#del").selectOption("1");
  await expect(page.locator("header .role")).toContainText("Delegat Catalunya 2");
  await page.locator("#del").selectOption("new");
  await expect(page.locator("#tb .state")).toBeVisible();
  expect(sent).toEqual([]);
});

test("delegate demo handles all 4 channels, dismiss, recover, undo, and 7s toast timer via clock without API", async ({
  page,
  baseURL,
}) => {
  await failApi(page);
  const sent = await watch(page, baseURL!);
  await page.clock.install();
  await enter(page, "delegate");

  // Visit, Email, Other via detail action drawer, then Phone via dismiss/recover/undo
  for (const [rowId, channel] of [
    ["#c1", "#ch-visit"],
    ["#c2", "#ch-email"],
    ["#c3", "#ch-other"],
  ] as const) {
    await page.locator(rowId).click();
    await page.locator("#b-act").click();
    await page.locator(`label:has(${channel})`).click();
    await page.locator('.dr .form button[type="submit"]').click();
    await expect(page.locator("#toast.open")).toBeVisible();
  }

  // Dismiss remaining #c4 alert -> toast -> recover -> undo -> 7s auto-close via clock
  await page.locator("#c4").click();
  await page.locator("#b-act").click();
  await page.locator("#disopen").click();
  await page.locator("#reason").fill("Sense estoc");
  await page.locator(".dr .form .btn.dan").click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.locator("#toast.open")).toBeVisible();

  await page.locator("#t-dismissed").click();
  await page.locator("#tb .row .btn").first().click();
  await expect(page.locator("#undo")).toBeVisible();
  await page.locator("#undo").click();
  await page.locator("#tb .row .btn").first().click();
  await expect(page.locator("#toast.open")).toHaveClass(/\bopen\b/);
  await page.clock.fastForward(7100);
  await expect(page.locator("#toast")).not.toHaveClass(/\bopen\b/);
  await expectCleanStorage(page, { inDemo: true });
  expect(sent).toEqual([]);
});

test("delegate demo AI chat, 6s sample player, mute, and both sample recorders use no API", async ({
  page,
  baseURL,
}) => {
  await failApi(page);
  const sent = await watch(page, baseURL!);
  await page.clock.install();
  await enter(page, "delegate");

  await page.locator("#c1").click();
  await page.locator("#lsn .play").click();
  await expect(page.locator("#lsn .play")).toContainText("Aturar");
  await page.clock.fastForward(6100);
  await expect(page.locator("#lsn .play")).not.toContainText("Aturar");

  await page.locator("#b-ai").click();
  await page.locator("#dmute").click();
  await expect(page.locator("#dmute")).toHaveAttribute("aria-pressed", "true");
  await page.locator("#dmute").click();

  // All remaining suggested questions + typed question
  await expect(page.locator("#dr .sug .btn")).toHaveCount(2);
  while ((await page.locator("#dr .sug .btn").count()) > 0) {
    await page.locator("#dr .sug .btn").first().click();
  }
  await page.locator("#din").fill("Quin volum té?");
  await page.locator('#dr [data-f="ask"] button[type="submit"]').click();
  await expect(page.locator("#dr .msg").last()).toBeVisible();

  // AI microphone sample recorder flow
  await page.locator("#dmic").click();
  await page.locator("#recstop").click();
  await expect(page.locator("#recsend")).toBeVisible();
  await page.locator("#recsend").click();
  await expect(page.locator("#dr .msg").last()).toBeVisible();

  // Action note sample recorder flow
  await page.locator("#px").click();
  await page.locator("#b-act").click();
  await page.locator('#dr [data-rec="note"]').click();
  await page.locator("#recstop").click();
  await page.clock.fastForward(1000);
  await expect(page.locator("#trn")).toBeVisible();
  await expectCleanStorage(page, { inDemo: true });
  expect(sent).toEqual([]);
});

test("delegate demo notices page, conversation, language change, and leave send nothing", async ({
  page,
  baseURL,
}) => {
  await failApi(page);
  const sent = await watch(page, baseURL!);
  await enter(page, "delegate");

  await page.locator("#bell").click();
  await expect(page).toHaveURL(/\/assistant$/);
  await page.locator(".nl button").first().click();
  await expect(page).toHaveURL(/\/assistant\/[^/]+$/);
  await page.locator(".asc .back").click();
  await page.locator(".asl .dh button").click();
  await expect(page.locator("#bell .dot")).toHaveCount(0);

  await chooseLanguage(page, "ES");
  await expect(page.locator("html")).toHaveAttribute("lang", "es");
  await page.getByRole("button", { name: /Salir/ }).click();
  await expect(page.locator(".hero")).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
  await expectCleanStorage(page, { inDemo: false });
  expect(sent).toEqual([]);
});

test("regional demo drills levels, reloads safely, sorts table, uses clinics view, changes language, and leaves without API", async ({
  page,
  baseURL,
}) => {
  await failApi(page);
  const sent = await watch(page, baseURL!);
  await enter(page, "regional");
  await page.locator("#cam").waitFor();

  await page.locator(".rl button", { hasText: "Est" }).click();
  await page.locator(".rl button", { hasText: "Mànager Est A" }).click();
  await page.locator(".rl button", { hasText: "Delegat Catalunya 1" }).click();
  await expect(page).toHaveURL(/region=east&manager=east-a&delegate=0$/);

  // Reloading a regional level address stays clean and triggers zero rejected/API requests
  await page.reload();
  await expect(page.locator("#ph")).toHaveText("Delegat Catalunya 1");

  await page.locator("#vw-table").click();
  await page.locator("#up0").click();
  await page.locator("#s-pend").click();
  await page.locator("#by-ag").click();

  await page.locator("#vw-clinics").click();
  await page.locator("#z-south").click();
  await page.locator("#s-cli").click();

  await chooseLanguage(page, "EN");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await page.locator(".demo button").click();
  await expect(page.locator(".hero")).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
  await expectCleanStorage(page, { inDemo: false });
  expect(sent).toEqual([]);
});

test("two independent demo contexts do not share state", async ({ browser, baseURL }) => {
  const ctxA = await browser.newContext();
  const ctxB = await browser.newContext();
  const pageA = await ctxA.newPage();
  const pageB = await ctxB.newPage();
  try {
    const sentA = await watch(pageA, baseURL!);
    const sentB = await watch(pageB, baseURL!);

    await enter(pageA, "delegate");
    await pageA.locator("#c1").click();
    await pageA.locator("#b-act").click();
    await pageA.locator('.dr .form button[type="submit"]').click();
    await expect(pageA.locator("#t-now .n")).toHaveText("3");

    await enter(pageB, "delegate");
    await expect(pageB.locator("#t-now .n")).toHaveText("4");
    await expect(pageB.locator("#t-attended .n")).toHaveText("13");
    expect(sentA).toEqual([]);
    expect(sentB).toEqual([]);
  } finally {
    await ctxA.close();
    await ctxB.close();
  }
});

test("every demo link carries demo param for new tabs across no-session and saved sessions while normal click stays clean and bogus demo param is ignored", async ({
  page,
  baseURL,
}) => {
  for (const savedRole of [null, "sales_delegate", "regional_manager"] as const) {
    const sent = await watch(page, baseURL!);
    if (savedRole) {
      await page.goto("/");
      await seedSession(page, savedRole);
    }

    // 1. Delegate demo inner links
    await enter(page, "delegate");
    await expect(page.locator(".logo")).toHaveAttribute("href", "/dashboard?demo=delegate");
    await expect(page.locator("#bell")).toHaveAttribute("href", "/assistant?demo=delegate");
    await expect(page.locator("#c1")).toHaveAttribute("href", "/dashboard/alerts/1?demo=delegate");

    // Normal click keeps clean URL without ?demo=
    await page.locator("#c1").click();
    await expect(page).toHaveURL(/\/dashboard\/alerts\/1$/);
    await expect(page.locator(".det .back")).toHaveAttribute("href", "/dashboard?demo=delegate");

    await page.locator("#bell").click();
    await expect(page).toHaveURL(/\/assistant$/);
    await expect(page.locator(".asl .back")).toHaveAttribute("href", "/dashboard?demo=delegate");
    await page.locator(".nl button").first().click();
    await expect(page).toHaveURL(/\/assistant\/[^/]+$/);
    await expect(page.locator(".asc .back")).toHaveAttribute("href", "/assistant?demo=delegate");
    const viewAlertHref = await page.locator(".asc .chh a.btn").getAttribute("href");
    expect(viewAlertHref).toMatch(/^\/dashboard\/alerts\/[^?]+\?demo=delegate$/);

    // New tab opened via Ctrl+click keeps demo active, strips ?demo= with replaceState, and makes zero API calls
    for (const [selector, urlPattern] of [
      [".asc .chh a.btn", /\/dashboard\/alerts\/[^?]+$/],
      [".asc .back", /\/assistant$/],
      [".logo", /\/dashboard$/],
    ] as const) {
      const popupPromise = page.context().waitForEvent("page");
      await page.locator(selector).click({ modifiers: ["Control"] });
      const tab = await popupPromise;
      await expect(tab).toHaveURL(urlPattern);
      await expect(tab.locator(".demo")).toContainText(LABEL);
      expect(await tab.evaluate(() => new URLSearchParams(location.search).has("demo"))).toBe(false);
      await tab.close();
    }

    // Also test alert link & bell link in new tabs from /dashboard
    await page.goto("/dashboard");
    for (const [selector, urlPattern] of [
      ["#c1", /\/dashboard\/alerts\/1$/],
      ["#bell", /\/assistant$/],
    ] as const) {
      const popupPromise = page.context().waitForEvent("page");
      await page.locator(selector).click({ modifiers: ["Control"] });
      const tab = await popupPromise;
      await expect(tab).toHaveURL(urlPattern);
      await expect(tab.locator(".demo")).toContainText(LABEL);
      await tab.close();
    }

    await leave(page);

    // 2. Regional demo inner links including level query parameters
    await enter(page, "regional");
    await page.locator(".rl button", { hasText: "Sud" }).click();
    await expect(page).toHaveURL(/\/regional-dashboard\?region=south$/);
    await expect(page.locator(".logo")).toHaveAttribute("href", "/regional-dashboard?demo=regional");
    await expect(page.locator("#vw-table")).toHaveAttribute("href", "/regional-dashboard/table?region=south&demo=regional");
    await expect(page.locator("#vw-clinics")).toHaveAttribute("href", "/regional-dashboard/clinics?region=south&demo=regional");

    // Normal click keeps clean URL without ?demo=
    await page.locator("#vw-table").click();
    await expect(page).toHaveURL(/\/regional-dashboard\/table\?region=south$/);
    await expect(page.locator("#vw-map")).toHaveAttribute("href", "/regional-dashboard?region=south&demo=regional");

    // New tab via Ctrl+click preserves ?region=south, strips demo=regional, runs demo with 0 API calls
    const regTabPromise = page.context().waitForEvent("page");
    await page.locator("#vw-clinics").click({ modifiers: ["Control"] });
    const regTab = await regTabPromise;
    await expect(regTab).toHaveURL(/\/regional-dashboard\/clinics\?region=south$/);
    await expect(regTab.locator(".demo")).toContainText(LABEL);
    expect(await regTab.evaluate(() => new URLSearchParams(location.search).get("demo"))).toBeNull();
    await regTab.close();

    await leave(page);
    await page.evaluate(() => {
      localStorage.clear();
      sessionStorage.clear();
    });
    expect(sent).toEqual([]);
  }
});

test("invalid ?demo= parameter is ignored and stripped before first render", async ({ page, baseURL }) => {
  const api = await mockApi(page, baseURL!);
  await page.goto("/dashboard?demo=bogus");
  await expect(page).toHaveURL(/\/demo$/);
  expect(await page.evaluate(() => sessionStorage.getItem("keepinibsa.demo"))).toBeNull();
  expect(api.requests).toEqual([]);
});

test("a demo alert of the second delegate survives a reload on detail and assistant, while unknown id still says missing", async ({
  page,
  baseURL,
}) => {
  const sent = await watch(page, baseURL!);
  await enter(page, "delegate");

  // Reload directly on second delegate's alert 100 detail and assistant pages
  await page.goto("/dashboard/alerts/100");
  await expect(page.locator(".who1 .nm")).not.toHaveCount(0);
  await page.reload();
  await expect(page.locator(".who1 .nm")).toBeVisible();
  await expect(page.locator(".hd .role")).not.toHaveText("Delegat Catalunya 1");

  await page.goto("/assistant/100");
  await expect(page.locator("#ch2")).toBeVisible();
  await page.reload();
  await expect(page.locator("#ch2")).toBeVisible();

  await page.goto("/dashboard/alerts/999999");
  await expect(page.locator(".state h2")).toHaveText("Aquesta alerta no existeix");
  expect(sent).toEqual([]);
});

test("history entries keep demo or session identity across Back, Forward, and blocked storage reload in both roles", async ({
  page,
  baseURL,
}) => {
  for (const [savedRole, demoRole, demoInner, sessionPath, sessionRoleText] of [
    ["sales_delegate", "delegate", "#c1", "/dashboard", "Delegat de prova 1"],
    ["regional_manager", "regional", "#vw-table", "/regional-dashboard", "Direcció regional"],
  ] as const) {
    const api = await mockApi(page, baseURL!);
    await seedSession(page, savedRole);

    // 1. Saved session inner page -> Landing -> Demo Chooser -> Enter Demo -> Back past Landing restores session
    await page.goto(sessionPath);
    await expect(page.locator(".hd .role")).toContainText(sessionRoleText);
    const beforeDemoCount = api.requests.length;

    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1, name: /Cada clínica compra amb un ritme\./ })).toBeVisible();
    await page.locator("#hroles").click();
    await expect(page).toHaveURL(/\/demo$/);
    await page.getByRole("button", { name: BUTTON[demoRole] }).locator(".btn").click();
    await expect(page).toHaveURL(new RegExp(`${HOME[demoRole]}$`));
    await expect(page.locator(".demo")).toContainText(LABEL);
    api.requests.length = 0;

    // Step deeper inside demo, verify history.state preserves router fields + demo, Exit demo -> Back restores demo -> Forward returns to Landing
    await page.locator(demoInner).click();
    await expect(page.locator(".demo")).toContainText(LABEL);
    expect(await page.evaluate(() => window.history.state)).toMatchObject({ demo: demoRole });
    expect(await page.evaluate(() => Object.keys(window.history.state ?? {}))).toEqual(
      expect.arrayContaining(["usr", "key", "idx", "demo"]),
    );
    await leave(page);
    expect(await page.evaluate(() => window.history.state?.demo ?? null)).toBeNull();
    await page.goBack();
    await expect(page.locator(".demo")).toContainText(LABEL);
    expect(api.requests).toEqual([]);
    await page.goForward();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("heading", { level: 1, name: /Cada clínica compra amb un ritme\./ })).toBeVisible();
    // Forward is out of the demo again, and the signed-in screens did not load on the way.
    expect(await page.evaluate(() => sessionStorage.getItem("keepinibsa.demo"))).toBeNull();
    expect(api.requests).toEqual([]);

    // Back past landing and chooser to the signed-in session entry ends demo and shows backend data
    await page.goBack();
    await expect(page.locator(".demo")).toContainText(LABEL);
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`${HOME[demoRole]}$`));
    await page.goBack();
    await expect(page).toHaveURL(/\/demo$/);
    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`${sessionPath}$`));
    await expect(page.locator(".demo")).not.toContainText(LABEL);
    await expect(page.locator(".demo")).toContainText("Sessió iniciada:");
    await expect(page.locator(".hd .role")).toContainText(sessionRoleText);

    // 2. Ctrl-click Exit -> Back -> check specifically on delegate alert 1 and regional table
    await page.goto("/demo");
    await page.getByRole("button", { name: BUTTON[demoRole] }).locator(".btn").click();
    await expect(page).toHaveURL(new RegExp(`${HOME[demoRole]}$`));
    api.requests.length = 0;
    const popupPromise = page.context().waitForEvent("page");
    await page.locator(demoInner).click({ modifiers: ["Control"] });
    const tab = await popupPromise;
    await expect(tab.locator(".demo")).toContainText(LABEL);
    await leave(tab);
    await tab.goBack();
    await expect(tab.locator(".demo")).toContainText(LABEL);
    if (demoRole === "delegate") {
      await expect(tab).toHaveURL(/\/dashboard\/alerts\/1$/);
      await expect(tab.locator(".who1 .nm")).not.toHaveText("Clínica de prova 1");
    } else {
      await expect(tab).toHaveURL(/\/regional-dashboard\/table$/);
    }
    expect(api.requests).toEqual([]);
    await tab.close();

    // 3. Blocked sessionStorage.setItem: Ctrl-click new tab -> reload preserves demo with 0 API requests
    const blockedContext = await page.context().browser()!.newContext({ baseURL });
    const blockedPage = await blockedContext.newPage();
    const blockedApi = await mockApi(blockedPage, baseURL!);
    // first: the seed writes its own mark before the page's sessionStorage starts to refuse
    await seedSession(blockedPage, savedRole);
    await blockedPage.addInitScript(() => {
      const origSet = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k: string, v: string) {
        if (this === window.sessionStorage) throw new DOMException("QuotaExceededError", "QuotaExceededError");
        return origSet.call(this, k, v);
      };
    });
    await blockedPage.goto(`/demo`);
    await blockedPage.getByRole("button", { name: BUTTON[demoRole] }).locator(".btn").click();
    await expect(blockedPage).toHaveURL(new RegExp(`${HOME[demoRole]}$`));
    blockedApi.requests.length = 0;

    const blockedTabPromise = blockedContext.waitForEvent("page");
    await blockedPage.locator(demoInner).click({ modifiers: ["Control"] });
    const blockedTab = await blockedTabPromise;
    await expect(blockedTab.locator(".demo")).toContainText(LABEL);
    await blockedTab.reload();
    await expect(blockedTab.locator(".demo")).toContainText(LABEL);
    expect(blockedApi.requests).toEqual([]);
    await blockedTab.close();

    // the saved session was one the app takes: after the demo it opens the real workspace
    await leave(blockedPage);
    await blockedPage.goto(sessionPath);
    await expect(blockedPage.locator(".demo")).toContainText("Sessió iniciada:");
    await expect(blockedPage.locator(".hd .role")).toContainText(sessionRoleText);
    expect(blockedApi.requests.length).toBeGreaterThan(0);
    await blockedContext.close();

    expect(beforeDemoCount).toBeGreaterThan(0);

    await page.evaluate(() => {
      localStorage.clear();
      sessionStorage.clear();
    });
  }
});
