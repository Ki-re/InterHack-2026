// The delegate's list: tabs, order, the way to an alert and back, the metrics and the entrance.
import { expect, test, type Page } from "@playwright/test";

import { agentRows, alertRows, blockOutside, mockApi } from "./support/api";
import { seedSession, type Role } from "./support/flows";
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
  await expect(page.locator("#t-now")).toHaveAccessibleName(/^Prioritàries,? 4$/);
  await expect(page.locator("#t-rest")).toHaveAccessibleName(/^Altres pendents,? 6$/);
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
      await expect(page.locator(".who1 .nm")).toHaveText(clinic);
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
  await page.addInitScript(() => {
    const log = { rises: 0, mors: 0 };
    (window as unknown as { __listMotion: typeof log }).__listMotion = log;
    document.addEventListener("animationstart", (event) => {
      if (event.animationName === "rise") log.rises += 1;
    });
    const watchHtml = () => {
      new MutationObserver(() => {
        if (document.documentElement.classList.contains("mor")) log.mors += 1;
      }).observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    };
    if (document.documentElement) watchHtml();
    else document.addEventListener("DOMContentLoaded", watchHtml);
  });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await enterDemo(page, "delegate");
  const readLog = () =>
    page.evaluate(() => (window as unknown as { __listMotion: { rises: number; mors: number } }).__listMotion);
  const html = page.locator("html");

  await expect.poll(() => readLog().then((l) => l.rises)).toBe(4);
  await page.evaluate(() => {
    (window as unknown as { __listMotion: { rises: number; mors: number } }).__listMotion.rises = 0;
  });
  await page.locator("#t-rest").click();
  await expect(rows(page)).toHaveCount(6);
  expect((await readLog()).rises).toBe(0);
  await expect(html).not.toHaveClass(/\bmor\b/);

  await page.evaluate(() => {
    (window as unknown as { __listMotion: { rises: number; mors: number } }).__listMotion.mors = 0;
  });
  await rows(page).first().getByRole("link").click();
  await expect.poll(() => readLog().then((l) => l.mors)).toBeGreaterThan(0);
  await expect(html).toHaveClass(/\bmor\b/);
  await page.locator(".logo").click();
  await expect(rows(page).first()).toHaveClass(/\bcur\b/);
  await expect(html).toHaveClass(/\bmor\b/);
});

const popover = (page: Page) => page.locator("#pop");
/** Transitions of the popover that are running now. */
const moving = (page: Page) =>
  page.evaluate(() => document.querySelector("#pop")!.getAnimations().filter((a) => a.playState === "running").length);

test("the popover closes with Esc, an outside click and a second press on its button", async ({ page }) => {
  await enterDemo(page, "delegate");
  const button = page.locator("#flt");

  await button.click();
  await expect(popover(page)).toHaveClass(/\bopen\b/);
  await expect(button).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator("#q")).toBeFocused();
  await page.locator("#type").click();
  await popover(page).click({ position: { x: 5, y: 5 } });
  await expect(popover(page)).toHaveClass(/\bopen\b/);
  await page.keyboard.press("Escape");
  await expect(popover(page)).toBeHidden();
  await expect(button).toBeFocused();
  await expect(button).toHaveAttribute("aria-expanded", "false");

  await button.click();
  await title(page).click();
  await expect(popover(page)).toBeHidden();

  await button.click();
  await button.click();
  await expect(popover(page)).toBeHidden();
});

