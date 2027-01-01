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
  await expect(page.locator(".mapw svg.mp")).toBeVisible();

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

  // Exclusive details: opening second closes first, and client details translate labels cleanly
  await page.locator(".rl summary.c").nth(0).click();
  await expect(page.locator(".rl details[open]")).toHaveCount(1);
  await expect(page.locator(".rl details[open] .mini")).toContainText("Valor del client");
  await page.locator(".rl summary.c").nth(1).click();
  await expect(page.locator(".rl details[open]")).toHaveCount(1);

  // Delegate 0 has 24 clients (8 shown, then Veure els 24 clients -> focus goes to 9th summary)
  await page.goto("/regional-dashboard?region=east&manager=east-a&delegate=0");
  await expect(page.locator(".rl details")).toHaveCount(8);
  await page.locator(".rl .all").click();
  await expect(page.locator(".rl details")).toHaveCount(24);
  await expect(page.locator(".rl summary.c").nth(8)).toBeFocused();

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

  // Empty community renders ui.state.region_empty, no status line, — for score/churn, 0 for pending/overdue
  await page.goto("/regional-dashboard?region=east&community=10");
  await expect(page.locator(".pn .state")).toHaveText("Aquí no hi ha cap alerta");
  await expect(page.locator(".pn .stt")).toHaveCount(0);
  await expect(page.locator("#m-score + span b")).toHaveText("—");
  await expect(page.locator("#m-pend + span b")).toHaveText("0");
  await expect(page.locator("#m-over + span b")).toHaveText("0");
  await expect(page.locator("#m-churn + span b")).toHaveText("—");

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
  await expect(page.locator(".rl button", { hasText: "Nord" }).locator(".v")).toHaveText("—");
  await page.locator("#f1").click();
  await expect(page.locator(".rl button", { hasText: "Cap de zona de prova Nord" })).toHaveCount(0);

  // Table agrees: — for score/churn, 0 for pending/overdue, no critical status, and sorts last in both directions
  await page.goto("/regional-dashboard/table");
  const northRow = page.locator(".tbl tbody tr", { hasText: "Nord" });
  await expect(northRow.locator("td").nth(0)).toHaveText("—");
  await expect(northRow.locator("td").nth(1)).toHaveText("0");
  await expect(northRow.locator("td").nth(2)).toHaveText("0");
  await expect(northRow.locator("td").nth(3)).toHaveText("—");
  await expect(northRow).not.toContainText("Risc operatiu");
  await page.locator("#s-score").click();
  await expect(page.locator(".tbl tbody tr").last()).toContainText("Nord");
  await page.locator("#s-score").click();
  await expect(page.locator(".tbl tbody tr").last()).toContainText("Nord");
  await page.locator("#s-churn").click();
  await expect(page.locator(".tbl tbody tr").last()).toContainText("Nord");
  await page.locator("#s-churn").click();
  await expect(page.locator(".tbl tbody tr").last()).toContainText("Nord");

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

test("map renders 17 non-focusable community paths with titles, aria-label, legend, and metric labels", async ({
  page,
}) => {
  await enterDemo(page, "regional");
  const svg = page.locator(".mapw svg.mp");
  await expect(svg).toHaveAttribute("role", "img");
  await expect(svg).toHaveAttribute("aria-label", "Mapa interactiu d’Espanya per zones comercials");

  const paths = svg.locator("g[data-c]");
  await expect(paths).toHaveCount(17);
  await expect(svg.locator('g[data-c="09"] title')).toHaveText("Catalunya");

  // Paths are not keyboard targets
  const focusables = await svg.evaluate((el) => el.querySelectorAll("[tabindex]").length);
  expect(focusables).toBe(0);

  await expect(page.locator("#leg")).toContainText("Menys de 55");
  await page.locator("#m-pend").click({ force: true });
  await expect(page.locator("#leg")).toContainText("Menys");
  await expect(svg.locator('text[data-r="south"] .rv')).toHaveText("46");
});

test("regional map loads with a single app script and no lazy map chunk", async ({ page }) => {
  const scripts: string[] = [];
  page.on("request", (req) => {
    if (req.resourceType() === "script" && req.url().endsWith(".js")) {
      scripts.push(new URL(req.url()).pathname);
    }
  });
  await enterDemo(page, "regional");
  await page.locator("#cam").waitFor();
  expect(scripts).toHaveLength(1);
});

