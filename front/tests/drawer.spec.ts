// Action drawer: keyboard flow, inert, close controls, draft persistence,
// channels, keep-open, undo, literal note, no network writes, transitions, and axe.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { alertRows, blockOutside, mockApi } from "./support/api";
import { seedSession } from "./support/flows";
import { enterDemo } from "./support/session";

async function openPreviewAlert(page: Page, id = "1") {
  await seedSession(page, "sales_delegate");
  await page.addInitScript(() => {
    sessionStorage.removeItem("keepinibsa.demo");
    if (history.state && typeof history.state === "object" && "demo" in history.state) {
      const next = { ...history.state };
      delete next.demo;
      history.replaceState(next, "");
    }
    localStorage.setItem("app_lang", "ca");
  });
  await page.goto(`/dashboard/alerts/${id}`);
}

test.beforeEach(async ({ page, baseURL }) => {
  await blockOutside(page, baseURL!);
});

test("keyboard navigation: opens with Enter, makes header/main inert with reachable demo bar, Esc returns focus", async ({
  page,
}) => {
  await enterDemo(page, "delegate");
  await page.locator("#c1").click();

  const opener = page.locator("#b-act");
  await opener.focus();
  await page.keyboard.press("Enter");

  const drawer = page.locator("#dr");
  await expect(drawer).toHaveClass(/\bopen\b/);
  await expect(drawer).toHaveAttribute("role", "dialog");
  await expect(drawer).toHaveAttribute("aria-modal", "true");
  await expect(drawer).toHaveAttribute("aria-labelledby", "dt");
  await expect(page.locator("#dt")).toHaveText("Registrar gestió");
  await expect(page.locator("header.hd")).toHaveAttribute("inert", "");
  await expect(page.locator("#main")).toHaveAttribute("inert", "");
  await expect(page.locator(".demo")).not.toHaveAttribute("inert", "");
  await expect(page.locator("#ch-phone")).toBeFocused();

  // Tab walks the drawer controls and never lands inside the inert header or main.
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press("Tab");
    const where = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el) return "none";
      if (el.closest("header.hd")) return "header";
      if (el.closest("#main")) return "main";
      if (el.closest("#dr")) return "drawer";
      if (el.closest(".demo")) return "demo";
      return "other";
    });
    expect(where).not.toBe("header");
    expect(where).not.toBe("main");
  }

  // The bottom bar stays reachable as designed.
  const exitBtn = page.locator(".demo button");
  await exitBtn.focus();
  await expect(exitBtn).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(drawer).not.toHaveClass(/\bopen\b/);
  await expect(page.locator("header.hd")).not.toHaveAttribute("inert", "");
  await expect(page.locator("#main")).not.toHaveAttribute("inert", "");
  await expect(opener).toBeFocused();

  // Data pane focuses its close button first and returns focus to #b-data.
  const dataOpener = page.locator("#b-data");
  await dataOpener.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#dt")).toHaveText("Dades i historial");
  await expect(page.locator("#px")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(drawer).not.toHaveClass(/\bopen\b/);
  await expect(dataOpener).toBeFocused();
});

test("closing via X button or scrim click closes drawer and restores opener focus", async ({ page }) => {
  await enterDemo(page, "delegate");
  await page.locator("#c1").click();

  await page.locator("#b-act").click();
  await expect(page.locator("#dr")).toHaveClass(/\bopen\b/);
  await page.locator("#px").click();
  await expect(page.locator("#dr")).not.toHaveClass(/\bopen\b/);
  await expect(page.locator("#b-act")).toBeFocused();

  await page.locator("#b-act").click();
  await expect(page.locator("#dr")).toHaveClass(/\bopen\b/);
  await page.locator("#scrim").click({ position: { x: 20, y: 200 } });
  await expect(page.locator("#dr")).not.toHaveClass(/\bopen\b/);
  await expect(page.locator("#b-act")).toBeFocused();
});