test("client and churn type narrow every tab, not the counts, and survive an alert", async ({ page }) => {
  await enterDemo(page, "delegate");
  await page.locator("#flt").click();
  await page.locator("#q").fill(" 007 ");
  await page.keyboard.press("Escape");
  await expect(popover(page)).toBeHidden();
  await expect(page.locator("#q")).toHaveValue(" 007 ");

  await expect(page.locator("#flt")).toHaveText("Filtres (1)");
  await expect(title(page)).toHaveText("4 alertes prioritàries");
  await expect(counts(page)).toHaveText(["4", "6", "13", "1"]);
  await expect(page.locator(".tag")).toHaveCount(0);
  let found = 0;
  let tabWith = "";
  for (const tab of ["now", "rest", "attended", "dismissed"]) {
    await page.locator(`#t-${tab}`).click();
    const here = await rows(page).count();
    found += here;
    if (here) tabWith = tab;
    else await expect(page.locator(".state h2")).toHaveText("Cap alerta coincideix amb “007”");
  }
  expect(found).toBe(1);

  await page.locator(`#t-${tabWith}`).click();
  await rows(page).getByRole("link").click();
  await page.locator(".logo").click();
  await expect(rows(page)).toHaveCount(1);
  await expect(page.locator("#q")).toHaveValue(" 007 ");
  await expect(popover(page)).toBeHidden();

  // a type that the one clinic found does not have leaves nothing
  await page.locator("#flt").click();
  for (const type of ["total", "product", "segment"]) {
    await page.locator("#type").selectOption(type);
    await expect(page.locator("#flt")).toHaveText("Filtres (2)");
    if ((await rows(page).count()) === 0) break;
  }
  await expect(rows(page)).toHaveCount(0);
  await expect(page.locator("#more")).toBeVisible();
  await page.locator("#q").fill("");
  await page.locator("#q").fill("zzz");
  await page.getByRole("button", { name: "Treure els filtres" }).click();
  await expect(page.locator("#flt")).toHaveText("Filtres");
  await expect(page.locator("#flt")).toBeFocused();
  await expect(page.locator("#type")).toHaveValue("all");
  await expect(popover(page)).toBeHidden();
  await expect(rows(page).first()).toBeVisible();
});

test("another delegate keeps the tab, and is kept on the way back from an alert", async ({ page }) => {
  await enterDemo(page, "delegate");
  await page.locator("#t-rest").click();
  await page.locator("#flt").click();
  await page.locator("#del").selectOption("2");
  await expect(popover(page)).toHaveClass(/\bopen\b/);
  await expect(page.locator("#t-rest")).toHaveAttribute("aria-selected", "true");
  const name = (await page.locator("#del option:checked").textContent())!;
  await expect(page.locator(".hd .role")).toHaveText(name);

  await page.keyboard.press("Escape");
  await rows(page).first().getByRole("link").click();
  await page.locator(".logo").click();
  await expect(page.locator(".hd .role")).toHaveText(name);
  await expect(page.locator("#del")).toHaveValue("2");
});

test("a new delegate has no portfolio: the empty state, and the way to the first delegate", async ({ page }) => {
  await enterDemo(page, "delegate");
  const first = (await page.locator(".hd .role").textContent())!;
  await page.locator("#t-rest").click();
  await page.locator("#flt").click();
  await expect(page.locator("#del option")).toHaveCount(19);
  await page.locator("#del").selectOption("new");

  await expect(popover(page)).toHaveClass(/\bopen\b/);
  await expect(page.locator("#del")).toBeFocused();
  await expect(page.locator(".hd .role")).toHaveText("Delegat nou, sense cartera");
  await expect(title(page)).toHaveText("Alertes comercials");
  await expect(page.locator("#ord, .tabs, #more, .row")).toHaveCount(0);
  await expect(page.locator("#tb")).not.toHaveAttribute("role");
  await expect(page.locator(".state h2")).toHaveText("Aquest delegat encara no té alertes");
  await expect(page.locator("#bell .dot")).toHaveCount(0);
  await expect(page.locator("#del option")).toHaveCount(19);

  for (const [code, heading, button] of [
    ["es", "Este delegado aún no tiene alertas", "Ver el"],
    ["en", "This delegate has no alerts yet", "See"],
    ["ca", "Aquest delegat encara no té alertes", "Veure el"],
  ]) {
    await page.locator(`.lang button[lang="${code}"]`).click();
    await expect(page.locator(".state h2")).toHaveText(heading);
    await expect(page.locator(".state .btn")).toHaveText(new RegExp(`^${button} `));
  }

  await page.locator("#flt").click();
  await page.locator(".state .btn").click();
  await expect(popover(page)).toBeHidden();
  await expect(page.locator("#main")).toBeFocused();
  await expect(page.locator(".hd .role")).toHaveText(first);
  await expect(counts(page)).toHaveText(["4", "6", "13", "1"]);
  await expect(page.locator("#t-rest")).toHaveAttribute("aria-selected", "true");

  await page.locator("#flt").click();
  await page.locator("#del").selectOption("new");
  await page.reload();
  await expect(page.locator("#del")).toHaveValue("0");
  await expect(counts(page)).toHaveText(["4", "6", "13", "1"]);
});

