// The delegate's list: tabs, order, the way to an alert and back, the metrics and the entrance.
import { expect, test, type Page } from "@playwright/test";

import { alertRows, blockOutside, mockApi } from "./support/api";
import { seedSession } from "./support/flows";
import { enterDemo } from "./support/session";

const rows = (page: Page) => page.locator(".row");
const counts = (page: Page) => page.getByRole("tab").locator(".n");
const title = (page: Page) => page.getByRole("heading", { level: 1 });

test.beforeEach(async ({ page, baseURL }) => {
  await blockOutside(page, baseURL!);
});

test("four tabs with their counts, the most late first, and arrows, Home and End", async ({ page }) => {
  await enterDemo(page, "delegate");

  await expect(page.getByRole("tablist", { name: "Alertes per estat" })).toBeVisible();
  await expect(counts(page)).toHaveText(["4", "6", "13", "1"]);
  await expect(title(page)).toHaveText("4 alertes prioritàries");
  await expect(rows(page).locator(".ld b")).toHaveText(["37", "36", "34", "31"]);
  await expect(rows(page).first()).toContainText("Contacta-hi primer");
  await expect(page.locator(".tag")).toHaveCount(1);
  await expect(page.locator("#flt")).toHaveAttribute("aria-expanded", "false");

  await page.locator("#t-now").focus();
  for (const [key, tab] of [
    ["ArrowRight", "rest"],
    ["End", "dismissed"],
    ["ArrowRight", "now"],
    ["ArrowLeft", "dismissed"],
    ["Home", "now"],
  ]) {
    await page.keyboard.press(key);
    await expect(page.locator(`#t-${tab}`)).toBeFocused();
    await expect(page.locator(`#t-${tab}`)).toHaveAttribute("aria-selected", "true");
    await expect(page.locator("#tb")).toHaveAttribute("aria-labelledby", `t-${tab}`);
  }

  await page.locator("#t-dismissed").click();
  await expect(title(page)).toHaveText("1 alerta descartada");
  await page.locator(".row .btn").click();
  await expect(title(page)).toHaveText("Cap alerta descartada");
  await expect(page.locator(".state h2")).toHaveText("Aquí no hi ha cap alerta");
  await expect(counts(page)).toHaveText(["4", /\d/, /\d/, "0"]);
});

test("more metrics has the delegate's figures and stays open", async ({ page }) => {
  await enterDemo(page, "delegate");
  await page.locator("#more summary").click();
  await expect(page.locator("#more dt")).toHaveCount(6);
  await expect(page.locator("#more dd").nth(3)).toHaveText("26 h");

  await rows(page).first().getByRole("link").click();
  await page.locator(".logo").click();
  await expect(page.locator("#more")).toHaveAttribute("open");
});

test("a signed-in delegate has no response time, and a handled row without a date goes last", async ({ page, baseURL }) => {
  await mockApi(page, baseURL!);
  const dated = alertRows[1].find((row) => row.status === "attended")!;
  const undated = { ...dated, id: "900", clientName: "Clínica de prova 900", interactions: [], events: [] };
  const rest = { dismissReason: null, dismissedAt: null };
  await page.route("**/api/alerts?*", (route) => route.fulfill({ json: [undated, dated].map((row) => ({ ...rest, ...row })) }));
  await seedSession(page, "sales_delegate");
  await page.addInitScript(() => sessionStorage.setItem("keepinibsa.preview", "1"));
  await page.goto("/dashboard");
  await page.locator("#t-attended").click();

  await expect(rows(page).locator(".nm")).toHaveText([dated.clientName, undated.clientName]);
  await expect(rows(page).last().locator(".ld")).toHaveText("Atesa");
  await expect(page.locator("#more dt")).toHaveCount(5);
  await expect(page.locator("#more")).not.toContainText(" h");
});

for (const width of [390, 360]) {
  test(`nothing sticks out of a ${width} px screen`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await enterDemo(page, "delegate");
    for (const tab of ["now", "rest", "attended", "dismissed"]) {
      await page.locator(`#t-${tab}`).click();
      expect(
        await page.evaluate(() => [document.documentElement, document.querySelector("#main")!].map((e) => e.scrollWidth)),
      ).toEqual([width, width]);
    }
  });
}

// 390x844 and 844x390 scroll `#main` or the window, the larger sizes the list itself
for (const [width, height] of [[390, 844], [1440, 900], [1366, 650], [844, 390]]) {
  test(`an alert opens at its top and the list comes back to its place at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await enterDemo(page, "delegate");
    await page.locator("#t-attended").click();
    const link = rows(page).nth(10).getByRole("link");
    /** Window, `#main` and the list, after the next frame has been drawn. */
    const places = () =>
      page.evaluate(
        () =>
          new Promise<number[]>((done) =>
            requestAnimationFrame(() =>
              requestAnimationFrame(() =>
                done([
                  window.scrollY,
                  document.querySelector("#main")!.scrollTop,
                  document.querySelector("#tb")?.scrollTop ?? 0,
                ]),
              ),
            ),
          ),
      );

    for (const back of ["browser", "logo"]) {
      await link.scrollIntoViewIfNeeded();
      const before = await places();
      expect(Math.max(...before)).toBeGreaterThan(0);
      const clinic = (await link.textContent())!;
      await link.click();
      await expect(title(page)).toHaveText(clinic);
      expect((await places()).slice(0, 2)).toEqual([0, 0]);

      if (back === "browser") await page.goBack();
      else await page.locator(".logo").click();
      await expect(page.locator("#t-attended")).toHaveAttribute("aria-selected", "true");
      await expect(link).toBeFocused();
      await expect(rows(page).nth(10)).toHaveClass(/\bcur\b/);
      expect(await places()).toEqual(before);
    }

    // Forward and Back again: the place is the one the list was left at
    await page.evaluate(() => {
      window.scrollTo(0, 0);
      document.querySelector("#main")!.scrollTop = 0;
      document.querySelector("#tb")!.scrollTop = 0;
    });
    const left = await places();
    await page.goBack();
    await expect(page.locator("#tb")).toHaveCount(0);
    await page.goForward();
    await expect(page.locator("#tb")).toBeVisible();
    expect(await places()).toEqual(left);
  });
}

test("after a shared link to an alert the list opens at its top", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await enterDemo(page, "delegate");
  await page.goto("/dashboard/alerts/1");
  await page.addStyleTag({ content: '#main::after{content:"";display:block;height:3000px}' });
  await page.evaluate(() => document.querySelector("#main")!.scrollTo(0, 300));
  await page.locator(".logo").click();
  await expect(page.locator("#c1")).toBeFocused();
  expect(await page.evaluate(() => [window.scrollY, document.querySelector("#main")!.scrollTop])).toEqual([0, 0]);
});

test("with motion the numbers rise on entry only, and the number is shared with the alert", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await enterDemo(page, "delegate");
  const rising = () =>
    page.evaluate(() => document.getAnimations().filter((a) => (a as CSSAnimation).animationName === "rise").length);
  const html = page.locator("html");

  await expect.poll(rising).toBe(4);
  await page.locator("#t-rest").click();
  await expect(rows(page)).toHaveCount(6);
  expect(await rising()).toBe(0);
  await expect(html).not.toHaveClass(/\bmor\b/);

  await rows(page).first().getByRole("link").click();
  await expect(html).toHaveClass(/\bmor\b/);
  await page.locator(".logo").click();
  await expect(rows(page).first()).toHaveClass(/\bcur\b/);
  await expect(html).toHaveClass(/\bmor\b/);
});
