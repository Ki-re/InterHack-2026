import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { mockApi, regionalResponse } from "./support/api";
import { seedSession } from "./support/flows";
import { enterDemo } from "./support/session";

test("49 clinics at risk in demo, region counts sum to 49, deep empty state, see-all focuses 9th row, and zero network", async ({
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
  await page.locator("#vw-clinics").click();
  await expect(page).toHaveURL(/\/regional-dashboard\/clinics$/);
  await expect(page.locator("#ph")).toHaveText("49 clíniques en risc");
  await expect(page.locator(".ord")).toHaveText("Prioritat alta i més de 10 dies de retard");
  await expect(page.locator(".tbl.rk tbody tr")).toHaveCount(8);
  await expect(page.locator(".rk .all")).toHaveText("Veure les 49 clíniques");

  // Sum of the 5 regions matches country count (49) and filter press keeps focus on button
  let regionSum = 0;
  for (const zone of ["south", "canary", "east", "north", "balearic"] as const) {
    const btn = page.locator(`#z-${zone}`);
    await btn.click();
    await expect(btn).toBeFocused();
    await expect(btn).toHaveAttribute("aria-pressed", "true");
    const count = parseInt((await page.locator("#ph").textContent()) ?? "0", 10);
    expect(count).toBeGreaterThan(0);
    regionSum += count;
  }
  expect(regionSum).toBe(49);

  await page.locator("#z-").click();
  await expect(page.locator("#ph")).toHaveText("49 clíniques en risc");

  // "See all 49 clinics" expands list and moves focus to 9th row
  await page.locator(".rk .all").click();
  await expect(page.locator(".tbl.rk tbody tr")).toHaveCount(49);
  await expect(page.locator(".rk .all")).toHaveCount(0);
  await expect(page.locator(".rk .go").nth(8)).toBeFocused();

  // Deep level with zero risky clinics (Aragon delegate 2) shows breadcrumb & empty state, no region pills
  await page.goto("/regional-dashboard/table?region=east&manager=east-a&delegate=2");
  await page.locator("#vw-clinics").click();
  await expect(page).toHaveURL(/\/regional-dashboard\/clinics\?region=east&manager=east-a&delegate=2$/);
  await expect(page.locator("#ph")).toHaveText("0 clíniques en risc");
  await expect(page.locator(".cr")).toBeVisible();
  await expect(page.locator(".lt")).toHaveCount(0);
  await expect(page.locator("#lst .state h2")).toContainText("Cap clínica en risc aquí");

  expect(requests).toEqual([]);
});

test("sorts by all 4 columns in both directions and keeps focus on pressed header", async ({ page }) => {
  await enterDemo(page, "regional");
  await page.goto("/regional-dashboard/clinics");

  const columns = [
    { id: "#s-late", dir1: "ascending", dir2: "descending" },
    { id: "#s-cli", dir1: "ascending", dir2: "descending" },
    { id: "#s-del", dir1: "ascending", dir2: "descending" },
    { id: "#s-chu", dir1: "descending", dir2: "ascending" },
  ] as const;

  for (const col of columns) {
    const btn = page.locator(col.id);
    await btn.focus();
    await btn.press("Enter");
    await expect(btn).toBeFocused();
    await expect(btn.locator("xpath=ancestor::th[1]")).toHaveAttribute("aria-sort", col.dir1);
    expect(await page.locator(".tbl.rk thead th[aria-sort]").count()).toBe(1);
    const first1 = await page.locator(".tbl.rk tbody tr").first().innerText();

    await btn.press("Space");
    await expect(btn).toBeFocused();
    await expect(btn.locator("xpath=ancestor::th[1]")).toHaveAttribute("aria-sort", col.dir2);
    expect(await page.locator(".tbl.rk thead th[aria-sort]").count()).toBe(1);
    const first2 = await page.locator(".tbl.rk tbody tr").first().innerText();
    expect(first2).not.toBe(first1);
  }
});

test("community 08 has 3 clinics, row opens delegate 15 table under manager with client expanded and focused, and Back / vw-clinics restore level, sort, and row focus", async ({
  page,
}) => {
  await enterDemo(page, "regional");
  await page.goto("/regional-dashboard/clinics?region=south&community=08");
  await expect(page.locator("#ph")).toHaveText("3 clíniques en risc");
  await expect(page.locator(".tbl.rk tbody tr")).toHaveCount(3);
  await expect(page.locator(".lt")).toHaveCount(0);
  await expect(page.locator(".cr")).toBeVisible();

  // Sort by clinic descending before drilling in
  await page.locator("#s-cli").click();
  await page.locator("#s-cli").click();
  await expect(page.locator("#s-cli").locator("xpath=ancestor::th[1]")).toHaveAttribute(
    "aria-sort",
    "descending",
  );

  const firstBtn = page.locator(".tbl.rk tbody tr .go").first();
  const rowId = await firstBtn.getAttribute("id");
  const clinicName = await firstBtn.locator("b").first().innerText();
  await firstBtn.click();

  // Opens delegate 15 under south-b manager (never delegateLevel's community), client expanded and focused
  await expect(page).toHaveURL(/\/regional-dashboard\/table\?region=south&manager=south-b&delegate=15$/);
  const expandedRow = page.locator(".tbl tbody tr.op");
  await expect(expandedRow).toHaveCount(1);
  await expect(expandedRow).toContainText(clinicName);
  await expect(expandedRow.locator(".go")).toBeFocused();
  await expect(page.locator(".tbl tbody tr.xt")).toHaveCount(1);

  // Return via browser Back restores community 08, sort order, and focus on clicked row button
  await page.goBack();
  await expect(page).toHaveURL(/\/regional-dashboard\/clinics\?region=south&community=08$/);
  await expect(page.locator("#s-cli").locator("xpath=ancestor::th[1]")).toHaveAttribute(
    "aria-sort",
    "descending",
  );
  await expect(page.locator(`#${rowId}`)).toBeFocused();

  // Also works when returning via #vw-clinics view switch
  await page.locator(`#${rowId}`).click();
  await expect(page).toHaveURL(/\/regional-dashboard\/table\?region=south&manager=south-b&delegate=15$/);
  await page.locator("#vw-clinics").click();
  await expect(page).toHaveURL(/\/regional-dashboard\/clinics\?region=south&community=08$/);
  await expect(page.locator("#s-cli").locator("xpath=ancestor::th[1]")).toHaveAttribute(
    "aria-sort",
    "descending",
  );
  await expect(page.locator(`#${rowId}`)).toBeFocused();
});

test("signed-in response missing T05 dates shows error state not empty list, retry recovers, and 600-alert payload renders cleanly", async ({
  page,
  baseURL,
}) => {
  await mockApi(page, baseURL!);
  await seedSession(page, "regional_manager");
  await page.addInitScript(() => {
    sessionStorage.setItem("keepinibsa.preview", "1");
    localStorage.setItem("app_lang", "ca");
  });

  // 1. Old backend response without T05 dates -> error state, NOT "Cap clínica en risc aquí"
  const noDates = structuredClone(regionalResponse);
  for (const reg of noDates.regions) {
    for (const mgr of reg.managers) {
      for (const ag of mgr.agents) {
        for (const cl of ag.clients) {
          for (const al of cl.alerts) {
            delete (al as Record<string, unknown>).lastOrderDate;
            delete (al as Record<string, unknown>).predictedNextPurchase;
          }
        }
      }
    }
  }
  let serveOld = true;
  await page.route("**/api/regional-dashboard", async (route) => {
    if (serveOld) return route.fulfill({ json: noDates });
    // 2. Build 600-alert payload (~580 high & >10d late across 200 clinics)
    const big = structuredClone(regionalResponse);
    const baseClient = big.regions[0].managers[0].agents[0].clients[0];
    const templateAlert = baseClient.alerts[0];
    const clients = [];
    for (let i = 0; i < 200; i++) {
      clients.push({
        ...baseClient,
        id: 1000 + i,
        name: `Clínica Volum ${String(i + 1).padStart(3, "0")}`,
        customerValue: "high" as const,
        codCcaa: "01",
        alerts: [0, 1, 2].map((j) => {
          const idx = i * 3 + j;
          return {
            ...templateAlert,
            id: 5000 + idx,
            status: "pending" as const,
            riskLevel: idx < 580 ? ("high" as const) : ("low" as const),
            churnProbability: 60 + (idx % 35),
            lastOrderDate: "2025-10-17",
            predictedNextPurchase: "2025-12-01",
            dueAt: "2025-12-20T12:00:00Z",
          };
        }),
      });
    }
    big.regions[0].managers[0].agents[0].clients = clients;
    return route.fulfill({ json: big });
  });

  await page.goto("/regional-dashboard/clinics");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "No s’han pogut carregar les dades regionals.",
  );
  await expect(page.locator("#lst")).toHaveCount(0);
  await expect(page.locator("body")).not.toContainText("Cap clínica en risc aquí");

  serveOld = false;
  const t0 = Date.now();
  await page.locator(".state button").click();
  await expect(page.locator("#ph")).toHaveText("195 clíniques en risc");
  const renderMs = Date.now() - t0;
  console.log(`600-alert clinics render ms: ${renderMs}`);
  expect(renderMs).toBeLessThan(10_000);
  await page.locator("#s-cli").click();
  await expect(page.locator("#s-cli").locator("xpath=ancestor::th[1]")).toHaveAttribute(
    "aria-sort",
    "ascending",
  );
});

test("fits 360px without horizontal overflow, passes axe at 1366x650 and 390x844, and honors reduced motion", async ({
  page,
  browser,
  baseURL,
}) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await enterDemo(page, "regional");
  await page.goto("/regional-dashboard/clinics");
  await expect(page.locator(".tbl.rk")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );

  await page.setViewportSize({ width: 390, height: 844 });
  expect((await new AxeBuilder({ page }).include("#main").analyze()).violations).toEqual([]);
  await page.setViewportSize({ width: 1366, height: 650 });
  expect((await new AxeBuilder({ page }).include("#main").analyze()).violations).toEqual([]);

  const ctxReduced = await browser.newContext({ baseURL, reducedMotion: "reduce" });
  const rPage = await ctxReduced.newPage();
  await rPage.addInitScript(() => sessionStorage.setItem("keepinibsa.demo", "regional"));
  await rPage.goto("/regional-dashboard/clinics");
  await expect(rPage.locator("html")).not.toHaveClass(/\bmotion\b/);
  expect(
    await rPage
      .locator(".tbl.rk tbody tr")
      .first()
      .evaluate((el) => getComputedStyle(el).transitionDuration),
  ).toBe("0s");
  await ctxReduced.close();
});