test("unsaved note persists across close/reopen on the same alert and clears when another alert opens", async ({
  page,
}) => {
  await enterDemo(page, "delegate");
  await page.locator("#c1").click();
  await page.locator("#b-act").click();

  await page.locator("#note").fill("Trucar dimecres al matí");
  await page.locator('label:has(#res-neutral)').click();
  await page.keyboard.press("Escape");

  await page.locator("#b-act").click();
  await expect(page.locator("#note")).toHaveValue("Trucar dimecres al matí");
  await expect(page.locator("#res-neutral")).toBeChecked();

  await page.locator("#px").click();
  await page.locator("main .back").click();
  await page.locator("#c2").click();
  await page.locator("#b-act").click();
  await expect(page.locator("#note")).toHaveValue("");
  await expect(page.locator("#res-positive")).toBeChecked();
});

test("drawer AI draft clears between alerts while each alert keeps its conversation and handles an answer on the way (demo and signed in)", async ({
  page,
  baseURL,
}) => {
  await enterDemo(page, "delegate");
  await page.locator("#c1").click();
  await page.locator("#b-ai").click();
  await page.locator("#dmic").click();
  await page.locator("#recstop").click();
  await page.locator("#recsend").click();
  await expect(page.locator("#dr .msg")).toHaveCount(4);
  await page.locator("#din").fill("Pregunta no enviada 1");
  await page.locator("#px").click();

  await page.locator("main .back").click();
  await page.locator("#c2").click();
  await page.locator("#b-ai").click();
  await expect(page.locator("#din")).toHaveValue("");
  await expect(page.locator("#dr .msg")).toHaveCount(2);
  await page.locator("#din").fill("Sobre aquesta?");
  await page.locator('#dr [data-f="ask"] button[type="submit"]').click();
  await expect(page.locator("#dr .msg").last()).toContainText("Clínica Demo 002");
  await expect(page.locator("#dr .chat")).not.toContainText("Pregunta no enviada 1");

  await page.locator("#px").click();
  await page.locator("main .back").click();
  await page.locator("#c1").click();
  await page.locator("#b-ai").click();
  await expect(page.locator("#dr .msg")).toHaveCount(4);

  // Signed-in
  await mockApi(page, baseURL!);
  await openPreviewAlert(page, "9");
  await page.locator("#b-ai").click();
  await page.locator("#dr .sug .btn").first().click();
  await expect(page.locator("#dr .msg")).toHaveCount(4);
  await page.locator("#din").fill("Esborrany signat 1");
  await page.locator("#px").click();

  await page.locator("main .back").click();
  await page.locator("#c12").click();
  await page.locator("#b-ai").click();
  await expect(page.locator("#din")).toHaveValue("");
  await expect(page.locator("#dr .msg")).toHaveCount(2);
  await page.locator("#din").fill("Estat?");
  await page.locator('#dr [data-f="ask"] button[type="submit"]').click();
  await expect(page.locator("#dr .msg").last()).toContainText("Clínica de prova 012");
  await expect(page.locator("#dr .chat")).not.toContainText("Esborrany signat 1");

  await page.locator("#px").click();
  await page.locator("main .back").click();
  await page.locator("#c9").click();
  await page.locator("#b-ai").click();
  await expect(page.locator("#dr .msg")).toHaveCount(4);
});

