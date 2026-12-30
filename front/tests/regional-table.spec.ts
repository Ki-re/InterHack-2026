import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { mockApi, regionalResponse } from "./support/api";
import { seedSession } from "./support/flows";
import { enterDemo } from "./support/session";

const APPENDIX_B_REGIONS = [
  { name: "Sud", score: "60", delta: "igual", pend: "46", over: "18", churn: "50%" },
  { name: "Canàries", score: "54", delta: "↑ 7", pend: "8", over: "3", churn: "48%" },
  { name: "Est", score: "70", delta: "↑ 10", pend: "37", over: "14", churn: "50%" },
  { name: "Nord", score: "80", delta: "↑ 6", pend: "28", over: "5", churn: "49%" },
  { name: "Balears", score: "84", delta: "↑ 1", pend: "3", over: "0", churn: "50%" },
] as const;

// Appendix B delegate [name, scoreToday, prevScore, pend]
const APPENDIX_B_DELEGATES = [
  ["Delegat Catalunya 1", 44, 40, "10"],
  ["Delegat Catalunya 2", 81, 67, "6"],
  ["Delegat Aragó", 89, 77, "3"],
  ["Delegat Comunitat Valenciana", 62, 54, "13"],
  ["Delegat Múrcia", 67, 59, "5"],
  ["Delegat Galícia", 78, 71, "6"],
  ["Delegat Astúries", 89, 81, "2"],
  ["Delegat Cantàbria", 75, 75, "3"],
  ["Delegat Castella i Lleó", 64, 63, "10"],
  ["Delegat País Basc", 92, 81, "3"],
  ["Delegat Navarra", 89, 81, "2"],
  ["Delegat La Rioja", 83, 83, "2"],
  ["Delegat Andalusia", 46, 46, "22"],
  ["Delegat Extremadura", 37, 38, "8"],
  ["Delegat Madrid", 81, 73, "8"],
  ["Delegat Castella-La Manxa", 61, 63, "8"],
  ["Delegat Illes Balears", 84, 83, "3"],
  ["Delegat Canàries", 54, 47, "8"],
] as const;

function expectedDeltaText(now: number, prev: number) {
  const diff = now - prev;
  if (diff === 0) return "igual";
  return `${diff > 0 ? "↑" : ""} ${Math.abs(diff)}`.trim();
}

