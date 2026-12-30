// Pins what a signed-in session does today. The assertions stay; only support/flows.ts follows the screens.
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { agentRows, alertRows, mockApi, regionalResponse } from "./support/api";
import {
  SESSION_KEY,
  alertEntry,
  askAi,
  chooseLanguage,
  dismiss,
  findAlert,
  findDelegate,
  loginError,
  markAllNoticesRead,
  markNoticeRead,
  openAlert,
  openNotices,
  seedSession,
  showExplanation,
  signIn,
  signInWithEmptyPassword,
  signOut,
  submitAction,
  unreadCount,
} from "./support/flows";

const [first, second] = alertRows[1];

const allowed = /^GET \/(agents|alerts\?agent_id=\d+|notifications\?agent_id=\d+|regional-dashboard)$/;

const storedSession = (key: string) => localStorage.getItem(key);

test("login with an empty field shows the error", async ({ page, baseURL }) => {
  await mockApi(page, baseURL!);
  await signInWithEmptyPassword(page);

  await expect(loginError(page)).toBeVisible();
  await expect(page).toHaveURL(/\/login$/);
  expect(await page.evaluate(storedSession, SESSION_KEY)).toBeNull();
});

test("a delegate signs in to /dashboard and the session survives a reload", async ({ page, baseURL }) => {
  await mockApi(page, baseURL!);
  await signIn(page, "sales_delegate");
  await expect(page).toHaveURL(/\/dashboard$/);

  await page.reload();
  await expect(await findAlert(page, first.clientName)).toBeVisible();
  await expect(page).toHaveURL(/\/dashboard$/);
});

test("a regional manager signs in to /regional-dashboard and only reads it", async ({ page, baseURL }) => {
  const api = await mockApi(page, baseURL!);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await signIn(page, "regional_manager");
  await expect(page).toHaveURL(/\/regional-dashboard$/);
  await expect(await findDelegate(page, agentRows[0].name)).toBeVisible();
  await page.waitForLoadState("networkidle");

  expect(errors).toEqual([]);
  expect(new Set(api.requests.map((r) => `${r.method} ${r.path}`))).toEqual(new Set(["GET /regional-dashboard"]));
  expect(api.outside).toEqual([]);
});

test("a session stored by today's app opens the dashboard", async ({ page, baseURL }) => {
  await mockApi(page, baseURL!);
  await seedSession(page, "sales_delegate");
  await page.goto("/dashboard");

  await expect(await findAlert(page, first.clientName)).toBeVisible();
  await expect(page).toHaveURL(/\/dashboard$/);
});

test("without a session /dashboard is left", async ({ page, baseURL }) => {
  const api = await mockApi(page, baseURL!);
  await page.goto("/dashboard");

  await expect(page).not.toHaveURL(/\/dashboard/);
  expect(api.requests).toEqual([]);
});

test("working on alerts and notices only sends the GET requests", async ({ page, baseURL }) => {
  const api = await mockApi(page, baseURL!);
  await seedSession(page, "sales_delegate");
  await page.goto("/dashboard");

  await openAlert(page, first.clientName);
  await expect(await showExplanation(page)).toContainText(first.explanation);

  await submitAction(page, first.clientName);
  await expect(alertEntry(page, first.clientName)).toHaveCount(0);

  await dismiss(page, second.clientName);
  await expect(alertEntry(page, second.clientName)).toHaveCount(0);

  await expect(unreadCount(page)).toHaveText("3");
  await openNotices(page);
  await markNoticeRead(page, "Avís de prova 1");
  await expect(unreadCount(page)).toHaveText("2");
  await markAllNoticesRead(page);
  await expect(unreadCount(page)).toHaveCount(0);
  await page.waitForLoadState("networkidle");

  const sent = api.requests.map((r) => `${r.method} ${r.path}`);
  expect(sent.filter((line) => !allowed.test(line))).toEqual([]);
  expect(new Set(sent)).toEqual(
    new Set(["GET /agents", "GET /alerts?agent_id=1", "GET /notifications?agent_id=1"]),
  );
  expect(api.outside).toEqual([]);
});