test("supports all four channels, hides result/note when no contact, keeps open, and saves literal notes", async ({
  page,
}) => {
  await enterDemo(page, "delegate");
  await page.locator("#c1").click();
  await page.locator("#b-act").click();

  // Phone -> No contestat hides result & note.
  await expect(page.locator("#ch-phone")).toBeChecked();
  await page.locator("label:has(#ok-no)").click();
  await expect(page.locator('input[name="res"]')).toHaveCount(0);
  await expect(page.locator("#note")).toHaveCount(0);

  // Switching to Visit resets second question to yes and shows result & note again.
  await page.locator("label:has(#ch-visit)").click();
  await expect(page.locator("#ok-yes")).toBeChecked();
  await expect(page.locator("#note")).toBeVisible();
  await page.locator("label:has(#ok-no)").click();
  await expect(page.locator('input[name="res"]')).toHaveCount(0);

  // Email has email_response second question.
  await page.locator("label:has(#ch-email)").click();
  await expect(page.locator("#ok-yes")).toBeChecked();
  await expect(page.locator("#ok-yes + span")).toHaveText("Resposta rebuda");

  // Other omits the second question and shows result & note directly.
  await page.locator("label:has(#ch-other)").click();
  await expect(page.locator('input[name="ok"]')).toHaveCount(0);
  await expect(page.locator("#res-positive")).toBeVisible();

  // Save with keepOpen keeps the alert in Prioritàries.
  await page.locator("label:has(#keep-yes)").click();
  await page.locator("#note").fill("Seguiment demà");
  await page.locator('.dr .form button[type="submit"]').click();

  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.locator("#toast")).toHaveClass(/\bopen\b/);
  await expect(page.locator("#toast span")).toHaveText(
    "Gestió guardada. Clínica Demo 001 - Est: alerta mantinguda oberta.",
  );
  await expect(page.locator("#c1")).toBeVisible();

  // Close alert with literal HTML/markdown note and verify it renders escaped as text.
  await page.locator("#c1").click();
  await page.locator("#b-act").click();
  await page.locator("label:has(#ch-other)").click();
  await page.locator("label:has(#res-negative)").click();
  await page.locator("#note").fill("<b>nota</b> *urgent*");
  await page.locator('.dr .form button[type="submit"]').click();

  await expect(page).toHaveURL(/\/dashboard$/);
  await page.locator("#t-attended").click();
  await page.locator("#c1").click();
  await expect(page.locator(".do h2")).toHaveText("Última gestió");
  await expect(page.locator(".do p")).toContainText("Altres. Resultat negatiu. <b>nota</b> *urgent*");
  await expect(page.locator(".do p b")).toHaveCount(0);

  // Reloading resets the in-memory demo.
  await page.reload();
  await expect(page.locator("#b-act")).toBeEnabled();
  await page.locator("main .back").click();
  await expect(page.locator("#t-now")).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("#c1")).toBeVisible();
});

test("undo restores status, history, row position, and runs endEntrance without entrance animation", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await enterDemo(page, "delegate");

  const initialCount = Number(await page.locator("#hn").innerText());
  const firstId = await page.locator("ul .row").first().getAttribute("data-row");
  expect(firstId).toBe("1");

  await page.locator("#c1").click();
  await page.locator("#b-act").click();
  await page.locator('.dr .form button[type="submit"]').click();

  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.locator("#hn")).toHaveText(String(initialCount - 1));
  await expect(page.locator("#c1")).toHaveCount(0);
  await expect(page.locator("#toast")).toHaveClass(/\bopen\b/);

  await page.locator("#undo").click();
  await expect(page.locator("#toast")).not.toHaveClass(/\bopen\b/);
  await expect(page.locator("#hn")).toHaveText(String(initialCount));
  await expect(page.locator("ul .row").first()).toHaveAttribute("data-row", "1");

  // endEntrance() stops the entrance animation so rows do not slide in again on undo.
  const riseAnimations = await page.locator("ul .row").first().evaluate((el) =>
    el.getAnimations().filter((a) => (a as CSSAnimation).animationName === "rise").length,
  );
  expect(riseAnimations).toBe(0);

  await page.locator("#c1").click();
  await expect(page.locator("#b-act")).toBeEnabled();
});

test("saving emits no server requests in demo or signed-in preview, and passes axe", async ({
  page,
  baseURL,
}) => {
  const writes: string[] = [];
  page.on("request", (req) => {
    if (["POST", "PUT", "PATCH", "DELETE"].includes(req.method())) {
      writes.push(`${req.method()} ${req.url()}`);
    }
  });

  await enterDemo(page, "delegate");
  await page.locator("#c1").click();
  await page.locator("#b-act").click();

  const desktopAxe = await new AxeBuilder({ page }).include("#dr").analyze();
  expect(desktopAxe.violations).toEqual([]);

  await page.locator('.dr .form button[type="submit"]').click();
  await expect(page).toHaveURL(/\/dashboard$/);
  expect(writes).toEqual([]);

  // Signed-in preview also keeps saves in memory without server writes.
  const api = await mockApi(page, baseURL!);
  await openPreviewAlert(page, "1");
  await page.locator("#b-act").click();

  await page.setViewportSize({ width: 390, height: 844 });
  const mobileAxe = await new AxeBuilder({ page }).include("#dr").analyze();
  expect(mobileAxe.violations).toEqual([]);

  const beforeSave = api.requests.length;
  await page.locator('.dr .form button[type="submit"]').click();
  await expect(page).toHaveURL(/\/dashboard$/);
  expect(writes).toEqual([]);
  expect(api.requests.slice(beforeSave).filter((r) => r.method !== "GET")).toEqual([]);
  expect(api.outside).toEqual([]);
});