test("Appendix B last-week scores, total row, zero network, and screen-reader week change in ca, es, and en", async ({
  page,
}) => {
  const requests: string[] = [];
  page.on("request", (req) => {
    const url = req.url();
    if (!url.startsWith("http://127.0.0.1:4411") || url.includes("/api/")) {
      requests.push(`${req.method()} ${url}`);
    }
  });

  await enterDemo(page, "regional");
  await page.locator("#vw-table").click();
  await expect(page).toHaveURL(/\/regional-dashboard\/table$/);
  await expect(page.locator("#ph")).toHaveText("Totes les regions");
  await expect(page.locator("table.tbl")).toBeVisible();
  await expect(page.locator(".key7")).toHaveAttribute("aria-hidden", "true");

  // Country Total row (Appendix B All row)
  const footCells = page.locator(".tbl tfoot td");
  await expect(page.locator(".tbl tfoot th")).toHaveText("Total");
  await expect(footCells.nth(0)).toContainText("70");
  await expect(footCells.nth(0)).toContainText("↑ 5");
  await expect(footCells.nth(1)).toContainText("122");
  await expect(footCells.nth(2)).toContainText("40");
  await expect(footCells.nth(3)).toContainText("49%");

  // Regions with Appendix B scores and last-week deltas
  for (const row of APPENDIX_B_REGIONS) {
    const tr = page.locator(".tbl tbody tr", { hasText: row.name });
    await expect(tr.locator("td").nth(0)).toContainText(row.score);
    await expect(tr.locator("td").nth(0)).toContainText(row.delta);
    await expect(tr.locator("td").nth(1)).toContainText(row.pend);
    await expect(tr.locator("td").nth(2)).toContainText(row.over);
    await expect(tr.locator("td").nth(3)).toContainText(row.churn);
  }

  // Delegates comparison: all 18 hardcoded Appendix B scores & last-week changes
  await page.locator("#by-ag").click();
  await expect(page.locator(".tbl tbody tr")).toHaveCount(18);
  for (const [name, now, prev, pend] of APPENDIX_B_DELEGATES) {
    const tr = page.locator(".tbl tbody tr", { hasText: name });
    const scoreCell = tr.locator("td").nth(0);
    await expect(scoreCell).toContainText(String(now));
    if (now === prev) {
      await expect(scoreCell.locator(".dl")).toHaveText("igual");
    } else if (now < prev) {
      await expect(scoreCell.locator(".dl.bad svg.tri")).toBeVisible();
      await expect(scoreCell.locator(".dl.bad")).toContainText(String(prev - now));
      await expect(scoreCell.locator(".dl.bad .sr")).toHaveText(`empitjora, -${prev - now}`);
    } else {
      await expect(scoreCell.locator(".dl")).toContainText(expectedDeltaText(now, prev));
      await expect(scoreCell.locator(".dl .sr")).toHaveText(`millora, +${now - prev}`);
    }
    await expect(tr.locator("td").nth(1)).toContainText(pend);
  }

  // Screen-reader text across es and en
  await page.locator("#lang1").click();
  await expect(
    page.locator(".tbl tbody tr", { hasText: /Castilla-La Mancha/i }).locator("td").nth(0).locator(".dl.bad .sr"),
  ).toHaveText("empeora, -2");
  await expect(
    page.locator(".tbl tbody tr", { hasText: /Cataluña\s*1/i }).locator("td").nth(0).locator(".dl .sr"),
  ).toHaveText("mejora, +4");
  await expect(
    page.locator(".tbl tbody tr", { hasText: /Andalucía/i }).locator("td").nth(0).locator(".dl"),
  ).toHaveText("igual");

  await page.locator("#lang2").click();
  await expect(
    page.locator(".tbl tbody tr", { hasText: /Castil.*La Mancha/i }).locator("td").nth(0).locator(".dl.bad .sr"),
  ).toHaveText("worse, -2");
  await expect(
    page.locator(".tbl tbody tr", { hasText: /Catalonia\s*1/i }).locator("td").nth(0).locator(".dl .sr"),
  ).toHaveText("better, +4");
  await expect(
    page.locator(".tbl tbody tr", { hasText: /Andalusia/i }).locator("td").nth(0).locator(".dl"),
  ).toHaveText("same");

  expect(requests).toEqual([]);
});

test("sorts all columns both ways, keeps focus on pressed header, sets aria-sort uniquely, and syncs metric with map", async ({
  page,
}) => {
  await enterDemo(page, "regional");
  await page.locator("#vw-table").click();

  const headers = [
    { id: "#s-name", dir1: "ascending", text1: "Balears", dir2: "descending", text2: "Sud" },
    { id: "#s-score", dir1: "ascending", text1: "Canàries", dir2: "descending", text2: "Balears" },
    { id: "#s-pend", dir1: "descending", text1: "Sud", dir2: "ascending", text2: "Balears" },
    { id: "#s-over", dir1: "descending", text1: "Sud", dir2: "ascending", text2: "Balears" },
    { id: "#s-churn", dir1: "descending", text1: "50%", dir2: "ascending", text2: "Canàries" },
  ] as const;

  for (const h of headers) {
    const btn = page.locator(h.id);
    await btn.focus();
    await btn.press("Enter");
    await expect(btn).toBeFocused();
    await expect(btn.locator("xpath=ancestor::th[1]")).toHaveAttribute("aria-sort", h.dir1);
    expect(await page.locator(".tbl thead th[aria-sort]").count()).toBe(1);
    await expect(page.locator(".tbl tbody tr").first()).toContainText(h.text1);

    await btn.press("Space");
    await expect(btn).toBeFocused();
    await expect(btn.locator("xpath=ancestor::th[1]")).toHaveAttribute("aria-sort", h.dir2);
    expect(await page.locator(".tbl thead th[aria-sort]").count()).toBe(1);
    await expect(page.locator(".tbl tbody tr").first()).toContainText(h.text2);
  }

  // Metric selected via table header syncs with map view and keeps level
  await page.locator(".tbl tbody tr", { hasText: "Est" }).locator(".go").click();
  await expect(page).toHaveURL(/\/regional-dashboard\/table\?region=east$/);
  await page.locator("#s-over").click();
  await page.locator("#vw-map").click();
  await expect(page).toHaveURL(/\/regional-dashboard\?region=east$/);
  await expect(page.locator("#m-over")).toBeChecked();

  // Metric chosen on map syncs back to table sort
  await page.locator("#m-churn").click({ force: true });
  await page.locator("#vw-table").click();
  await expect(page).toHaveURL(/\/regional-dashboard\/table\?region=east$/);
  await expect(page.locator("#s-churn").locator("xpath=ancestor::th[1]")).toHaveAttribute(
    "aria-sort",
    "descending",
  );
});