for (const [role, names] of [
  ["regional_manager", agentRows.map((agent) => agent.name)],
  ["sales_delegate", [agentRows[0].name]],
] as const) {
  test(`a signed-in ${role} chooses among the delegates the API gives`, async ({ page, baseURL }) => {
    await mockApi(page, baseURL!);
    await seedSession(page, role);
    await page.goto("/dashboard");
    await expect(page.locator("#del option")).toHaveText([...names]);
  });
}

test("with motion the popover moves both ways, and no row rises after a filter or a delegate", async ({ page }) => {
  await page.addInitScript(() => {
    const log = { rises: 0, popMoves: 0 };
    (window as unknown as { __popMotion: typeof log }).__popMotion = log;
    document.addEventListener("animationstart", (event) => {
      if (event.animationName === "rise") log.rises += 1;
    });
    document.addEventListener("transitionstart", (event) => {
      if ((event.target as HTMLElement)?.id === "pop") log.popMoves += 1;
    });
  });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await enterDemo(page, "delegate");
  const readLog = () =>
    page.evaluate(() => (window as unknown as { __popMotion: { rises: number; popMoves: number } }).__popMotion);
  const resetPop = () =>
    page.evaluate(() => {
      (window as unknown as { __popMotion: { rises: number; popMoves: number } }).__popMotion.popMoves = 0;
    });

  await resetPop();
  await page.locator("#flt").click();
  await expect.poll(() => readLog().then((l) => l.popMoves)).toBeGreaterThan(0);
  await expect.poll(() => moving(page)).toBe(0);
  await resetPop();
  await page.locator("#flt").click();
  await expect.poll(() => readLog().then((l) => l.popMoves)).toBeGreaterThan(0);

  // each control after a fresh entrance, and each mounts rows that were not there
  const changes = [
    async () => {
      await page.locator("#q").fill("zzz");
      await page.locator("#q").fill("");
    },
    async () => {
      await page.locator("#type").selectOption("total");
      await page.locator("#type").selectOption("all");
    },
    () => page.locator("#del").selectOption("1"),
  ];
  for (const change of changes) {
    await page.reload();
    await expect.poll(() => readLog().then((l) => l.rises)).toBe(4);
    await page.evaluate(() => {
      (window as unknown as { __popMotion: { rises: number; popMoves: number } }).__popMotion.rises = 0;
    });
    await page.locator("#flt").click();
    await change();
    await expect(rows(page).first()).toBeVisible();
    expect((await readLog()).rises).toBe(0);
  }
});

test("no first-row tag while a filter is on", async ({ page }) => {
  await enterDemo(page, "delegate");
  await expect(page.locator(".tag")).toHaveCount(1);
  await page.locator("#flt").click();
  await page.locator("#q").fill("001");
  await expect(rows(page)).toHaveCount(1);
  await expect(page.locator(".tag")).toHaveCount(0);
});

test("no row rises after the empty state's button", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await enterDemo(page, "delegate");
  await page.locator("#flt").click();
  await page.locator("#del").selectOption("new");
  await page.keyboard.press("Escape");
  await page.locator("#bell").click();
  await page.locator(".logo").click();
  await expect(page.locator("#app")).toHaveAttribute("data-enter", "");
  await page.evaluate(() => {
    (window as unknown as { __emptyRises: number }).__emptyRises = 0;
    document.addEventListener("animationstart", (event) => {
      if (event.animationName === "rise") {
        (window as unknown as { __emptyRises: number }).__emptyRises += 1;
      }
    });
  });
  await page.locator(".state .btn").click();
  await expect(rows(page).first()).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __emptyRises: number }).__emptyRises)).toBe(0);
});

async function openPreview(page: Page, role: Role = "sales_delegate") {
  await seedSession(page, role);
  await page.goto("/dashboard");
}

test("signed-in delegate sees the new list without the preview switch", async ({ page, baseURL }) => {
  await mockApi(page, baseURL!);
  await seedSession(page, "sales_delegate");
  await page.goto("/dashboard");
  await expect(rows(page).first()).toBeVisible();
});

