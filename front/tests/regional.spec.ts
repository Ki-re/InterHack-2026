import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { blockOutside, mockApi, regionalResponse } from "./support/api";
import { seedSession } from "./support/flows";
import { enterDemo } from "./support/session";

const METRIC_VALUES = (page: Page) => page.locator(".mt label b");
const ROW_TEXTS = (page: Page) => page.locator(".rl li button, .rl li summary.c");

async function openPreviewRegional(page: Page, query = "") {
  await seedSession(page, "regional_manager");
  await page.addInitScript(() => {
    sessionStorage.setItem("keepinibsa.preview", "1");
    localStorage.setItem("app_lang", "ca");
  });
  await page.goto(`/regional-dashboard${query}`);
}

const REGION_ROWS = [
  ["south", "Sud", "60", "46", "18", "50%", "184", "68%", "28 h", "22", "12"],
  ["canary", "Canàries", "54", "8", "3", "48%", "27", "63%", "36 h", "3", "2"],
  ["east", "Est", "70", "37", "14", "50%", "181", "75%", "25 h", "14", "8"],
  ["north", "Nord", "80", "28", "5", "49%", "186", "83%", "20 h", "9", "4"],
  ["balearic", "Balears", "84", "3", "0", "50%", "22", "86%", "23 h", "2", "0"],
] as const;

const MANAGER_ROWS = [
  ["south", "Mànager Sud A", "43", "30"],
  ["canary", "Mànager Canàries", "54", "8"],
  ["east", "Mànager Est B", "63", "18"],
  ["east", "Mànager Est A", "74", "19"],
  ["north", "Mànager Nord A", "74", "21"],
  ["south", "Mànager Sud B", "74", "16"],
  ["balearic", "Mànager Balears", "84", "3"],
  ["north", "Mànager Nord B", "89", "7"],
] as const;

// [id, region, manager, name, score, pend, total, high, dis, resp]
const DELEGATE_ROWS = [
  ["0", "east", "east-a", "Delegat Catalunya 1", "44", "10", "24", "4", "1", "26 h"],
  ["1", "east", "east-a", "Delegat Catalunya 2", "81", "6", "49", "2", "2", "21 h"],
  ["2", "east", "east-a", "Delegat Aragó", "89", "3", "28", "0", "0", "18 h"],
  ["3", "east", "east-b", "Delegat Comunitat Valenciana", "62", "13", "54", "6", "3", "31 h"],
  ["4", "east", "east-b", "Delegat Múrcia", "67", "5", "26", "2", "2", "27 h"],
  ["5", "north", "north-a", "Delegat Galícia", "78", "6", "43", "2", "2", "22 h"],
  ["6", "north", "north-a", "Delegat Astúries", "89", "2", "19", "0", "0", "16 h"],
  ["7", "north", "north-a", "Delegat Cantàbria", "75", "3", "14", "2", "0", "25 h"],
  ["8", "north", "north-a", "Delegat Castella i Lleó", "64", "10", "39", "3", "2", "29 h"],
  ["9", "north", "north-b", "Delegat País Basc", "92", "3", "41", "2", "0", "14 h"],
  ["10", "north", "north-b", "Delegat Navarra", "89", "2", "18", "0", "0", "19 h"],
  ["11", "north", "north-b", "Delegat La Rioja", "83", "2", "12", "0", "0", "20 h"],
  ["12", "south", "south-a", "Delegat Andalusia", "46", "22", "65", "11", "5", "38 h"],
  ["13", "south", "south-a", "Delegat Extremadura", "37", "8", "21", "5", "2", "44 h"],
  ["14", "south", "south-b", "Delegat Madrid", "81", "8", "67", "3", "3", "17 h"],
  ["15", "south", "south-b", "Delegat Castella-La Manxa", "61", "8", "31", "3", "2", "30 h"],
  ["16", "balearic", "balearic", "Delegat Illes Balears", "84", "3", "22", "2", "0", "23 h"],
  ["17", "canary", "canary", "Delegat Canàries", "54", "8", "27", "3", "2", "36 h"],
] as const;