test("drills compare-by levels, expands client pending alerts by keyboard/click, and respects delegateLevel", async ({
  page,
}) => {
  await enterDemo(page, "regional");
  await page.goto("/regional-dashboard/table?region=east");
  await expect(page.locator("#by-man")).toHaveCount(1);
  await expect(page.locator("#by-cc")).toHaveCount(1);
  await expect(page.locator("#by-ag")).toHaveCount(1);

  // Drill into community 09 then delegate 0 (keeps community in URL via delegateLevel)
  await page.locator("#by-cc").click();
  await page.locator(".tbl tbody tr", { hasText: "Catalunya" }).locator(".go").click();
  await expect(page).toHaveURL(/\/regional-dashboard\/table\?region=east&community=09$/);
  await page.locator(".tbl tbody tr", { hasText: "Catalunya\u00a01" }).locator(".go").click();
  await expect(page).toHaveURL(/\/regional-dashboard\/table\?region=east&community=09&delegate=0$/);

  // 8 visible initially + #allc button; only 1 row omits tfoot? No, 24 clients -> tfoot visible
  await expect(page.locator('.tbl tbody tr[data-act="cl"]')).toHaveCount(8);
  await expect(page.locator("#allc")).toHaveText("Veure els 24 clients");
  await expect(page.locator(".tbl tfoot")).toHaveCount(1);

  // Single-client delegate check (Balearic / delegate 16 has 7 clients < 11 -> no #allc)
  const firstClientBtn = page.locator('.tbl tbody tr[data-act="cl"] .go').first();
  const firstId = await firstClientBtn.getAttribute("id");
  await firstClientBtn.focus();
  await firstClientBtn.press("Enter");
  await expect(firstClientBtn).toHaveAttribute("aria-expanded", "true");
  await expect(firstClientBtn).toBeFocused();
  await expect(page.locator(".tbl tbody tr.op")).toHaveCount(1);
  await expect(page.locator(".tbl tbody tr.xt")).toHaveCount(1);
  await expect(page.locator(".tbl tbody tr.xt .mini")).toBeVisible();

  await firstClientBtn.press("Space");
  await expect(firstClientBtn).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator(".tbl tbody tr.xt")).toHaveCount(0);
  await expect(page.locator(`#${firstId}`)).toBeFocused();

  // See all 24 clients moves focus to 9th row
  await page.locator("#allc").click();
  await expect(page.locator('.tbl tbody tr[data-act="cl"]')).toHaveCount(24);
  await expect(page.locator("#allc")).toHaveCount(0);
  await expect(page.locator(".tbl .go").nth(8)).toBeFocused();

  // Collapsing a client row that moved beyond the first 8 via sorting keeps focus on a row button
  await page.goto("/regional-dashboard/table?region=east&community=09&delegate=0");
  await page.locator("#s-name").click();
  const topBtn = page.locator('.tbl tbody tr[data-act="cl"] .go').first();
  const topId = await topBtn.getAttribute("id");
  await topBtn.click();
  await expect(topBtn).toHaveAttribute("aria-expanded", "true");
  // Reverse name order so the open client moves past index 7 while visible
  await page.locator("#s-name").click();
  const movedBtn = page.locator(`#${topId}`);
  const movedIndex = await page.locator('.tbl tbody tr[data-act="cl"] .go').evaluateAll(
    (els, id) => els.findIndex((e) => e.id === id),
    topId,
  );
  expect(movedIndex).toBeGreaterThan(7);
  await movedBtn.focus();
  await movedBtn.press("Enter");
  const activeTag = await page.evaluate(() => document.activeElement?.tagName ?? "NONE");
  expect(activeTag).not.toBe("BODY");
  await expect(page.locator(".tbl .go:focus")).toHaveCount(1);
});

