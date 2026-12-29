// Action drawer: keyboard flow, inert, close controls, draft persistence,
// channels, keep-open, undo, literal note, no network writes, transitions, and axe.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { blockOutside, mockApi } from "./support/api";
import { seedSession } from "./support/flows";
import { enterDemo } from "./support/session";

async function openPreviewAlert(page: Page, id = "1") {
  await seedSession(page, "sales_delegate");
  await page.addInitScript(() => {
    localStorage.setItem("app_lang", "ca");
    sessionStorage.setItem("keepinibsa.preview", "1");
  });
  await page.goto(`/dashboard/alerts/${id}`);
}

async function hasRunningTransition(page: Page, selector: string) {
  return page.locator(selector).evaluate((el) =>
    el.getAnimations().some((anim) => anim.playState === "running"),
  );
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

  await page.locator("#b-act").click();
  expect(await hasRunningTransition(page, "#dr")).toBe(true);
  expect(await hasRunningTransition(page, "#scrim")).toBe(true);

  await page.keyboard.press("Escape");
  expect(await hasRunningTransition(page, "#dr")).toBe(true);
  expect(await hasRunningTransition(page, "#scrim")).toBe(true);

  await page.locator("#b-act").click();
  await expect(page.locator("#dr")).toHaveClass(/\bopen\b/);
  await page.locator('.dr .form button[type="submit"]').click();
  await expect(page).toHaveURL(/\/dashboard$/);
  expect(await hasRunningTransition(page, "#dr")).toBe(true);
  expect(await hasRunningTransition(page, "#scrim")).toBe(true);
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
});
