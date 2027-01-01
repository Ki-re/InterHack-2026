// Alert detail and delay line: demo, signed-in values (0, 12, 167, 537, null), missing id,
// label overlap at 360 px, axe, and motion/direction hooks.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { alertRows, blockOutside, mockApi } from "./support/api";
import { seedSession } from "./support/flows";
import { enterDemo } from "./support/session";

const title = (page: Page) => page.getByRole("heading", { level: 1 });

async function openPreview(page: Page, path: string, lang = "ca") {
  await seedSession(page, "sales_delegate");
  await page.addInitScript((l) => {
    localStorage.setItem("app_lang", l);
  }, lang);
  await page.goto(path);
}

test.beforeEach(async ({ page, baseURL }) => {
  await blockOutside(page, baseURL!);
});

test("demo alert 1 reads 37 days late, has the delay line, enabled drawer buttons, and passes axe", async ({
  page,
}) => {
  await enterDemo(page, "delegate");
  await page.locator("#c1").click();

  await expect(page).toHaveURL(/\/dashboard\/alerts\/1$/);
  await expect(page.locator(".who1 .nm")).toHaveText("Clínica Demo 001 - Est");
  await expect(page.locator(".who1 .pr.p-high")).toHaveText("Prioritat alta");
  await expect(page.locator(".who1 .muted")).toHaveText("potencial de fuga del 91%, valor de client alt");
  await expect(title(page)).toHaveText("37 dies de retard");
  await expect(page.locator(".big.on b")).toHaveText("37");
  await expect(page.locator(".say")).toHaveText("Compra anestèsia cada 45 dies. Fa 82 dies que no en compra.");
  await expect(page.locator(".do h2")).toHaveText("Contacta-hi avui");
  await expect(page.locator(".do .note")).toContainText("resposta de mostra");
  await expect(page.locator("#b-act")).toBeEnabled();
  await expect(page.locator("#b-ai")).toBeEnabled();
  await expect(page.locator("#b-data")).toBeEnabled();

  const line = page.locator(".det .ln");
  await expect(line).toHaveAttribute("role", "img");
  await expect(line).toHaveAttribute("aria-label", /37 dies de retard/);
  expect(await line.getAttribute("aria-label")).not.toContain("..");
  await expect(page.locator(".past")).toHaveText(
    "Fins ara, entre una comanda i la següent passaven de 43 a 47 dies (últimes 6 comandes).",
  );

  const axe = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(axe.violations).toEqual([]);
});

test("demo due, attended and dismissed alerts show their facts and last action", async ({ page }) => {
  await enterDemo(page, "delegate");

  // alert 5: 4 days to go
  await page.locator("#t-rest").click();
  await page.locator("#c5").click();
  await expect(title(page)).toHaveText("Falten 4 dies");
  await expect(page.locator(".do h2")).toHaveText("Què pots fer");
  await expect(page.locator(".ln")).toHaveCount(0);
  await expect(page.locator(".fct dt")).toHaveText(["Última comanda", "Ritme habitual", "Comanda esperada"]);

  // alert 20: attended
  await page.locator(".det .back").click();
  await page.locator("#t-attended").click();
  await page.locator("#c20").click();
  await expect(title(page)).toContainText(/^Atesa,/);
  await expect(page.locator(".do h2")).toHaveText("Última gestió");
  await expect(page.locator(".do p")).toContainText("Trucada.");
  await expect(page.getByRole("button", { name: "Recuperar alerta" })).toBeEnabled();

  // alert 40: dismissed
  await page.locator(".det .back").click();
  await page.locator("#t-dismissed").click();
  await page.locator("#c40").click();
  await expect(title(page)).toContainText(/^Descartada,/);
  await expect(page.locator(".do p")).toContainText("Alerta descartada.");
});