test("signed in: null weekAgo omits marks and igual, null overdue renders em-dash and sorts last, loading/error states work", async ({
  page,
  baseURL,
}) => {
  const api = await mockApi(page, baseURL!);
  await seedSession(page, "regional_manager");
  await page.addInitScript(() => {
    localStorage.setItem("app_lang", "ca");
  });

  // 1. Error then retry
  api.mode = "error";
  await page.goto("/regional-dashboard/table");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("No s’han pogut carregar les dades regionals.");
  await expect(page.locator(".state button")).toBeVisible();

  api.mode = "ok";
  const custom = structuredClone(regionalResponse);
  custom.regions[0].managers[0].agents[0].clients[1].alerts[2].dueAt = null as unknown as string;
  const yesterday = new Date(Date.now() - 86_400_000).toISOString();
  for (const m of custom.regions[1].managers) {
    for (const a of m.agents) {
      for (const c of a.clients) {
        for (const al of c.alerts) al.createdAt = yesterday;
      }
    }
  }
  const customHandler = async (route: import("@playwright/test").Route) => route.fulfill({ json: custom });
  await page.route("**/api/regional-dashboard", customHandler);
  await page.locator(".state button").click();
  await expect(page.locator("table.tbl")).toBeVisible();

  // Signed-in row where none of the alerts existed a week ago has null weekAgo (no invented delta)
  const eastRow = page.locator(".tbl tbody tr", { hasText: "Est" });
  await expect(eastRow.locator(".dl")).toHaveCount(0);
  await expect(eastRow).not.toContainText("igual");

  // Signed-in row where dueAt is null has unknown overdue -> "—" with NO week-change mark and NO "igual"
  const southRow = page.locator(".tbl tbody tr", { hasText: "Sud" });
  const overCell = southRow.locator("td").nth(2);
  await expect(overCell).toHaveText("—");
  await expect(overCell.locator(".dl")).toHaveCount(0);
  await expect(overCell).not.toContainText("igual");

  // Single-row region (east has 1 manager -> no tfoot)
  await page.goto("/regional-dashboard/table?region=east");
  await expect(page.locator(".tbl tbody tr")).toHaveCount(1);
  await expect(page.locator(".tbl tfoot")).toHaveCount(0);

  // Overdue unknown ("—") stays last in both ascending and descending sort
  await page.goto("/regional-dashboard/table?region=south");
  await page.locator("#by-ag").click();
  await page.locator("#s-over").click();
  await expect(page.locator(".tbl tbody tr").last().locator("td").nth(2)).toContainText("—");
  await page.locator("#s-over").click();
  await expect(page.locator(".tbl tbody tr").last().locator("td").nth(2)).toContainText("—");

  // Loading state (6 skeleton bars)
  await page.unroute("**/api/regional-dashboard", customHandler);
  api.mode = "hang";
  await page.goto("/regional-dashboard/table");
  await expect(page.locator("section.tv p[role='status']")).toBeVisible();
  await expect(page.locator("section.tv i.sk")).toHaveCount(6);
});

test("fits 360px without horizontal overflow, passes axe at 1366x650 and 390x844, and honors reduced motion", async ({
  page,
  browser,
  baseURL,
}) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await enterDemo(page, "regional");
  await page.goto("/regional-dashboard/table");
  await expect(page.locator("table.tbl")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await page.goto("/regional-dashboard/table?region=east&manager=east-a&delegate=0");
  await page.locator('.tbl tbody tr[data-act="cl"] .go').first().click();
  await expect(page.locator(".tbl tbody tr.xt")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const cellBoxes = await page
    .locator(".tbl tbody tr:first-child td .v")
    .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().right));
  for (const right of cellBoxes) expect(right).toBeLessThanOrEqual(360);

  // Axe at 390x844 and 1366x650
  await page.setViewportSize({ width: 390, height: 844 });
  expect((await new AxeBuilder({ page }).include("#main").analyze()).violations).toEqual([]);
  await page.setViewportSize({ width: 1366, height: 650 });
  await page.goto("/regional-dashboard/table");
  expect((await new AxeBuilder({ page }).include("#main").analyze()).violations).toEqual([]);

  // Reduced motion has 0s transitions
  const ctxReduced = await browser.newContext({ baseURL, reducedMotion: "reduce" });
  const rPage = await ctxReduced.newPage();
  await rPage.addInitScript(() => sessionStorage.setItem("keepinibsa.demo", "regional"));
  await rPage.goto("/regional-dashboard/table");
  await expect(rPage.locator("html")).not.toHaveClass(/\bmotion\b/);
  expect(
    await rPage
      .locator(".tbl tbody tr")
      .first()
      .evaluate((el) => getComputedStyle(el).transitionDuration),
  ).toBe("0s");
  await ctxReduced.close();
});