test("signed-in values: 82 rows, reference date, 60-char name, null dates, 537 days at 360px, and Combined", async ({
  page,
  baseURL,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 360, height: 740 });
  await mockApi(page, baseURL!);
  await openPreview(page);

  await expect(counts(page)).toHaveText(["26", "54", "1", "1"]);
  await expect(page.locator("#ref")).toHaveText("Dades fins al 29 de desembre del 2025");
  await expect(rows(page).last().locator(".nm")).toHaveText("Clínica de prova 003");
  await expect(rows(page).last().locator(".ld")).toHaveText("");
  await expect(rows(page).last().locator("p")).toHaveText("No hi ha dates de comanda per a aquesta alerta.");

  await page.locator("#t-rest").click();
  await expect(rows(page).first().locator(".nm")).toHaveText("Clínica Dental $& Associats");
  await expect(rows(page).first().locator(".ld b")).toHaveText("537");
  const fits360 = await page.evaluate(() => {
    const first = document.querySelector(".row")!;
    const lead = first.querySelector(".ld")!.getBoundingClientRect();
    const num = first.querySelector(".ld b")!.getBoundingClientRect();
    const body = first.children[1].getBoundingClientRect();
    return {
      doc: document.documentElement.scrollWidth,
      main: document.querySelector("#main")!.scrollWidth,
      leadRight: Math.round(lead.right),
      numRight: Math.round(num.right),
      bodyLeft: Math.round(body.left),
    };
  });
  expect(fits360.doc).toBe(360);
  expect(fits360.main).toBe(360);
  expect(fits360.numRight).toBeLessThanOrEqual(fits360.leadRight + 1);
  expect(fits360.leadRight).toBeLessThan(fits360.bodyLeft);

  await expect(page.getByText("Clínica Dental de Prova amb un Nom Molt Llarg de la Plana 04")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);

  await page.locator("#flt").click();
  await expect(page.locator("#type option")).toHaveText(["Tots", "Total", "Producte", "Segment", "Combinat"]);
  await page.locator("#type").selectOption("combined");
  await expect(rows(page).first().locator(".nm")).toHaveText("Clínica de prova 002");
  expect(errors).toEqual([]);
});

test("in the demo there is no reference date line and no Combined filter", async ({ page }) => {
  await enterDemo(page, "delegate");
  await expect(page.locator("#ref")).toHaveCount(0);
  await page.locator("#flt").click();
  await expect(page.locator("#type option")).toHaveText(["Tots", "Total", "Producte", "Segment"]);
});

test("signed-in loading shows four skeleton rows without filters or tabs", async ({ page, baseURL }) => {
  const api = await mockApi(page, baseURL!);
  api.mode = "hang";
  await openPreview(page);

  await expect(title(page)).toHaveText("Carregant alertes…");
  await expect(page.locator(".row .sk")).toHaveCount(12);
  await expect(page.locator("#flt, [role='tab'], #ord, #ref")).toHaveCount(0);
});

test("signed-in first load fails, then retry loads the 82 rows", async ({ page, baseURL }) => {
  const api = await mockApi(page, baseURL!);
  api.mode = "error";
  await openPreview(page);

  await expect(title(page)).toHaveText("Alertes comercials");
  await expect(page.locator(".state h2")).toHaveText("No s’han pogut carregar les alertes");
  await expect(page.locator(".state p")).toContainText("Les gestions que ja has guardat no es perden.");
  await expect(page.locator("#flt, [role='tab'], #ord, #ref")).toHaveCount(0);

  api.mode = "ok";
  await page.locator(".state button").click();
  await expect(counts(page)).toHaveText(["26", "54", "1", "1"]);
  await expect(page.locator("#ref")).toBeVisible();
});

test("signed-in refresh that fails leaves all 82 rows on screen", async ({ page, baseURL }) => {
  const api = await mockApi(page, baseURL!);
  const path = "/alerts?agent_id=1";
  const asked = () => api.requests.filter((r) => r.path === path).length;
  const answered = () => page.waitForResponse((r) => r.url().endsWith(`/api${path}`));
  await page.clock.install();
  await openPreview(page);
  await expect(counts(page)).toHaveText(["26", "54", "1", "1"]);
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

  await expect(counts(page)).toHaveText(["26", "54", "1", "1"]);
  await expect(rows(page).first()).toBeVisible();
  await expect(page.locator(".state")).toHaveCount(0);
});