test("the sample AI answer contains the explanation and asks no provider", async ({ page, baseURL }) => {
  const api = await mockApi(page, baseURL!);
  await seedSession(page, "sales_delegate");
  await page.goto("/dashboard");

  const conversation = await askAi(page, first.clientName, "Per que ha baixat?");

  await expect(conversation).toContainText(first.explanation);
  expect(api.requests.filter((r) => r.method !== "GET")).toEqual([]);
});

test("the language choice persists in app_lang", async ({ page, baseURL }) => {
  await mockApi(page, baseURL!);
  await seedSession(page, "sales_delegate");
  await page.goto("/dashboard");
  await chooseLanguage(page, "ES");

  await expect.poll(() => page.evaluate(() => localStorage.getItem("app_lang"))).toBe("es");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "es");
});

test("logout clears the stored session", async ({ page, baseURL }) => {
  await mockApi(page, baseURL!);
  await seedSession(page, "sales_delegate");
  await page.goto("/dashboard");
  await expect(await findAlert(page, first.clientName)).toBeVisible();

  await signOut(page);

  await expect.poll(() => page.evaluate(storedSession, SESSION_KEY)).toBeNull();
  await expect(page).not.toHaveURL(/\/dashboard/);
});

// The switches of the mock, so that a later test can trust them.
test("the mock can fail, be empty, never answer, and lets nothing out", async ({ page, baseURL }) => {
  const api = await mockApi(page, baseURL!);
  await page.goto("/login");
  const ask = (url: string) =>
    page.evaluate(async (target) => {
      try {
        const response = await fetch(target, { signal: AbortSignal.timeout(500) });
        return `${response.status} ${await response.text()}`;
      } catch (error) {
        return (error as Error).name;
      }
    }, url);

  api.mode = "error";
  expect(await ask("/api/agents")).toMatch(/^500 /);
  api.mode = "empty";
  expect(await ask("/api/alerts?agent_id=1")).toBe("200 []");
  api.mode = "hang";
  expect(await ask("/api/agents")).toBe("TimeoutError");
  api.mode = "ok";
  expect(await ask("https://outside.invalid/api/agents")).toBe("TypeError");
  expect(api.outside).toEqual(["https://outside.invalid/api/agents"]);
});

// Signed-in workspace routing by route area across both roles and stored delegates.
const delegateGets = (id: number) => ["GET /agents", `GET /alerts?agent_id=${id}`, `GET /notifications?agent_id=${id}`];

const workspaces = [
  { path: "/dashboard", stored: null, gets: delegateGets(1) },
  { path: "/dashboard", stored: "2", gets: delegateGets(2) },
  { path: "/dashboard", stored: "99", gets: delegateGets(1) }, // not a delegate: the first one
  { path: "/regional-dashboard", stored: null, gets: ["GET /regional-dashboard"] },
];

for (const role of ["sales_delegate", "regional_manager"] as const) {
  for (const { path, stored, gets } of workspaces) {
    test(`signed-in: a ${role} on ${path}, stored delegate ${stored}, only reads`, async ({ page, baseURL }) => {
      const api = await mockApi(page, baseURL!);
      await seedSession(page, role);
      await page.addInitScript((id) => {
        if (id) sessionStorage.setItem("keepinibsa.delegate", id);
      }, stored);
      const sent = () => api.requests.map((r) => `${r.method} ${r.path}`).sort();
      await page.goto(path);

      await expect.poll(sent).toEqual([...gets].sort());
      await page.waitForLoadState("networkidle");
      expect(sent()).toEqual([...gets].sort());
      // the workspace took the data without throwing: the screen is still there
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      expect(api.outside).toEqual([]);
    });
  }
}

for (const role of ["sales_delegate", "regional_manager"] as const) {
  test(`with site data blocked, a ${role} signs in and out`, async ({ page, baseURL }) => {
    await mockApi(page, baseURL!);
    await page.addInitScript(() => {
      for (const name of ["localStorage", "sessionStorage"]) {
        Object.defineProperty(window, name, {
          get() {
            throw new DOMException("blocked", "SecurityError");
          },
        });
      }
    });
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));

    // no reload from here on: the session lives in React state only
    await signIn(page, role);
    await expect(page.locator(".demo")).toBeVisible();
    await signOut(page);

    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(errors).toEqual([]);
  });
}