test("motion enabled: drawer and scrim run transitions on open, close, and save", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await enterDemo(page, "delegate");
  await page.locator("#c1").click();
  await expect(page.locator("#b-act")).toBeVisible();

  await page.evaluate(() => {
    const log = { dr: 0, scrim: 0 };
    (window as unknown as { __drawerMoves: typeof log }).__drawerMoves = log;
    const record = (event: Event) => {
      const id = (event.target as HTMLElement | null)?.id;
      if (id === "dr") log.dr += 1;
      if (id === "scrim") log.scrim += 1;
    };
    document.addEventListener("transitionrun", record);
    document.addEventListener("transitionstart", record);
  });
  const reset = () =>
    page.evaluate(() => {
      const m = (window as unknown as { __drawerMoves: { dr: number; scrim: number } }).__drawerMoves;
      m.dr = 0;
      m.scrim = 0;
    });
  const read = () =>
    page.evaluate(() => (window as unknown as { __drawerMoves: { dr: number; scrim: number } }).__drawerMoves);

  await reset();
  await page.locator("#b-act").click();
  await expect.poll(() => read().then((m) => m.dr > 0 && m.scrim > 0)).toBe(true);

  await reset();
  await page.keyboard.press("Escape");
  await expect.poll(() => read().then((m) => m.dr > 0 && m.scrim > 0)).toBe(true);

  await page.locator("#b-act").click();
  await expect(page.locator("#dr")).toHaveClass(/\bopen\b/);
  await reset();
  await page.locator('.dr .form button[type="submit"]').click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect.poll(() => read().then((m) => m.dr > 0 && m.scrim > 0)).toBe(true);
});

test("saving keeps submitted form rendered while closing, and next open of same alert starts fresh", async ({
  page,
}) => {
  await enterDemo(page, "delegate");
  await page.locator("#c1").click();
  await page.locator("#b-act").click();

  await expect(page.locator("#ch-phone")).toBeChecked();
  await page.locator("label:has(#ok-no)").click();
  await expect(page.locator('input[name="res"]')).toHaveCount(0);
  await expect(page.locator("#note")).toHaveCount(0);

  await page.locator('.dr .form button[type="submit"]').click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.locator("#dr")).not.toHaveClass(/\bopen\b/);

  // During and right after slide-out, the last pane keeps its submitted state instead of jumping back.
  await expect(page.locator("#dr #ok-no")).toBeChecked();
  await expect(page.locator('#dr input[name="res"]')).toHaveCount(0);
  await expect(page.locator("#dr #note")).toHaveCount(0);

  // Undo and reopen the same alert: the form must start with a fresh draft.
  await page.locator("#undo").click();
  await page.locator("#c1").click();
  await page.locator("#b-act").click();
  await expect(page.locator("#ch-phone")).toBeChecked();
  await expect(page.locator("#ok-yes")).toBeChecked();
  await expect(page.locator("#res-positive")).toBeChecked();
  await expect(page.locator("#note")).toHaveValue("");

  // Unsent reason survives closing without submitting, and submitted reason stays rendered while sliding out.
  await page.locator("#disopen").click();
  await page.locator("#reason").fill("Esborrany de motiu");
  await page.keyboard.press("Escape");
  await page.locator("#b-act").click();
  await page.locator("#disopen").click();
  await expect(page.locator("#reason")).toHaveValue("Esborrany de motiu");

  await page.locator("#reason").fill("Tancada per obres");
  await page.locator('.dr .form button[type="submit"]').click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.locator("#dr")).not.toHaveClass(/\bopen\b/);
  await expect(page.locator("#dr #reason")).toHaveValue("Tancada per obres");

  // Undo and reopen the same alert: the dismiss reason must start empty.
  await page.locator("#undo").click();
  await page.locator("#c1").click();
  await page.locator("#b-act").click();
  await page.locator("#disopen").click();
  await expect(page.locator("#reason")).toHaveValue("");
});