test("signed-in alert detail handles 0, 12, 167, 537 days and null dates without range sentence", async ({
  page,
  baseURL,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await mockApi(page, baseURL!);

  // 167 days late (id 1)
  await openPreview(page, "/dashboard/alerts/1");
  await expect(title(page)).toHaveText("167 dies de retard");
  await expect(page.locator(".ln .sg").first().locator(".u")).toHaveText("Previsió del model");
  await expect(page.locator(".do h2")).toHaveText("Contacta-hi avui");
  await expect(page.locator(".do p").first()).toHaveText(
    "Pregunta si encara tenen estoc i si han canviat de proveïdor. Registra la resposta a la gestió.",
  );
  await expect(page.locator(".past")).toHaveCount(0);

  // 12 days late (id 2)
  await page.goto("/dashboard/alerts/2");
  await expect(title(page)).toHaveText("12 dies de retard");
  await expect(page.locator(".ln")).toHaveClass(/\btight\b/);
  await expect(page.locator(".ln .sg").first().locator(".u")).toHaveText("Previsió del model");

  // 537 days late (id 5)
  await page.goto("/dashboard/alerts/5");
  await expect(title(page)).toHaveText("537 dies de retard");
  await expect(page.locator(".ln")).toHaveClass(/\broom\b/);
  await expect(page.locator(".ln .sg").first().locator(".u")).toHaveText("Previsió del model");
  await expect(page.locator(".past")).toHaveCount(0);

  // 0 days late (id 4)
  await page.goto("/dashboard/alerts/4");
  await expect(title(page)).toHaveText("Falten 0 dies");
  await expect(page.locator(".do h2")).toHaveText("Què pots fer");
  await expect(page.locator(".do p").first()).toHaveText(
    "Proposa preparar la pròxima comanda i confirma si volen mantenir la mateixa quantitat.",
  );
  await expect(page.locator(".ln")).toHaveCount(0);
  await expect(page.locator(".fct dt")).toHaveText(["Última comanda", "Comanda esperada"]);

  // null dates (id 3)
  await page.goto("/dashboard/alerts/3");
  await expect(title(page)).toHaveText("Pendent");
  await expect(page.locator(".say")).toHaveText("No hi ha dates de comanda per a aquesta alerta.");
  await expect(page.locator(".ln, .fct")).toHaveCount(0);

  // handled alert with no history dates (does not throw)
  const dated = alertRows[1].find((row) => row.status === "attended")!;
  const undated = { ...dated, id: "900", interactions: [], events: [] };
  await page.route("**/api/alerts?*", (route) =>
    route.fulfill({ json: [{ ...undated, dismissReason: null, dismissedAt: null }] }),
  );
  await page.goto("/dashboard/alerts/900");
  await expect(title(page)).toHaveText("Atesa");
  await expect(page.locator(".do p")).toHaveText("Sense historial de gestions.");

  expect(errors).toEqual([]);
});

for (const lang of ["ca", "es", "en"] as const) {
  for (const id of ["1", "5"]) {
    test(`no delay-line label overlaps at 360 px for signed-in alert ${id} (${lang})`, async ({
      page,
      baseURL,
    }) => {
      await page.setViewportSize({ width: 360, height: 740 });
      await mockApi(page, baseURL!);
      await openPreview(page, `/dashboard/alerts/${id}`, lang);
      await expect(page.locator(".det .ln")).toBeVisible();

      const layout = await page.evaluate(() => {
        // Measure visible text nodes so `display: block` line boxes do not mask actual glyph bounds.
        const box = (sel: string) => {
          const el = document.querySelector(sel)!;
          const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
          const rects: DOMRect[] = [];
          let node: Node | null;
          while ((node = walker.nextNode())) {
            if (!node.textContent?.trim()) continue;
            if (getComputedStyle(node.parentElement!).display === "none") continue;
            const range = document.createRange();
            range.selectNodeContents(node);
            rects.push(range.getBoundingClientRect());
          }
          return {
            left: Math.min(...rects.map((r) => r.left)),
            right: Math.max(...rects.map((r) => r.right)),
            top: Math.min(...rects.map((r) => r.top)),
            bottom: Math.max(...rects.map((r) => r.bottom)),
          };
        };
        return {
          doc: document.documentElement.scrollWidth,
          main: document.querySelector("#main")!.scrollWidth,
          u0: box(".ln .sg:nth-child(1) .u"),
          u1: box(".ln .sg:nth-child(2) .u"),
          p0: box(".ln .sg:nth-child(1) .p .a"),
          p1: box(".ln .sg:nth-child(2) .p .a"),
          p2: box(".ln .sg:nth-child(2) .p .z"),
        };
      });

      expect(layout.doc).toBe(360);
      expect(layout.main).toBe(360);
      expect(layout.u0.right).toBeLessThanOrEqual(layout.u1.left + 0.5);
      expect(layout.p0.right).toBeLessThanOrEqual(layout.p1.left + 0.5);
      expect(layout.p1.right).toBeLessThanOrEqual(layout.p2.left + 0.5);
    });
  }
}

test("an unknown id and a signed-in id of another delegate show alert_missing with a link to the list", async ({
  page,
  baseURL,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(err.message));
  await enterDemo(page, "delegate");
  await page.evaluate(() => {
    history.pushState({ usr: null, key: "bad-id", idx: history.state.idx + 1 }, "", "/dashboard/alerts/%E0");
    dispatchEvent(new PopStateEvent("popstate", { state: history.state }));
  });
  await expect(page.locator(".state h2")).toHaveText("Aquesta alerta no existeix");
  expect(errors).toEqual([]);

  await page.goto("/dashboard/alerts/999999");
  await expect(page.locator(".state h2")).toHaveText("Aquesta alerta no existeix");
  await expect(page.locator(".state p")).toHaveText("Pot ser d’un altre delegat. Torna a la llista per triar-ne una.");
  await page.locator(".state a").click();
  await expect(page).toHaveURL(/\/dashboard$/);

  await page.evaluate(() => sessionStorage.clear());
  await mockApi(page, baseURL!);
  await openPreview(page, "/dashboard/alerts/201"); // belongs to delegate 2, delegate 1 is active
  await expect(page.locator(".state h2")).toHaveText("Aquesta alerta no existeix");
  await page.locator(".state a").click();
  await expect(page).toHaveURL(/\/dashboard$/);
});

test("with motion, opening sets fwd and draws the line; back link and header logo set back and mor", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await enterDemo(page, "delegate");
  await page.evaluate(() => {
    const log = { dirs: [] as string[], mors: [] as string[], enters: [] as string[], draws: 0 };
    (window as unknown as { __motionLog: typeof log }).__motionLog = log;
    const captureHtml = () => {
      const root = document.documentElement;
      const dir = root.getAttribute("data-dir");
      if (dir) log.dirs.push(dir);
      if (root.classList.contains("mor") && dir) log.mors.push(dir);
    };
    new MutationObserver(captureHtml).observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-dir", "class"],
    });
    const app = document.getElementById("app")!;
    new MutationObserver(() => {
      if (app.hasAttribute("data-enter")) log.enters.push(app.getAttribute("data-enter") ?? "");
    }).observe(app, { attributes: true, attributeFilter: ["data-enter"] });
    document.addEventListener("animationstart", (event) => {
      if (event.animationName === "draw") log.draws += 1;
    });
  });

  const resetLog = () =>
    page.evaluate(() => {
      const log = (window as unknown as { __motionLog: { dirs: string[]; mors: string[]; enters: string[]; draws: number } }).__motionLog;
      log.dirs = [];
      log.mors = [];
      log.enters = [];
      log.draws = 0;
    });
  const readLog = () =>
    page.evaluate(
      () => (window as unknown as { __motionLog: { dirs: string[]; mors: string[]; enters: string[]; draws: number } }).__motionLog,
    );

  await resetLog();
  await page.locator("#c1").click();
  await expect(page).toHaveURL(/\/dashboard\/alerts\/1$/);
  await expect.poll(() => readLog().then((l) => l.draws)).toBe(2);
  const openLog = await readLog();
  expect(openLog.dirs).toContain("fwd");
  expect(openLog.mors).toContain("fwd");
  expect(openLog.enters).toContain("");

  await resetLog();
  await page.locator(".det .back").click();
  await expect(page).toHaveURL(/\/dashboard$/);
  const backLog = await readLog();
  expect(backLog.dirs).toContain("back");
  expect(backLog.mors).toContain("back");
  await expect(page.locator("#c1")).toBeFocused();

  await page.locator("#c1").click();
  await expect(page).toHaveURL(/\/dashboard\/alerts\/1$/);
  await resetLog();
  await page.locator(".logo").click();
  await expect(page).toHaveURL(/\/dashboard$/);
  const logoLog = await readLog();
  expect(logoLog.dirs).toContain("back");
  expect(logoLog.mors).toContain("back");
  await expect(page.locator("#c1")).toBeFocused();
});