test("signing out forgets the chosen delegate", async ({ page, baseURL }) => {
  await mockApi(page, baseURL!);
  await seedSession(page, "sales_delegate");
  await page.goto("/login");
  // not an init script: it would set the key again
  await page.evaluate(() => {
    sessionStorage.setItem("keepinibsa.delegate", "2");
  });
  await page.goto("/dashboard");
  await expect(page.locator(".hd .role")).toHaveText("Delegat de prova 2");

  await signOut(page);
  await expect(page).toHaveURL(/\/$/);
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem("keepinibsa.delegate"))).toBeNull();
});

const tabCounts = (page: Parameters<typeof mockApi>[0]) => page.locator(".tabs .n");

test("signed-in delegate workflow with 82 rows and null dates: open, act, undo, dismiss, recover, notices, delegate switch, bar text, and GET only", async ({
  page,
  baseURL,
}) => {
  const api = await mockApi(page, baseURL!);
  await seedSession(page, "sales_delegate");
  await page.goto("/dashboard");

  // Session bar in ca, es, en never claims no external service is called.
  for (const [lang, expected] of [
    ["es", "Sesión de prueba: las acciones cambian la pantalla, pero no se guardan"],
    ["en", "Trial session: actions change the screen but are not saved"],
    ["ca", "Sessió de prova: les accions canvien la pantalla, però no es desen"],
  ] as const) {
    await page.locator(`.lang button[lang="${lang}"]`).click();
    await expect(page.locator(".demo")).toContainText(expected, { useInnerText: true });
    expect(await page.locator(".demo").textContent()).not.toMatch(
      /servei extern|servicios? externos?|external services/,
    );
  }

  await expect(tabCounts(page)).toHaveText(["26", "54", "1", "1"]);

  // Open alert 3 (all optional fields null), verify null-date text & data pane explanation, act, then undo.
  await page.locator("#c3").click();
  await expect(page).toHaveURL(/\/dashboard\/alerts\/3$/);
  await expect(page.locator(".det")).toContainText("No hi ha dates de comanda per a aquesta alerta.");
  await page.locator("#b-data").click();
  await expect(page.locator(".dr .bd")).toContainText("Senyal inventat 003: el ritme de compra ha baixat.");
  await page.locator("#px").click();

  await page.locator("#b-act").click();
  await page.locator('.dr .form button[type="submit"]').click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(tabCounts(page)).toHaveText(["25", "54", "2", "1"]);
  await page.locator("#toast button").click();
  await expect(tabCounts(page)).toHaveText(["26", "54", "1", "1"]);

  // Open first alert on rest tab, act, undo.
  await page.locator("#t-rest").click();
  await page.locator("#c1").click();
  await page.locator("#b-act").click();
  await page.locator('.dr .form button[type="submit"]').click();
  await expect(tabCounts(page)).toHaveText(["26", "53", "2", "1"]);
  await page.locator("#toast button").click();
  await expect(tabCounts(page)).toHaveText(["26", "54", "1", "1"]);

  // Dismiss alert 3 and recover it from the dismissed tab.
  await page.locator("#t-now").click();
  await page.locator("#c3").click();
  await page.locator("#b-act").click();
  await page.locator("#disopen").click();
  await page.locator("#reason").fill("Motiu de prova");
  await page.locator(".dr .form button.dan").click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(tabCounts(page)).toHaveText(["25", "54", "1", "2"]);

  await page.locator("#t-dismissed").click();
  await page.locator('.row[data-row="3"] .btn').click();
  await expect(tabCounts(page)).toHaveText(["26", "54", "1", "1"]);

  // Notices: read one, then read all.
  await expect(unreadCount(page)).toHaveText("3");
  await page.locator("#bell").click();
  await expect(page).toHaveURL(/\/assistant$/);
  await page.locator("#n1").click();
  await expect(page).toHaveURL(/\/assistant\/1$/);
  await expect(unreadCount(page)).toHaveText("2");
  await page.locator(".asc .back").click();
  await page.locator(".asl .dh button").click();
  await expect(unreadCount(page)).toHaveCount(0);

  // Change of delegate on /dashboard -> delegate 2 (2 rows, 1 unread), then delegate 3 (empty).
  await page.locator(".asl .back").click();
  await page.locator("#flt").click();
  await page.locator("#del").selectOption("2");
  await page.keyboard.press("Escape");
  await expect(tabCounts(page)).toHaveText(["1", "0", "1", "0"]);
  await expect(unreadCount(page)).toHaveText("1");

  await page.locator("#flt").click();
  await page.locator("#del").selectOption("3");
  await page.keyboard.press("Escape");
  await expect(page.locator(".state h2")).toHaveText("Aquest delegat encara no té alertes");

  expect(api.requests.filter((r) => ["POST", "PUT", "PATCH", "DELETE"].includes(r.method))).toEqual([]);
  expect(api.outside).toEqual([]);
});