test("dismiss confirmation focuses Cancel first, keeps action form values on cancel, and restores focus to #disopen", async ({
  page,
}) => {
  await enterDemo(page, "delegate");
  await page.locator("#c1").click();
  await page.locator("#b-act").click();

  await page.locator("label:has(#ch-visit)").click();
  await page.locator("label:has(#res-neutral)").click();
  await page.locator("#note").fill("Nota abans de descartar");

  await page.locator("#disopen").click();
  await expect(page.locator("#dt")).toHaveText("Descartar aquesta alerta?");
  await expect(page.locator("#discancel")).toBeFocused();
  await expect(page.locator("#dr .bd")).not.toHaveAttribute("tabindex", /.*/);

  await page.locator("#discancel").click();
  await expect(page.locator("#dt")).toHaveText("Registrar gestió");
  await expect(page.locator("#disopen")).toBeFocused();
  await expect(page.locator("#ch-visit")).toBeChecked();
  await expect(page.locator("#res-neutral")).toBeChecked();
  await expect(page.locator("#note")).toHaveValue("Nota abans de descartar");
});

test("dismiss with and without reason, recover from detail, and undo after each", async ({ page }) => {
  await enterDemo(page, "delegate");
  await page.locator("#c1").click();
  await page.locator("#b-act").click();
  await page.locator("#disopen").click();
  await page.locator('.dr .form button[type="submit"]').click();

  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.locator("#toast")).toHaveClass(/\bopen\b/);
  await expect(page.locator("#toast span")).toHaveText("Clínica Demo 001 - Est: alerta descartada.");

  // Undo dismiss from list restores #c1 back to pending.
  await page.locator("#undo").click();
  await expect(page.locator("#c1")).toBeVisible();

  // Dismiss with literal reason containing HTML and markdown.
  await page.locator("#c1").click();
  await page.locator("#b-act").click();
  await page.locator("#disopen").click();
  await page.locator("#reason").fill("<b>tancada</b> *obres*");
  await page.locator('.dr .form button[type="submit"]').click();

  await page.locator("#t-dismissed").click();
  await page.locator("#c1").click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(/^Descartada,/);
  await expect(page.locator(".do p")).toContainText("Alerta descartada. Motiu: <b>tancada</b> *obres*");
  await expect(page.locator(".do p b")).toHaveCount(0);

  // Recover from detail restores pending state and shows toast with undo.
  await page.getByRole("button", { name: "Recuperar alerta" }).click();
  await expect(page.locator("#b-act")).toBeEnabled();
  await expect(page.locator(".big.on b")).toHaveText("37");
  await expect(page.locator("#toast")).toHaveClass(/\bopen\b/);
  await expect(page.locator("#toast span")).toHaveText("Clínica Demo 001 - Est: alerta recuperada.");

  // Undo recover restores dismissed state and closes toast.
  await page.locator("#undo").click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(/^Descartada,/);
  await expect(page.getByRole("button", { name: "Recuperar alerta" })).toBeEnabled();
});

test("dismiss and recover emit no server requests in demo or signed-in preview", async ({ page, baseURL }) => {
  const writes: string[] = [];
  page.on("request", (req) => {
    if (["POST", "PUT", "PATCH", "DELETE"].includes(req.method())) {
      writes.push(`${req.method()} ${req.url()}`);
    }
  });

  await enterDemo(page, "delegate");
  await page.locator("#c1").click();
  await page.locator("#b-act").click();
  await page.locator("#disopen").click();
  await page.locator('.dr .form button[type="submit"]').click();
  await expect(page).toHaveURL(/\/dashboard$/);

  await page.locator("#t-dismissed").click();
  await page.locator("#c1").click();
  await page.getByRole("button", { name: "Recuperar alerta" }).click();
  await expect(page.locator("#b-act")).toBeEnabled();
  expect(writes).toEqual([]);

  const api = await mockApi(page, baseURL!);
  await openPreviewAlert(page, "1");
  const before = api.requests.length;
  await page.locator("#b-act").click();
  await page.locator("#disopen").click();
  await page.locator('.dr .form button[type="submit"]').click();
  await expect(page).toHaveURL(/\/dashboard$/);

  await page.locator("#t-dismissed").click();
  await page.locator("#c1").click();
  await page.getByRole("button", { name: "Recuperar alerta" }).click();
  await expect(page.locator("#b-act")).toBeEnabled();
  expect(writes).toEqual([]);
  expect(api.requests.slice(before).filter((r) => r.method !== "GET")).toEqual([]);
  expect(api.outside).toEqual([]);
});