test("signed-in delegate lists clients with zero alerts as zeros or em-dash in panel and table", async ({
  page,
  baseURL,
}) => {
  await mockApi(page, baseURL!);
  const zeroKpis = {
    totalAlerts: 0,
    pendingAlerts: 0,
    attendedAlerts: 0,
    dismissedAlerts: 0,
    attendedRate: 0,
    dismissalRate: 0,
    highRiskBacklog: 0,
    overdueFollowups: 0,
    averageResponseHours: null,
    executionScore: 0,
    status: "good" as const,
  };
  await page.route("**/api/regional-dashboard", async (route) => {
    const withEmpty = structuredClone(regionalResponse);
    withEmpty.regions[0].managers[0].agents[0].clients.push({
      id: 106,
      name: "Clínica sense alertes 106",
      customerValue: "low",
      segment: "standard",
      codCcaa: "01",
      kpis: zeroKpis,
      alerts: [],
    });
    await route.fulfill({ json: withEmpty });
  });
  await seedSession(page, "regional_manager");
  await page.addInitScript(() => {
    localStorage.setItem("app_lang", "ca");
  });

  await page.goto("/regional-dashboard?region=south&manager=11&delegate=1");
  const panelItem = page.locator(".rl li", { hasText: "Clínica sense alertes 106" });
  await expect(panelItem).toBeVisible();
  await expect(panelItem.locator("summary .v")).toHaveText("—");
  await page.locator("label:has(#m-pend)").click();
  await expect(panelItem.locator("summary .v")).toHaveText("0");

  await page.locator("#vw-table").click();
  const row = page.locator('.tbl tbody tr[data-act="cl"]', { hasText: "Clínica sense alertes 106" });
  await expect(row).toBeVisible();
  await expect(row.locator("td .v")).toHaveText(["—", "0", "0", "—"]);
});

test("community filter hides other-community clients and shows zero-alert clients only in matching community", async ({
  page,
  baseURL,
}) => {
  await mockApi(page, baseURL!);
  const zeroKpis = {
    totalAlerts: 0,
    pendingAlerts: 0,
    attendedAlerts: 0,
    dismissedAlerts: 0,
    attendedRate: 0,
    dismissalRate: 0,
    highRiskBacklog: 0,
    overdueFollowups: 0,
    averageResponseHours: null,
    executionScore: 0,
    status: "good" as const,
  };
  await page.route("**/api/regional-dashboard", async (route) => {
    const withEmpty = structuredClone(regionalResponse);
    withEmpty.regions[0].managers[0].agents[0].clients.push(
      {
        id: 106,
        name: "Clínica sense alertes 106",
        customerValue: "low",
        segment: "standard",
        codCcaa: "01",
        kpis: zeroKpis,
        alerts: [],
      },
      {
        id: 107,
        name: "Clínica sense alertes 107",
        customerValue: "low",
        segment: "standard",
        codCcaa: "08",
        kpis: zeroKpis,
        alerts: [],
      },
    );
    await route.fulfill({ json: withEmpty });
  });
  await seedSession(page, "regional_manager");
  await page.addInitScript(() => {
    localStorage.setItem("app_lang", "ca");
  });

  // Under community=01 filter: 101 and zero-alert 106 appear; 102 (08), 103 (null), and zero-alert 107 (08) do not
  await page.goto("/regional-dashboard/table?region=south&community=01&delegate=1");
  await expect(page.locator('.tbl tbody tr[data-act="cl"]')).toHaveCount(2);
  await expect(page.locator('.tbl tbody tr[data-act="cl"]', { hasText: "101" })).toBeVisible();
  await expect(page.locator('.tbl tbody tr[data-act="cl"]', { hasText: "106" })).toBeVisible();
  await expect(page.locator('.tbl tbody tr[data-act="cl"]', { hasText: "102" })).toHaveCount(0);
  await expect(page.locator('.tbl tbody tr[data-act="cl"]', { hasText: "103" })).toHaveCount(0);
  await expect(page.locator('.tbl tbody tr[data-act="cl"]', { hasText: "107" })).toHaveCount(0);

  // Map panel enforces the exact same rule under community=01
  await page.goto("/regional-dashboard?region=south&community=01&delegate=1");
  await expect(page.locator(".rl li")).toHaveCount(2);
  await expect(page.locator(".rl li", { hasText: "101" })).toBeVisible();
  await expect(page.locator(".rl li", { hasText: "106" })).toBeVisible();
  await expect(page.locator(".rl li", { hasText: "102" })).toHaveCount(0);
  await expect(page.locator(".rl li", { hasText: "103" })).toHaveCount(0);
  await expect(page.locator(".rl li", { hasText: "107" })).toHaveCount(0);

  // Without community filter (manager=11): both 106 and 107 appear with zeros
  await page.goto("/regional-dashboard/table?region=south&manager=11&delegate=1");
  await expect(page.locator('.tbl tbody tr[data-act="cl"]', { hasText: "106" })).toBeVisible();
  await expect(page.locator('.tbl tbody tr[data-act="cl"]', { hasText: "107" })).toBeVisible();
});