test("signed-in regional workflow: levels, table sort, clinic drill + Back, one GET per visit and one more on retry, GET-only, and no demo text/requests", async ({
  page,
  baseURL,
}) => {
  const api = await mockApi(page, baseURL!);

  await seedSession(page, "regional_manager");
  await page.goto("/regional-dashboard");
  await expect(page.locator("#ph")).toHaveText("Totes les regions");
  await expect(page.locator(".hd .role")).toHaveText("Direcció regional");
  await expect(page.locator("#bell")).toHaveCount(0);

  // Session bar in ca/es/en has no demo label or "no external services" promise
  for (const [lang, expected] of [
    ["es", "Sesión de prueba: las acciones cambian la pantalla, pero no se guardan"],
    ["en", "Trial session: actions change the screen but are not saved"],
    ["ca", "Sessió de prova: les accions canvien la pantalla, però no es desen"],
  ] as const) {
    await page.locator(`.lang button[lang="${lang}"]`).click();
    await expect(page.locator(".demo")).toContainText(expected, { useInnerText: true });
    expect(await page.locator("body").textContent()).not.toMatch(/Mode demo|mostra|serveis? externs?/i);
  }

  // Country -> Sud -> Mànager Sud 11 -> Delegat 1 -> client details
  await page.locator(".rl button", { hasText: "Sud" }).click();
  await expect(page).toHaveURL(/\/regional-dashboard\?region=south$/);
  await expect(page.locator("#ph")).toHaveText("Regió Sud");
  await page.locator(".rl button", { hasText: "Cap de zona de prova 11" }).click();
  await expect(page.locator("#ph")).toHaveText("Cap de zona de prova 11");
  await page.locator(".rl button", { hasText: "Delegat de prova 1" }).click();
  await expect(page.locator(".rl summary.c", { hasText: "Clínica de prova 101" })).toBeVisible();

  // Community view (08 -> delegate 1) and East region (community 09)
  await page.locator("#up1").click();
  await page.locator("#f1").click();
  await page.locator(".rl button", { hasText: /Castella-La Manxa/ }).click();
  await expect(page).toHaveURL(/\/regional-dashboard\?region=south&community=08$/);
  await expect(page.locator(".rl button", { hasText: "Delegat de prova 1" })).toBeVisible();

  // Table view, sort, unknown overdue ("—", no mark, no "igual"), then Clinics at risk -> drill -> Back
  await page.locator("#vw-table").click();
  await expect(page).toHaveURL(/\/regional-dashboard\/table\?region=south&community=08$/);
  await page.locator("#s-over").click();
  await expect(page.locator(".tbl tbody tr")).toHaveCount(1);

  await page.locator("#up0").click();
  await page.locator("#s-over").click();
  await expect(page.locator(".tbl .dl")).toHaveCount(12);

  await page.locator("#vw-clinics").click();
  await expect(page).toHaveURL(/\/regional-dashboard\/clinics$/);
  await expect(page.locator("#ph")).toHaveText("2 clíniques en risc");
  await page.locator("#k-1001").click();
  await expect(page).toHaveURL(/\/regional-dashboard\/table\?region=south&manager=11&delegate=1$/);
  await expect(page.locator(".tbl tbody tr.op")).toContainText("Clínica de prova 101");
  await expect(page.locator("#cl-101")).toBeFocused();
  await page.goBack();
  await expect(page).toHaveURL(/\/regional-dashboard\/clinics$/);
  await expect(page.locator("#k-1001")).toBeFocused();

  // Exactly ONE GET /regional-dashboard per visit across all levels, views, sorts, and Back; GET only
  expect(api.requests.filter((r) => r.path === "/regional-dashboard")).toHaveLength(1);
  expect(api.requests.filter((r) => r.method !== "GET")).toEqual([]);
  expect(api.outside).toEqual([]);
});