test("no map label overlaps and no label falls below 10 px across the six sizes, four metrics, and three languages on country, Sud and Nord", async ({
  page,
}) => {
  const sizes = [
    [1440, 900],
    [1366, 650],
    [768, 1024],
    [390, 844],
    [360, 740],
    [844, 390],
  ] as const;

  await enterDemo(page, "regional");
  for (const lang of ["ca", "es", "en"] as const) {
    await page.evaluate((l) => {
      localStorage.setItem("app_lang", l);
    }, lang);
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      for (const url of ["/regional-dashboard", "/regional-dashboard?region=south", "/regional-dashboard?region=north"]) {
        await page.goto(url);
        await page.locator("#cam").waitFor();
        for (const radio of ["#m-score", "#m-pend", "#m-over", "#m-churn"] as const) {
          await page.locator(radio).click({ force: true });
          const check = await page.evaluate(() => {
            const visibleTexts = [...document.querySelectorAll<SVGTextElement>("#cam text:not(.no)")];
            const boxes = visibleTexts.map((el) => {
              const r = el.getBoundingClientRect();
              return { id: el.getAttribute("data-t") || el.getAttribute("data-r") || "", r };
            });
            for (let i = 0; i < boxes.length; i++) {
              for (let j = i + 1; j < boxes.length; j++) {
                const a = boxes[i].r;
                const b = boxes[j].r;
                if (a.width <= 0 || b.width <= 0) continue;
                if (a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top) {
                  return { overlap: `${boxes[i].id} overlaps ${boxes[j].id}`, minPx: 0 };
                }
              }
            }
            let minPx = Infinity;
            for (const el of visibleTexts) {
              const nodes = el.querySelectorAll("tspan");
              const targets: SVGGraphicsElement[] = nodes.length > 0 ? [...nodes] : [el];
              for (const node of targets) {
                const ctm = node.getScreenCTM();
                if (!ctm) continue;
                const scale = Math.hypot(ctm.a, ctm.b);
                const px = parseFloat(getComputedStyle(node).fontSize) * scale;
                if (px < minPx) minPx = px;
              }
            }
            return { overlap: null, minPx };
          });
          expect(check.overlap, `${lang} ${width}x${height} ${url} ${radio}`).toBeNull();
          expect(check.minPx, `${lang} ${width}x${height} ${url} ${radio} min font px`).toBeGreaterThanOrEqual(
            9.95,
          );
        }
      }
    }
  }
});

test("hover works with mouse only: Sud marks four communities, leaving clears them, and touch marks none", async ({
  page,
}) => {
  await enterDemo(page, "regional");
  const southBtn = page.locator(".rl button", { hasText: "Sud" });
  await southBtn.hover();
  await expect(page.locator("#cam g.hot")).toHaveCount(4);
  for (const code of ["01", "08", "11", "13"]) {
    await expect(page.locator(`#cam g[data-c="${code}"]`)).toHaveClass(/\bhot\b/);
  }
  await page.mouse.move(0, 0);
  await expect(page.locator("#cam g.hot")).toHaveCount(0);

  // Touch pointer events leave no community highlighted (React maps onPointerEnter to pointerover)
  await southBtn.dispatchEvent("pointerover", { bubbles: true, pointerType: "touch" });
  await expect(page.locator("#cam g.hot")).toHaveCount(0);
});

test("clicking outside the open region opens that region, and inside opens that community", async ({ page }) => {
  await enterDemo(page, "regional");
  await page.goto("/regional-dashboard?region=south");
  await page.locator("#cam").waitFor();

  // Click Catalunya (09, east) while south is open -> opens east
  await page.locator('#cam g[data-c="09"] path').click();
  await expect(page).toHaveURL(/\/regional-dashboard\?region=east$/);
  await expect(page.locator("#ph")).toHaveText("Regió Est");

  // Click Comunitat Valenciana (10, inside east) -> opens community 10 and picks it
  await page.locator('#cam g[data-c="10"] path').click();
  await expect(page).toHaveURL(/\/regional-dashboard\?region=east&community=10$/);
  await expect(page.locator('#cam g[data-c="10"]')).toHaveClass(/\bpick\b/);
});

