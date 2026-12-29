// Pins what a signed-in session does today. The assertions stay; only support/flows.ts follows the screens.
import { expect, test } from "@playwright/test";

import { agentRows, alertRows, mockApi } from "./support/api";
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

// The new pages, reached with the branch's preview switch until T22b.
const delegateGets = (id: number) => ["GET /agents", `GET /alerts?agent_id=${id}`, `GET /notifications?agent_id=${id}`];

const previews = [
  { path: "/dashboard", stored: null, gets: delegateGets(1) },
  { path: "/dashboard", stored: "2", gets: delegateGets(2) },
  { path: "/dashboard", stored: "99", gets: delegateGets(1) }, // not a delegate: the first one
  { path: "/regional-dashboard", stored: null, gets: ["GET /regional-dashboard"] },
];

for (const role of ["sales_delegate", "regional_manager"] as const) {
  for (const { path, stored, gets } of previews) {
    test(`preview: a ${role} on ${path}, stored delegate ${stored}, only reads`, async ({ page, baseURL }) => {
      const api = await mockApi(page, baseURL!);
      await seedSession(page, role);
      await page.addInitScript((id) => {
        sessionStorage.setItem("keepinibsa.preview", "1");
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

test("preview: signing out forgets the chosen delegate", async ({ page, baseURL }) => {
  await mockApi(page, baseURL!);
  await seedSession(page, "sales_delegate");
  await page.goto("/login");
  // not an init script: it would set the key again
  await page.evaluate(() => {
    sessionStorage.setItem("keepinibsa.preview", "1");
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

test("signed-in regional manager stays on old regional page with old shell, preview switch still renders stub there, and delegate paths show delegate screens", async ({
  page,
  baseURL,
}) => {
  const api = await mockApi(page, baseURL!);
  await seedSession(page, "regional_manager");

  // Without preview switch: old regional screen and old shell (no bell).
  await page.goto("/regional-dashboard");
  await expect(page.locator(".hd .role")).toHaveText("Direcció regional");
  await expect(await findDelegate(page, agentRows[0].name)).toBeVisible();
  await expect(page.locator("#bell")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Notificacions" })).toHaveCount(0);

  // With preview switch: regional path renders the new regional screen until T22b.
  await page.evaluate(() => sessionStorage.setItem("keepinibsa.preview", "1"));
  await page.reload();
  await expect(page.locator("#ph")).toHaveText("Totes les regions");
  await page.evaluate(() => sessionStorage.removeItem("keepinibsa.preview"));

  // Delegate paths show the delegate screens and delegate bell regardless of role.
  await page.goto("/dashboard");
  await expect(tabCounts(page)).toHaveText(["26", "54", "1", "1"]);
  await expect(unreadCount(page)).toHaveText("3");
  await page.goto("/dashboard/alerts/1");
  await expect(page.locator(".det h1")).toHaveText("167 dies de retard");
  await expect(page.locator(".det")).toContainText("Clínica de prova 001");
  await page.goto("/assistant");
  await expect(page.locator(".asl h1")).toHaveText("Notificacions");

  expect(api.requests.filter((r) => ["POST", "PUT", "PATCH", "DELETE"].includes(r.method))).toEqual([]);
  expect(api.outside).toEqual([]);
});