test("Appendix B region and manager figures, focus toggles, metrics, zero network, and axe", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (req) => {
    const url = req.url();
    if (!url.startsWith("http://127.0.0.1:4411") || url.includes("/api/")) {
      requests.push(`${req.method()} ${url}`);
    }
  });

  await enterDemo(page, "regional");
  await expect(page.locator("#ph")).toHaveText("Totes les regions");
  await expect(page.locator(".stt")).toHaveText("Requereix seguiment");
  await expect(METRIC_VALUES(page)).toHaveText(["70", "122", "40", "49%"]);
  await expect(page.locator(".mapw")).toBeEmpty();

  const axeCountry = await new AxeBuilder({ page }).include("#main").analyze();
  expect(axeCountry.violations).toEqual([]);

  // More metrics on country (Appendix B All row)
  await page.locator("#more summary").click();
  await expect(page.locator("#more .mets dd")).toHaveText(["600", "75%", "24 h", "50", "26"]);

  // Appendix B regions across score, pending, overdue, avg churn
  for (const [metricIndex, radio] of [
    [2, "#m-score"],
    [3, "#m-pend"],
    [4, "#m-over"],
    [5, "#m-churn"],
  ] as const) {
    await page.locator(radio).click({ force: true });
    for (const row of REGION_ROWS) {
      await expect(page.locator(".rl button", { hasText: row[1] }).locator(".v")).toHaveText(row[metricIndex]);
    }
  }
  await page.locator("#m-score").click({ force: true });

  // Focus de risc lists worst 3 managers and worst 5 delegates
  await page.locator("#f1").click();
  await expect(page.locator(".rl .g")).toHaveText(["Mànagers", "Delegats"]);
  await expect(page.locator(".rl button")).toHaveCount(8);
  await expect(page.locator(".rl button").first()).toContainText("Mànager Sud A");
  await page.locator("#f0").click();

  // Appendix B managers (score and pending) inside their regions
  for (const [zone, name, score, pend] of MANAGER_ROWS) {
    const regionName = REGION_ROWS.find((r) => r[0] === zone)![1];
    await page.locator(".rl button", { has: page.locator("b", { hasText: new RegExp(`^${regionName}$`) }) }).click();
    const btn = page.locator(".rl button", { hasText: name });
    await expect(btn.locator(".v")).toHaveText(score);
    await expect(btn).toContainText(`${pend} pendents`);
    await page.locator("#up0").click();
    await expect(page.locator("#ph")).toHaveText("Totes les regions");
  }

  expect(requests).toEqual([]);
});

test("Appendix B 18 delegate rows keep exact score, pending, and more metrics", async ({ page }) => {
  await enterDemo(page, "regional");
  for (const [id, region, manager, name, score, pend, total, high, dis, resp] of DELEGATE_ROWS) {
    await page.goto(`/regional-dashboard?region=${region}&manager=${manager}&delegate=${id}`);
    await expect(page.locator("#ph")).toHaveText(name);
    await expect(METRIC_VALUES(page).nth(0)).toHaveText(score);
    await expect(METRIC_VALUES(page).nth(1)).toHaveText(pend);
    if (!(await page.locator("#more[open]").count())) {
      await page.locator("#more summary").click();
    }
    const dd = page.locator("#more .mets dd");
    await expect(dd.nth(0)).toHaveText(total);
    await expect(dd.nth(2)).toHaveText(resp);
    await expect(dd.nth(3)).toHaveText(high);
    await expect(dd.nth(4)).toHaveText(dis);
  }
});