test("camera and shading animate with motion on and jump immediately with reduced motion", async ({
  browser,
  baseURL,
}) => {
  // Motion allowed
  const ctxMotion = await browser.newContext({ baseURL, reducedMotion: "no-preference" });
  const pageMotion = await ctxMotion.newPage();
  await pageMotion.addInitScript(() => sessionStorage.setItem("keepinibsa.demo", "regional"));
  await pageMotion.goto("/regional-dashboard");
  await expect(pageMotion.locator("html")).toHaveClass(/\bmotion\b/);
  const camDuration = await pageMotion.locator("#cam").evaluate((el) => getComputedStyle(el).transitionDuration);
  const pathDuration = await pageMotion
    .locator('#cam g[data-c="01"] path')
    .evaluate((el) => getComputedStyle(el).transitionDuration);
  expect(camDuration).not.toBe("0s");
  expect(pathDuration).not.toBe("0s");
  await pageMotion.evaluate(() => {
    (window as unknown as { __camMoved: number }).__camMoved = 0;
    document.getElementById("cam")?.addEventListener("transitionstart", (event) => {
      if (event.propertyName === "transform") {
        (window as unknown as { __camMoved: number }).__camMoved += 1;
      }
    });
  });
  await pageMotion.locator(".rl button", { hasText: "Sud" }).click();
  await expect
    .poll(() => pageMotion.evaluate(() => (window as unknown as { __camMoved: number }).__camMoved))
    .toBeGreaterThan(0);
  await ctxMotion.close();

  // Reduced motion jumps directly
  const ctxReduced = await browser.newContext({ baseURL, reducedMotion: "reduce" });
  const pageReduced = await ctxReduced.newPage();
  await pageReduced.addInitScript(() => sessionStorage.setItem("keepinibsa.demo", "regional"));
  await pageReduced.goto("/regional-dashboard");
  await expect(pageReduced.locator("html")).not.toHaveClass(/\bmotion\b/);
  expect(await pageReduced.locator("#cam").evaluate((el) => getComputedStyle(el).transitionDuration)).toBe("0s");
  await ctxReduced.close();
});

test("signed-in map uses neutral land colour and — for empty or unknown-overdue communities, and empty manager keeps region camera", async ({
  page,
  baseURL,
}) => {
  await blockOutside(page, baseURL!);
  await mockApi(page, baseURL!);
  const custom = structuredClone(regionalResponse);
  custom.regions[0].managers[0].agents[0].clients[1].alerts[2].dueAt = null as unknown as string;
  custom.regions.push({
    id: 3,
    slug: "north",
    name: "Nord",
    kpis: custom.kpis,
    managers: [
      {
        id: 13,
        name: "Cap de zona Nord buit",
        email: "cap13@example.test",
        kpis: custom.kpis,
        agents: [],
      },
    ],
    ccaaKpis: [],
  });
  await page.route(
    (url) => url.pathname === "/api/regional-dashboard",
    async (route) => route.fulfill({ json: custom }),
  );

  // Empty community 10 inside east
  await openPreviewRegional(page, "?region=east");
  await page.locator("#cam").waitFor();
  await expect(page.locator('#cam text[data-t="10"]')).toHaveText("—");
  expect(
    await page.locator('#cam g[data-c="10"] path').evaluate((el) => getComputedStyle(el).fill),
  ).toBe("rgb(223, 235, 241)");

  // Unknown overdue inside south (community 08) under overdue metric
  await page.goto("/regional-dashboard?region=south");
  await page.locator("#cam").waitFor();
  await page.locator("#m-over").click({ force: true });
  await expect(page.locator('#cam text[data-t="08"]')).toHaveText("—");
  expect(
    await page.locator('#cam g[data-c="08"] path').evaluate((el) => getComputedStyle(el).fill),
  ).toBe("rgb(223, 235, 241)");

  // Empty manager 13 under north keeps north camera transform
  await page.goto("/regional-dashboard?region=north");
  await page.locator("#cam").waitFor();
  const northTransform = await page.locator("#cam").evaluate((el) => el.style.transform);
  await page.goto("/regional-dashboard?region=north&manager=13");
  await page.locator("#cam").waitFor();
  expect(await page.locator("#cam").evaluate((el) => el.style.transform)).toBe(northTransform);
});