test("regional and delegate overdue counts use response arrival time (dataUpdatedAt) rather than mount clock", async ({
  page,
  baseURL,
}) => {
  await mockApi(page, baseURL!);
  const dueSoon = new Date(Date.now() + 250).toISOString();
  await page.route("**/api/regional-dashboard", async (route) => {
    const delayed = structuredClone(regionalResponse);
    delayed.generatedAt = "";
    for (const r of delayed.regions) {
      for (const m of r.managers) {
        for (const a of m.agents) {
          for (const c of a.clients) {
            for (const al of c.alerts) {
              if (al.status === "pending") al.dueAt = dueSoon;
            }
          }
        }
      }
    }
    await new Promise((res) => setTimeout(res, 550));
    await route.fulfill({ json: delayed });
  });
  await seedSession(page, "regional_manager");
  await page.addInitScript(() => {
    localStorage.setItem("app_lang", "ca");
  });

  await page.goto("/regional-dashboard");
  await expect(page.locator('label:has(#m-over) b')).not.toHaveText("0");
});

test("regional overdue follows response.generatedAt when reconnect refetch is delivered after deadlines", async ({
  page,
  baseURL,
}) => {
  await mockApi(page, baseURL!);
  let calls = 0;
  await page.route("**/api/regional-dashboard", async (route) => {
    calls += 1;
    const snap = structuredClone(regionalResponse);
    const generated = new Date();
    snap.generatedAt = generated.toISOString();
    const dueSoon = new Date(generated.getTime() + 250).toISOString();
    const farFuture = new Date(generated.getTime() + 3_600_000).toISOString();
    let seenPending = 0;
    for (const r of snap.regions) {
      for (const m of r.managers) {
        for (const a of m.agents) {
          for (const c of a.clients) {
            for (const al of c.alerts) {
              if (al.status === "pending") {
                seenPending += 1;
                al.dueAt = calls >= 2 && seenPending <= 2 ? dueSoon : farFuture;
              }
            }
          }
        }
      }
    }
    if (calls >= 2) {
      await new Promise((res) => setTimeout(res, 950));
    }
    await route.fulfill({ json: snap });
  });
  await seedSession(page, "regional_manager");
  await page.addInitScript(() => {
    localStorage.setItem("app_lang", "ca");
  });

  await page.goto("/regional-dashboard");
  await expect(page.locator('label:has(#m-over) b')).toHaveText("0");
  await page.context().setOffline(true);
  await page.context().setOffline(false);
  await expect.poll(() => calls).toBe(2);
  await page.waitForTimeout(1050);
  await expect(page.locator('label:has(#m-over) b')).toHaveText("0");
});