test("demo deep levels: breadcrumb, reload, invalid query fallback, 24 clients toggle, exclusive details, and axe", async ({
  page,
}) => {
  await enterDemo(page, "regional");

  // South -> Mànager Sud A -> Delegat Extremadura (keeps reload)
  await page.locator(".rl button", { hasText: "Sud" }).click();
  await expect(page.locator("#ph")).toHaveText("Regió Sud");
  await expect(page.locator("#up0")).toHaveText("Espanya");

  await page.locator(".rl button", { hasText: "Mànager Sud A" }).click();
  await expect(page.locator("#ph")).toHaveText("Mànager Sud A");
  await page.locator(".rl button", { hasText: "Delegat Extremadura" }).click();
  await expect(page).toHaveURL(/region=south&manager=south-a&delegate=13/);
  await expect(page.locator("#ph")).toHaveText("Delegat Extremadura");
  await expect(METRIC_VALUES(page)).toHaveText(["37", "8", "3", "54%"]);

  const axeDeep = await new AxeBuilder({ page }).include("#main").analyze();
  expect(axeDeep.violations).toEqual([]);

  // Reload keeps the deep level
  await page.reload();
  await expect(page.locator("#ph")).toHaveText("Delegat Extremadura");
  await expect(page.locator(".cr button")).toHaveCount(3);

  // Exclusive details: opening second closes first
  await page.locator(".rl summary.c").nth(0).click();
  await expect(page.locator(".rl details[open]")).toHaveCount(1);
  await page.locator(".rl summary.c").nth(1).click();
  await expect(page.locator(".rl details[open]")).toHaveCount(1);

  // Delegate 0 has 24 clients (8 shown, then Veure els 24 clients)
  await page.goto("/regional-dashboard?region=east&manager=east-a&delegate=0");
  await expect(page.locator(".rl details")).toHaveCount(8);
  await page.locator(".rl .all").click();
  await expect(page.locator(".rl details")).toHaveCount(24);

  // Unknown manager under south falls back to south; unknown region falls back to country
  await page.goto("/regional-dashboard?region=south&manager=east-a");
  await expect(page.locator("#ph")).toHaveText("Regió Sud");
  await expect(page.locator(".rl button", { hasText: "Mànager Sud A" })).toBeVisible();

  await page.goto("/regional-dashboard?region=atlantis");
  await expect(page.locator("#ph")).toHaveText("Totes les regions");
});

test("demo keyboard navigation: radios, toggles, details, breadcrumb, and heading focus on level change", async ({
  page,
}) => {
  await enterDemo(page, "regional");

  // Keyboard select pending radio
  await page.locator("#m-score").focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#m-pend")).toBeChecked();
  await expect(page.locator("#m-pend")).toBeFocused();

  // Keyboard toggle Focus de risc and back
  await page.locator("#f0").focus();
  await page.keyboard.press("Tab");
  await expect(page.locator("#f1")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#f1")).toHaveAttribute("aria-pressed", "true");
  await page.locator("#f0").press("Enter");

  // Scroll panel down, then press into a region -> heading focuses and #main / #lst reset to top
  await page.locator("#lst").evaluate((el) => {
    el.scrollTop = 120;
  });
  await page.locator(".rl button").first().focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#ph")).toHaveText("Regió Sud");
  await expect(page.locator("#ph")).toBeFocused();
  expect(await page.locator("#lst").evaluate((el) => el.scrollTop)).toBe(0);

  // Drill down to delegate -> open client details with keyboard -> back up via breadcrumb #up0
  await page.locator(".rl button", { hasText: "Mànager Sud A" }).press("Enter");
  await expect(page.locator("#ph")).toBeFocused();
  await page.locator(".rl button", { hasText: "Delegat Extremadura" }).press("Enter");
  await expect(page.locator("#ph")).toBeFocused();
  await page.locator(".rl summary.c").first().focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".rl details[open]")).toHaveCount(1);

  await page.locator("#up0").focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#ph")).toHaveText("Totes les regions");
  await expect(page.locator("#ph")).toBeFocused();
});