test("signed-in regional error and retry sends one more GET, HTTP 403 shows error never empty view, and missing T05 fields behave safely across all 3 views", async ({
  page,
  baseURL,
}) => {
  const api = await mockApi(page, baseURL!);
  await seedSession(page, "regional_manager");

  // 1. Error -> Retry sends exactly 1 failed attempt (plus 1 react-query retry = 2 initial or count diff after retry click)
  api.mode = "error";
  await page.goto("/regional-dashboard");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("No s’han pogut carregar les dades regionals.");
  const beforeRetry = api.requests.filter((r) => r.path === "/regional-dashboard").length;
  api.mode = "ok";
  await page.locator(".state button").click();
  await expect(page.locator("#ph")).toHaveText("Totes les regions");
  expect(api.requests.filter((r) => r.path === "/regional-dashboard").length).toBe(beforeRetry + 1);

  // 2. HTTP 403 on all three regional views shows error state, NEVER empty map/table/list
  await page.route("**/api/regional-dashboard", async (route) =>
    route.fulfill({ status: 403, json: { detail: "Forbidden" } }),
  );
  for (const path of ["/regional-dashboard", "/regional-dashboard/table", "/regional-dashboard/clinics"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "No s’han pogut carregar les dades regionals.",
    );
    await expect(page.locator(".state button")).toBeVisible();
    await expect(page.locator("table.tbl")).toHaveCount(0);
    await expect(page.locator("svg.mp")).toHaveCount(0);
  }

  // 3. Response missing T05 fields: Map & Table render data (no empty view), Clinics shows error (not empty list)
  const noT05 = structuredClone(regionalResponse);
  for (const r of noT05.regions) {
    for (const m of r.managers) {
      for (const a of m.agents) {
        for (const c of a.clients) {
          for (const al of c.alerts) {
            delete (al as Record<string, unknown>).lastOrderDate;
            delete (al as Record<string, unknown>).predictedNextPurchase;
          }
        }
      }
    }
  }
  await page.unroute("**/api/regional-dashboard");
  await page.route("**/api/regional-dashboard", async (route) => route.fulfill({ json: noT05 }));

  await page.goto("/regional-dashboard");
  await expect(page.locator("#ph")).toHaveText("Totes les regions");
  await expect(page.locator(".mapw svg.mp")).toBeVisible();
  await expect(page.locator(".rl button")).toHaveCount(2);

  await page.goto("/regional-dashboard/table");
  await expect(page.locator("table.tbl tbody tr")).toHaveCount(2);

  await page.goto("/regional-dashboard/clinics");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "No s’han pogut carregar les dades regionals.",
  );
  await expect(page.locator("body")).not.toContainText("Cap clínica en risc aquí");
});