test("data pane differs between demo and signed-in, renders explanation as plain text without family orders", async ({
  page,
  baseURL,
}) => {
  // Direction 1: demo shows family and earlier orders, and omits model explanation.
  await enterDemo(page, "delegate");
  await page.locator("#c1").click();
  await page.locator("#b-data").click();

  await expect(page.locator("#dt")).toHaveText("Dades i historial");
  await expect(page.locator(".dr .mets")).toContainText("Família");
  await expect(page.locator(".dr .mets")).toContainText("Anestèsia");
  await expect(page.locator(".dr h3", { hasText: "Últimes comandes" })).toBeVisible();
  await expect(page.locator(".dr .hist.od li")).toHaveCount(6);
  await expect(page.locator(".dr h3", { hasText: "Explicació" })).toHaveCount(0);

  // Direction 2: signed-in shows last order date and plain-text explanation, never family or earlier orders.
  await mockApi(page, baseURL!);
  await page.route(
    (url) => url.pathname === "/api/alerts",
    async (route) => {
      const edited = alertRows[1].map((row) =>
        row.id === "1" ? { ...row, explanation: "<b>Text</b> *pla* <script>alert(1)</script>" } : row,
      );
      await route.fulfill({ json: edited });
    },
  );
  await openPreviewAlert(page, "1");
  await page.locator("#b-data").click();

  await expect(page.locator(".dr .mets")).not.toContainText("Família");
  await expect(page.locator(".dr h3", { hasText: "Últimes comandes" })).toHaveCount(0);
  await expect(page.locator(".dr")).not.toContainText("dies després de l’anterior");
  await expect(page.locator(".dr h3", { hasText: "Última comanda" })).toBeVisible();
  await expect(page.locator(".dr .bd")).toContainText("31 de maig del 2025");
  await expect(page.locator(".dr h3", { hasText: "Explicació" })).toBeVisible();
  await expect(page.locator(".dr .bd")).toContainText("<b>Text</b> *pla* <script>alert(1)</script>");
  await expect(page.locator(".dr .bd b")).toHaveCount(0);
  await expect(page.locator(".dr .bd script")).toHaveCount(0);
});

test("preview with clock at 25 December 2026 puts dismissed alert first and shows 25 de des. in list and history", async ({
  page,
  baseURL,
}) => {
  await page.clock.install({ time: new Date("2026-12-25T10:00:00Z") });
  await mockApi(page, baseURL!);
  await openPreviewAlert(page, "1");

  await page.locator("#b-act").click();
  await page.locator("#disopen").click();
  await page.locator("#reason").fill("Reorganització");
  await page.locator('.dr .form button[type="submit"]').click();

  await expect(page).toHaveURL(/\/dashboard$/);
  await page.locator("#t-dismissed").click();
  const firstRow = page.locator("ul .row").first();
  await expect(firstRow).toHaveAttribute("data-row", "1");
  await expect(firstRow.locator(".ld")).toContainText("25 de des.");

  await page.locator("#c1").click();
  await page.locator("#b-data").click();
  await expect(page.locator(".dr .hist time").first()).toHaveText("25 de des.");
});