test("signed-in detail shows reference date and data date on timeline while demo keeps today, and single-missing-date states what is missing in 3 languages", async ({
  page,
  baseURL,
}) => {
  // 1. Demo keeps "Avui" and omits #ref
  await enterDemo(page, "delegate");
  await page.locator("#c1").click();
  await expect(page.locator("#ref")).toHaveCount(0);
  await expect(page.locator(".ln .p .z b")).toHaveText("Avui");
  await page.locator(".demo button").click();
  await expect(page).toHaveURL(/\/$/);
  await page.evaluate(() => sessionStorage.clear());

  // 2. Signed in shows #ref and "Data de les dades" / "Fecha de los datos" / "Data date"
  await mockApi(page, baseURL!);
  await seedSession(page, "sales_delegate");

  for (const [lang, refText, pointText, missLastText, missExpectedText] of [
    [
      "ca",
      "Dades fins al 29 de desembre del 2025",
      "Data de les dades",
      "No hi ha data de l’última",
      "No hi ha previsió de la pròxima",
    ],
    [
      "es",
      "Datos hasta el 29 de diciembre de 2025",
      "Fecha de los datos",
      "No hay fecha del último",
      "No hay previsión del próximo",
    ],
    [
      "en",
      "Data up to 29 December 2025",
      "Data date",
      "The last-order date is missing",
      "The expected-order date is missing",
    ],
  ] as const) {
    await page.addInitScript((l) => localStorage.setItem("app_lang", l), lang);
    const baseRow = alertRows[1][0];
    await page.route("**/api/alerts?*", (route) =>
      route.fulfill({
        json: [
          baseRow,
          { ...baseRow, id: "301", lastOrderDate: null, predictedNextPurchase: "2025-12-17" },
          { ...baseRow, id: "302", lastOrderDate: "2025-10-08", predictedNextPurchase: null },
        ],
      }),
    );

    await page.goto("/dashboard/alerts/1");
    await expect(page.locator("#ref")).toHaveText(refText);
    await expect(page.locator(".ln .p .z b")).toHaveText(pointText);

    await page.goto("/dashboard/alerts/301");
    await expect(page.locator(".say")).toContainText(missLastText);
    await expect(page.locator(".say")).not.toContainText(/No hi ha dates|No hay fechas de pedido|no order dates/i);

    await page.goto("/dashboard/alerts/302");
    await expect(page.locator(".say")).toContainText(missExpectedText);
    await expect(page.locator(".say")).not.toContainText(/No hi ha dates|No hay fechas de pedido|no order dates/i);
  }
});