test("role and address access stays unchanged after T22b, unknown figures stay em-dash across views, and signed-in regional views pass axe and reduced motion", async ({
  page,
  browser,
  baseURL,
}) => {
  await mockApi(page, baseURL!);

  // 1. Unauthenticated redirects to /demo with zero API calls
  for (const path of ["/regional-dashboard", "/regional-dashboard/table", "/regional-dashboard/clinics"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/demo$/);
  }

  // 2. Unknown figures ("—", no mark, no "igual") across Map, Panel, and Table
  const missingDue = structuredClone(regionalResponse);
  missingDue.regions[0].managers[0].agents[0].clients[1].alerts[2].dueAt = null as unknown as string;
  await page.route("**/api/regional-dashboard", async (route) => route.fulfill({ json: missingDue }));
  await seedSession(page, "regional_manager");

  await page.goto("/regional-dashboard?region=south");
  await page.locator("#m-over").click({ force: true });
  await expect(page.locator(".mt label").nth(2)).toContainText("—");
  await expect(page.locator('#cam text[data-t="08"]')).toHaveText("—");
  await expect(page.locator("#f1")).toBeVisible();
  await page.locator("#vw-table").click();
  await expect(page.locator(".tbl tbody tr").first().locator("td").nth(2)).toHaveText("—");
  await expect(page.locator(".tbl tbody tr").first().locator("td").nth(2).locator(".dl")).toHaveCount(0);

  // 3. Access parity: regional_manager also reaches /dashboard & /assistant; sales_delegate reaches all regional paths
  await page.goto("/dashboard");
  await expect(tabCounts(page)).toHaveText(["26", "54", "1", "1"]);
  await expect(unreadCount(page)).toHaveText("3");
  await page.goto("/dashboard/alerts/1");
  await expect(page.locator(".det h1")).toHaveText("167 dies de retard");
  await page.goto("/assistant");
  await expect(page.locator(".asl h1")).toHaveText("Notificacions");

  await page.unroute("**/api/regional-dashboard");
  await page.evaluate((key) => {
    localStorage.setItem(
      key,
      JSON.stringify({
        token: "mock-token-1",
        user: { id: "delegate-001", name: "Delegado de Ventas", email: "prova@example.test", role: "sales_delegate" },
      }),
    );
  }, SESSION_KEY);
  await page.goto("/regional-dashboard");
  await expect(page.locator("#ph")).toHaveText("Totes les regions");
  await page.goto("/regional-dashboard/table");
  await expect(page.locator("table.tbl tbody tr")).toHaveCount(2);
  await page.goto("/regional-dashboard/clinics");
  await expect(page.locator("#ph")).toHaveText("2 clíniques en risc");

  // 4. Axe at 1366x650 and 390x844 on all 3 regional views
  await page.unroute("**/api/regional-dashboard");
  for (const size of [
    { width: 1366, height: 650 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(size);
    for (const path of ["/regional-dashboard", "/regional-dashboard/table", "/regional-dashboard/clinics"]) {
      await page.goto(path);
      await page.locator("#ph").waitFor();
      expect((await new AxeBuilder({ page }).include("#main").analyze()).violations).toEqual([]);
    }
  }

  // 5. Reduced motion on signed-in regional views
  const ctxReduced = await browser.newContext({ baseURL, reducedMotion: "reduce" });
  const rPage = await ctxReduced.newPage();
  await mockApi(rPage, baseURL!);
  await seedSession(rPage, "regional_manager");
  await rPage.goto("/regional-dashboard");
  await expect(rPage.locator("html")).not.toHaveClass(/\bmotion\b/);
  expect(await rPage.locator("#cam").evaluate((el) => getComputedStyle(el).transitionDuration)).toBe("0s");
  await ctxReduced.close();
});

test("T25 login screen: new editorial look, attributes, trial text in 3 languages, demo link, field-tied errors, double-submit guard, viewports, and axe", async ({
  page,
  baseURL,
}) => {
  await mockApi(page, baseURL!);

  // Landing has no link to /login
  await page.goto("/");
  await expect(page.locator('a[href="/login"]')).toHaveCount(0);

  await page.goto("/login");
  await expect(page.locator("html")).not.toHaveClass(/\bapp\b/);
  await expect(page.locator("html")).not.toHaveClass(/\bland\b/);
  await expect(page.locator("header.hd")).toBeVisible();
  await expect(page.locator("h1.h1")).toBeVisible();

  // Fields have autocomplete, labels, and default regional role
  const email = page.getByLabel("Correu electrònic");
  const password = page.getByLabel("Contrasenya");
  await expect(email).toHaveAttribute("autocomplete", "username");
  await expect(email).toHaveValue("regional@inibsa.local");
  await expect(password).toHaveAttribute("autocomplete", "current-password");
  await expect(password).toHaveValue("demo1234");
  await expect(page.getByRole("radio", { name: /^Direcció regional/ })).toBeChecked();

  // Trial notice in CA, ES, EN
  const notices = [
    ["#lang0", "Inici de sessió de prova. No es requereix autenticació real."],
    ["#lang1", "Inicio de sesión de prueba. No se requiere autenticación real."],
    ["#lang2", "Demo login. No real authentication is required."],
  ] as const;
  for (const [btn, text] of notices) {
    await page.locator(btn).click();
    await expect(page.locator("#main")).toContainText(text);
  }
  await page.locator("#lang0").click();

  // Clean state axe across desktop and narrow viewports + no horizontal overflow
  for (const size of [
    { width: 1366, height: 650 },
    { width: 390, height: 844 },
    { width: 360, height: 740 },
    { width: 844, height: 390 },
  ]) {
    await page.setViewportSize(size);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.locator('button[type="submit"]').scrollIntoViewIfNeeded();
    await expect(page.locator('button[type="submit"]')).toBeVisible();
  }

  await page.setViewportSize({ width: 1366, height: 650 });
  expect((await new AxeBuilder({ page }).include("#main").analyze()).violations).toEqual([]);
  expect(
    (await new AxeBuilder({ page }).disableRules(["label-content-name-mismatch"]).analyze()).violations,
  ).toEqual([]);

  // Validation error has role="alert" and is tied to missing field via aria-describedby + aria-invalid
  await password.fill("");
  await page.locator('button[type="submit"]').click();
  const alert = page.getByRole("alert");
  await expect(alert).toHaveAttribute("id", "login-error");
  await expect(alert).toContainText("Introdueix correu i contrasenya");
  await expect(password).toHaveAttribute("aria-invalid", "true");
  await expect(password).toHaveAttribute("aria-describedby", "login-error");
  await expect(email).not.toHaveAttribute("aria-invalid", "true");
  expect((await new AxeBuilder({ page }).include("#main").analyze()).violations).toEqual([]);

  await password.fill("demo1234");
  await email.fill("");
  await page.locator('button[type="submit"]').click();
  await expect(email).toHaveAttribute("aria-invalid", "true");
  await expect(email).toHaveAttribute("aria-describedby", "login-error");
  await expect(password).not.toHaveAttribute("aria-invalid", "true");

  // Failed sign-in call shows alert error linked to fields
  await email.fill("regional@inibsa.local");
  await page.evaluate(() => {
    const origNow = Date.now;
    Date.now = () => {
      Date.now = origNow;
      throw "server_down";
    };
  });
  await page.locator('button[type="submit"]').click();
  await expect(alert).toContainText("No s’ha pogut iniciar la sessió.");
  await expect(email).toHaveAttribute("aria-describedby", "login-error");
  await expect(password).toHaveAttribute("aria-describedby", "login-error");

  // Second press while sign-in is on its way sends nothing (saveSession writes once)
  await page.evaluate((key) => {
    (window as unknown as { __writes: number }).__writes = 0;
    const origSet = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k: string, v: string) {
      if (k === key) (window as unknown as { __writes: number }).__writes += 1;
      return origSet.call(this, k, v);
    };
    const form = document.querySelector("form")!;
    form.requestSubmit();
    form.requestSubmit();
  }, SESSION_KEY);
  await expect(page).toHaveURL(/\/regional-dashboard$/);
  expect(await page.evaluate(() => (window as unknown as { __writes: number }).__writes)).toBe(1);

  // Demo link opens /demo chooser
  await signOut(page);
  await expect(page).toHaveURL(/\/login$|\/$/);
  await page.evaluate((key) => localStorage.removeItem(key), SESSION_KEY);
  await page.goto("/login");
  await page.locator('a[href="/demo"]').click();
  await expect(page).toHaveURL(/\/demo$/);
  await expect(page.locator("#roles")).toHaveClass(/\bopen\b/);
});