test("data pane at 390x844 passes axe and Tab then End scrolls to the bottom", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await enterDemo(page, "delegate");
  await page.locator("#c1").click();
  await page.locator("#b-data").click();

  const body = page.locator("#dr .bd");
  await expect(page.locator("#px")).toBeFocused();
  await expect(body).toHaveAttribute("tabindex", "0");
  await expect(body).toHaveAttribute("role", "region");
  await expect(body).toHaveAttribute("aria-labelledby", "dt");

  const axe = await new AxeBuilder({ page }).include("#dr").analyze();
  expect(axe.violations).toEqual([]);

  const initialTop = await body.evaluate((el) => el.scrollTop);
  expect(initialTop).toBe(0);

  await page.keyboard.press("Tab");
  await expect(body).toBeFocused();
  await page.keyboard.press("End");

  await expect
    .poll(async () => {
      const m = await body.evaluate((el) => ({
        scrollTop: el.scrollTop,
        clientHeight: el.clientHeight,
        scrollHeight: el.scrollHeight,
      }));
      return m.scrollTop > 0 && m.scrollTop + m.clientHeight >= m.scrollHeight - 2;
    })
    .toBe(true);
});

test("note voice flow: records, keeps typed text before 900ms transcript, shows notice, focuses #note, and passes axe", async ({
  page,
}) => {
  await page.clock.install();
  await enterDemo(page, "delegate");
  await page.locator("#c1").click();
  await page.locator("#b-act").click();

  await page.locator("#note").fill("Trucar abans.");
  const recBtn = page.locator('[data-rec="note"]');
  await recBtn.focus();
  await page.keyboard.press("Enter");

  await expect(page.locator("#recstop")).toBeFocused();
  await expect(page.locator("#dr .rec .t")).toHaveText("0:04");
  await expect(page.locator("#dr .wave.live i")).toHaveCount(44);
  await expect(page.locator('#dr .rec button[aria-label="Descartar àudio"]')).toHaveCount(0);

  const axeRec = await new AxeBuilder({ page }).include("#dr").analyze();
  expect(axeRec.violations).toEqual([]);

  await page.keyboard.press("Enter");
  const status = page.locator('#dr .rec[role="status"]');
  await expect(status).toHaveText("Transcrivint…");
  await expect(status).toBeFocused();

  await page.clock.fastForward(900);
  await expect(page.locator("#note")).toBeFocused();
  await expect(page.locator("#note")).toHaveValue(
    "Trucar abans. He parlat amb recepció. Encara tenen estoc per a dues setmanes i demanen que els truquem dijous.",
  );
  await expect(page.locator("#note")).toHaveAttribute("aria-describedby", "trn");
  await expect(page.locator("#trn")).toHaveText("Transcripció de mostra. La pots editar abans de guardar.");
});

test("note voice flow: language change during transcription does not leave Transcrivint stuck", async ({
  page,
}) => {
  await page.clock.install();
  await enterDemo(page, "delegate");
  await page.locator("#c1").click();
  await page.locator("#b-act").click();

  await page.locator('[data-rec="note"]').click();
  await page.locator("#recstop").click();
  await expect(page.locator('#dr .rec[role="status"]')).toHaveText("Transcrivint…");

  // Simulate a live language switch while "tr" is on screen (as when setLanguage runs mid-transcription).
  await page.evaluate(() => {
    const hd = document.querySelector("header.hd") as HTMLElement;
    hd.inert = false;
    (document.getElementById("lang1") as HTMLElement).click();
    hd.inert = true;
  });
  await expect(page.locator('#dr .rec[role="status"]')).toHaveText("Transcribiendo…");

  await page.clock.fastForward(900);
  await expect(page.locator('#dr .rec[role="status"]')).toHaveCount(0);
  await expect(page.locator("#note")).toHaveValue(
    "He hablado con recepción. Aún tienen stock para dos semanas y piden que les llamemos el jueves.",
  );
  await expect(page.locator("#trn")).toHaveText("Transcripción de muestra. Puedes editarla antes de guardar.");
});