test("signed-in, a delegate without alerts shows empty state with no old rows and button to another delegate", async ({
  page,
  baseURL,
}) => {
  await mockApi(page, baseURL!);
  await openPreview(page, "regional_manager"); // only a manager has several delegates
  await expect(counts(page)).toHaveText(["26", "54", "1", "1"]);

  await page.locator("#flt").click();
  await page.locator("#del").selectOption("3");
  await expect(title(page)).toHaveText("Alertes comercials");
  await expect(rows(page)).toHaveCount(0);
  await expect(page.locator("[role='tab'], #ord, #ref")).toHaveCount(0);
  await expect(page.locator(".state h2")).toHaveText("Aquest delegat encara no té alertes");
  await expect(page.locator(".state .btn")).toHaveText("Veure el Delegat de prova 1");

  await page.locator(".state .btn").click();
  await expect(counts(page)).toHaveText(["26", "54", "1", "1"]);
  await expect(rows(page).first()).toBeVisible();
});

test("signed-in error on one delegate offers button to another delegate beside Retry and persists choice across reload", async ({
  page,
  baseURL,
}) => {
  await mockApi(page, baseURL!);
  await page.route(
    (url) => url.pathname === "/api/alerts" && url.searchParams.get("agent_id") === "2",
    (route) => route.fulfill({ status: 500, json: { detail: "fail" } }),
  );
  await openPreview(page, "regional_manager"); // only a manager has several delegates
  await expect(counts(page)).toHaveText(["26", "54", "1", "1"]);

  await page.locator("#flt").click();
  await page.locator("#del").selectOption("2");
  await expect(page.locator(".state h2")).toHaveText("No s’han pogut carregar les alertes");
  await expect(page.locator(".state button", { hasText: "Reintentar" })).toBeVisible();
  const seeOther = page.locator(".state button", { hasText: "Veure el Delegat de prova 1" });
  await expect(seeOther).toBeVisible();

  await page.reload();
  await expect(page.locator(".state button", { hasText: "Veure el Delegat de prova 1" })).toBeVisible();
  await seeOther.click();
  await expect(counts(page)).toHaveText(["26", "54", "1", "1"]);
  await page.reload();
  await expect(counts(page)).toHaveText(["26", "54", "1", "1"]);
});

test("focus moves cleanly when Filter select, row Recover, or Toast Undo unmounts, while keeping focus on cached delegate and avoiding inert #main behind open drawer", async ({
  page,
  baseURL,
}) => {
  await mockApi(page, baseURL!);
  let releaseAgent2!: () => void;
  const agent2Gate = new Promise<void>((resolve) => {
    releaseAgent2 = resolve;
  });
  await page.route(
    (url) => url.pathname === "/api/alerts" && url.searchParams.get("agent_id") === "2",
    async (route) => {
      await agent2Gate;
      await route.fallback();
    },
  );
  await openPreview(page, "regional_manager"); // only a manager has several delegates
  await expect(counts(page)).toHaveText(["26", "54", "1", "1"]);

  // Switching to an unloaded delegate unmounts Filters -> #main gets focus
  await page.locator("#flt").click();
  await page.locator("#del").selectOption("2");
  await expect(page.locator("#flt")).toHaveCount(0);
  await expect(page.locator("#main")).toBeFocused();

  releaseAgent2();
  await expect(counts(page)).toHaveText(["1", "0", "1", "0"]);

  // Switching to an already-loaded delegate keeps focus on #del
  await page.locator("#flt").click();
  await page.locator("#del").selectOption("1");
  await expect(counts(page)).toHaveText(["26", "54", "1", "1"]);
  await expect(page.locator("#del")).toBeFocused();
  await page.keyboard.press("Escape");

  // Recover row moves focus to #main, and Undo moves focus to #main
  await page.locator("#t-attended").click();
  await page.locator("#tb .row .btn").first().click();
  await expect(page.locator("#main")).toBeFocused();
  await expect(page.locator("#undo")).toBeVisible();
  await page.locator("#undo").click();
  await expect(page.locator("#main")).toBeFocused();

  // When an open drawer makes #main inert, Undo must not move focus behind the drawer onto #main
  await page.locator("#tb .row .btn").first().click();
  await page.evaluate(() => {
    document.getElementById("dr")?.classList.add("open");
    document.getElementById("main")?.setAttribute("inert", "");
  });
  await page.locator("#undo").click();
  expect(
    await page.evaluate(() => document.getElementById("main")?.contains(document.activeElement) ?? false),
  ).toBe(false);
});