test("demo ViewSwitch keeps level query, does not add history on current view, and sets data-dir=same across views", async ({
  page,
}) => {
  await enterDemo(page, "regional");
  await page.locator(".rl button", { hasText: "Sud" }).click();
  await expect(page).toHaveURL(/\/regional-dashboard\?region=south$/);

  const beforeLen = await page.evaluate(() => history.length);
  await page.locator("#vw-map").click();
  expect(await page.evaluate(() => history.length)).toBe(beforeLen);
  await expect(page).toHaveURL(/\/regional-dashboard\?region=south$/);

  await page.locator("#vw-table").click();
  await expect(page).toHaveURL(/\/regional-dashboard\/table\?region=south$/);
  await expect(page.locator("html")).toHaveAttribute("data-dir", "same");

  await page.locator("#vw-clinics").click();
  await expect(page).toHaveURL(/\/regional-dashboard\/clinics\?region=south$/);
  await expect(page.locator("html")).toHaveAttribute("data-dir", "same");

  await page.locator("#vw-map").click();
  await expect(page).toHaveURL(/\/regional-dashboard\?region=south$/);
  await expect(page.locator("#ph")).toHaveText("Regió Sud");
});

test("signed-in agent 1 in communities 01 and 08 (kept on reload) vs under manager 11, empty community, zero-delegate region, and 82 clients", async ({
  page,
  baseURL,
}) => {
  await blockOutside(page, baseURL!);
  const api = await mockApi(page, baseURL!);

  // Community 01 (score 21) and community 08 (score 67 -> kept when opening delegate, also on reload)
  await openPreviewRegional(page, "?region=south");
  await page.locator("#f1").click();
  await expect(page.locator(".rl button", { hasText: "Andalusia" }).locator(".v")).toHaveText("21");
  await page.locator(".rl button", { hasText: "Andalusia" }).click();
  await expect(page.locator(".rl button", { hasText: "Delegat de prova 1" }).locator(".v")).toHaveText("21");

  await page.goto("/regional-dashboard?region=south&community=08");
  await expect(page.locator(".rl button", { hasText: "Delegat de prova 1" }).locator(".v")).toHaveText("67");
  await page.locator(".rl button", { hasText: "Delegat de prova 1" }).click();
  await expect(page).toHaveURL(/\?region=south&community=08&delegate=1$/);
  await expect(METRIC_VALUES(page).first()).toHaveText("67");
  await page.reload();
  await expect(page).toHaveURL(/\?region=south&community=08&delegate=1$/);
  await expect(METRIC_VALUES(page).first()).toHaveText("67");

  // From manager 11 -> opens under manager 11 with score 37
  await page.goto("/regional-dashboard?region=south&manager=11");
  await expect(page.locator(".rl button", { hasText: "Delegat de prova 1" }).locator(".v")).toHaveText("37");
  await page.locator(".rl button", { hasText: "Delegat de prova 1" }).click();
  await expect(page).toHaveURL(/\?region=south&manager=11&delegate=1$/);
  await expect(METRIC_VALUES(page).first()).toHaveText("37");

  // Empty community renders ui.state.region_empty
  await page.goto("/regional-dashboard?region=east&community=10");
  await expect(page.locator(".pn .state")).toHaveText("Aquí no hi ha cap alerta");

  // Custom mock: north region with a manager and 0 delegates (must not divide by zero) + 82 clients under agent 1
  const big = structuredClone(regionalResponse);
  big.regions.push({
    id: 3,
    slug: "north",
    name: "Nord",
    kpis: big.kpis,
    managers: [
      {
        id: 13,
        name: "Cap de zona de prova Nord",
        email: "cap13@example.test",
        kpis: big.kpis,
        agents: [],
      },
    ],
    ccaaKpis: [],
  });
  const agent1 = big.regions[0].managers[0].agents[0];
  const tpl = agent1.clients[0];
  agent1.clients = Array.from({ length: 82 }, (_, i) => ({
    ...tpl,
    id: 500 + i,
    name: `Clínica 82-${String(i + 1).padStart(2, "0")}`,
    alerts: [{ ...tpl.alerts[0], id: 9000 + i }],
  }));
  await page.route(
    (url) => url.pathname === "/api/regional-dashboard",
    async (route) => route.fulfill({ json: big }),
  );
  await page.goto("/regional-dashboard");
  await expect(page.locator(".rl button", { hasText: "Nord" }).locator(".v")).toHaveText("0");
  await expect(page.locator(".rl button", { hasText: "Nord" }).locator(".v")).not.toContainText("NaN");

  await page.goto("/regional-dashboard?region=south&manager=11&delegate=1");
  await expect(page.locator(".rl details")).toHaveCount(8);
  await page.locator(".rl .all").click();
  await expect(page.locator(".rl details")).toHaveCount(82);

  expect(api.requests.filter((r) => !["GET"].includes(r.method))).toEqual([]);
  expect(api.outside).toEqual([]);
});