test("note voice flow: closing drawer or switching alert mid-transcription clears timer and blocks media APIs signed in", async ({
  page,
  baseURL,
}) => {
  await page.addInitScript(() => {
    const calls: string[] = [];
    (window as unknown as { __mediaCalls: string[] }).__mediaCalls = calls;
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: async () => {
          calls.push("getUserMedia");
          throw new Error("Blocked mediaDevices");
        },
      },
    });
    window.MediaRecorder = function FakeRecorder() {
      calls.push("MediaRecorder");
      return {} as MediaRecorder;
    } as unknown as typeof MediaRecorder;
    window.Audio = function FakeAudio() {
      calls.push("Audio");
      return {} as HTMLAudioElement;
    } as unknown as typeof Audio;
  });

  const writes: string[] = [];
  page.on("request", (req) => {
    if (["POST", "PUT", "PATCH", "DELETE"].includes(req.method())) {
      writes.push(`${req.method()} ${req.url()}`);
    }
  });

  await page.clock.install();
  await enterDemo(page, "delegate");
  await page.locator("#c1").click();
  await page.locator("#b-act").click();
  await page.locator('[data-rec="note"]').click();
  await page.locator("#recstop").click();
  await expect(page.locator('#dr .rec[role="status"]')).toHaveText("Transcrivint…");

  // Close mid-transcription, wait past 900ms, visit alert 2 and return to alert 1: no transcript written.
  await page.keyboard.press("Escape");
  await page.clock.fastForward(1_000);
  await page.locator("main .back").click();
  await page.locator("#c2").click();
  await page.locator("#b-act").click();
  await expect(page.locator("#note")).toHaveValue("");

  await page.keyboard.press("Escape");
  await page.locator("main .back").click();
  await page.locator("#c1").click();
  await page.locator("#b-act").click();
  await expect(page.locator("#note")).toHaveValue("");

  // Leave the alert via browser Back mid-transcription -> drawer closes, timer clears, nothing written.
  await page.locator('[data-rec="note"]').click();
  await page.locator("#recstop").click();
  await expect(page.locator('#dr .rec[role="status"]')).toHaveText("Transcrivint…");
  await page.goBack();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.clock.fastForward(1_000);
  await page.locator("#c1").click();
  await page.locator("#b-act").click();
  await expect(page.locator("#note")).toHaveValue("");

  expect(writes).toEqual([]);
  expect(await page.evaluate(() => (window as unknown as { __mediaCalls: string[] }).__mediaCalls)).toEqual(
    [],
  );

  // Signed-in preview: note mic shows STT disabled toast and does not record.
  const api = await mockApi(page, baseURL!);
  await openPreviewAlert(page, "1");
  const before = api.requests.length;
  await page.locator("#b-act").click();
  await page.locator('[data-rec="note"]').click();

  await expect(page.locator("#toast")).toHaveClass(/\bopen\b/);
  await expect(page.locator("#toast span")).toContainText("STT estan desactivades");
  await expect(page.locator("#recstop")).toHaveCount(0);
  expect(writes).toEqual([]);
  expect(api.requests.slice(before).filter((r) => r.method !== "GET")).toEqual([]);
  expect(api.outside).toEqual([]);
  expect(await page.evaluate(() => (window as unknown as { __mediaCalls: string[] }).__mediaCalls)).toEqual(
    [],
  );
});

test("double click on Guardar and Descartar records only one action", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await enterDemo(page, "delegate");
  await page.locator("#c1").click();
  await page.locator("#b-data").click();
  const initialCount = await page.locator("#dr .hist li").count();
  await page.locator("#px").click();

  // Double click Guardar
  await page.locator("#b-act").click();
  await page.locator('.dr .form button[type="submit"]').dblclick();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole("tab").locator(".n")).toHaveText(["3", "6", "14", "1"]);
  await page.locator("#t-attended").click();
  await page.locator("#c1").click();
  await page.locator("#b-data").click();
  await expect(page.locator("#dr .hist li")).toHaveCount(initialCount + 1);
  await page.locator("#px").click();

  // Double click Descartar on alert 2
  await page.locator("main .back").click();
  await page.locator("#t-now").click();
  await page.locator("#c2").click();
  await page.locator("#b-data").click();
  const initialCount2 = await page.locator("#dr .hist li").count();
  await page.locator("#px").click();

  await page.locator("#b-act").click();
  await page.locator("#disopen").click();
  await page.locator(".dr .form .btn.dan").dblclick();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.locator("#t-dismissed").click();
  await page.locator("#c2").click();
  await page.locator("#b-data").click();
  await expect(page.locator("#dr .hist li")).toHaveCount(initialCount2 + 1);
});