test("signed-in loading shows status line and skeleton bars beside an empty map area", async ({ page, baseURL }) => {
  const api = await mockApi(page, baseURL!);
  api.mode = "hang";
  await openPreviewRegional(page);

  await expect(page.locator("#main")).toHaveClass(/\bregv\b/);
  await expect(page.locator(".mapw")).toBeEmpty();
  await expect(page.locator('.pn p[role="status"]')).toHaveText("Carregant dades regionals…");
  await expect(page.locator(".pn .sk")).toHaveCount(5);
});

test("regional_manager: a refresh that fails keeps what is on screen", async ({ page, baseURL }) => {
  const api = await mockApi(page, baseURL!);
  const path = "/regional-dashboard";
  const asked = () => api.requests.filter((r) => r.path === path).length;
  const answered = () => page.waitForResponse((r) => r.url().endsWith(`/api${path}`));
  await page.clock.install();
  await openPreviewRegional(page);
  await expect(page.locator("#ph")).toHaveText("Totes les regions");
  await expect(METRIC_VALUES(page).first()).toHaveText("45");
  expect(asked()).toBe(1);

  api.mode = "error";
  await page.clock.fastForward(70_000);
  const refresh = answered();
  await page.context().setOffline(true);
  await page.context().setOffline(false);
  await (await refresh).finished();
  const retry = answered();
  await page.clock.fastForward(5_000);
  await (await retry).finished();
  expect(asked()).toBe(3);
  await page.clock.runFor(1_000);

  await expect(page.locator("#ph")).toHaveText("Totes les regions");
  await expect(METRIC_VALUES(page).first()).toHaveText("45");
  await expect(ROW_TEXTS(page).first()).toBeVisible();
});

test("regional_manager: a first load that fails can be tried again", async ({ page, baseURL }) => {
  const api = await mockApi(page, baseURL!);
  api.mode = "error";
  await openPreviewRegional(page);

  await expect(page.getByRole("heading", { level: 1 })).toHaveText("No s’han pogut carregar les dades regionals.");
  await expect(page.locator(".state button")).toBeVisible();

  api.mode = "ok";
  await page.locator(".state button").click();
  await expect(page.locator("#ph")).toHaveText("Totes les regions");
  await expect(METRIC_VALUES(page).first()).toHaveText("45");
});

test("signed-in pending alert without due date shows — in panel and list and sorts null overdue rows last", async ({
  page,
  baseURL,
}) => {
  await blockOutside(page, baseURL!);
  await mockApi(page, baseURL!);
  const missingDue = structuredClone(regionalResponse);
  // Make agent 1's pending alert in client 102 (community 08) lack a due date so overdue becomes null.
  missingDue.regions[0].managers[0].agents[0].clients[1].alerts[2].dueAt = null as unknown as string;
  await page.route(
    (url) => url.pathname === "/api/regional-dashboard",
    async (route) => route.fulfill({ json: missingDue }),
  );

  await openPreviewRegional(page, "?region=south&manager=11&delegate=1");
  await page.locator("#m-over").click({ force: true });
  await expect(METRIC_VALUES(page).nth(2)).toHaveText("—");
  await expect(page.locator(".rl summary.c", { hasText: "Clínica de prova 102" }).locator(".v")).toHaveText("—");

  const values = await page.locator(".rl summary.c .v").allTextContents();
  expect(values).toEqual(["1", "0", "—"]);

  await page.goto("/regional-dashboard?region=south");
  await page.locator("#f1").click();
  await page.locator("#m-over").click({ force: true });
  const communityValues = await page.locator(".rl button .v").allTextContents();
  expect(communityValues).toEqual(["1", "0", "—"]);
});
