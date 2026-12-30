import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { blockOutside } from "./support/api";
import { enterDemo } from "./support/session";
import { openState, parseSize } from "./support/states";

async function expectFocusRing(page: Page) {
  const ring = await page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el) return null;
    const cs = getComputedStyle(el);
    return {
      id: el.id || el.tagName,
      matchesVisible: el.matches(":focus-visible"),
      outlineStyle: cs.outlineStyle,
      outlineWidth: parseFloat(cs.outlineWidth),
    };
  });
  expect(ring).not.toBeNull();
  expect(ring!.matchesVisible).toBe(true);
  expect(ring!.outlineStyle).not.toBe("none");
  expect(ring!.outlineWidth).toBeGreaterThan(0);
}

test.beforeEach(async ({ page, baseURL }) => {
  await blockOutside(page, baseURL!);
});

test("keyboard walk: landing and profile chooser Tab trap, Esc, focus return, and outlines", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator("#hroles").focus();
  await page.keyboard.press("Tab");
  await expect(page.locator("#s1")).toBeInViewport();

  await page.locator("#hroles").focus();
  await expect(page.locator("#hroles")).toBeFocused();
  await expectFocusRing(page);
  await page.keyboard.press("Enter");

  await expect(page.locator("#roles")).toHaveClass(/\bopen\b/);
  await expect(page.locator("#ro0")).toBeFocused();
  await expectFocusRing(page);

  await page.keyboard.press("Tab");
  await expect(page.locator("#ro1")).toBeFocused();
  await expectFocusRing(page);

  await page.keyboard.press("Tab");
  await expect(page.locator("#roles .rtop button")).toBeFocused();
  await expectFocusRing(page);

  await page.keyboard.press("Tab");
  await expect(page.locator("#ro0")).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(page.locator("#roles")).not.toHaveClass(/\bopen\b/);
  await expect(page.locator("#hroles")).toBeFocused();
  await expectFocusRing(page);
});

test("keyboard walk: alert list tabs, filter popover Tab order, Esc, and focus return", async ({
  page,
}) => {
  await enterDemo(page, "delegate");

  // Tabs via keyboard arrows
  await page.locator("#t-now").focus();
  await expectFocusRing(page);
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#t-rest")).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(page.locator("#t-now")).toBeFocused();

  // Open filters from #flt -> focus moves to #q -> Tab through #type -> #del -> Esc returns to #flt
  await page.locator("#flt").focus();
  await expectFocusRing(page);
  await page.keyboard.press("Enter");
  await expect(page.locator("#pop")).toHaveClass(/\bopen\b/);
  await expect(page.locator("#q")).toBeFocused();
  await expectFocusRing(page);

  await page.keyboard.press("Tab");
  await expect(page.locator("#type")).toBeFocused();
  await expectFocusRing(page);

  await page.keyboard.press("Tab");
  await expect(page.locator("#del")).toBeFocused();
  await expectFocusRing(page);

  await page.keyboard.press("Escape");
  await expect(page.locator("#pop")).not.toHaveClass(/\bopen\b/);
  await expect(page.locator("#flt")).toBeFocused();
  await expectFocusRing(page);
});

test("keyboard walk: alert detail DataPane scroll box stops after close button, Esc closes every drawer pane and returns focus", async ({
  page,
}) => {
  await enterDemo(page, "delegate");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("#c1").click();
  await expect(page.locator("#b-data")).toBeVisible();

  // Advance via keyboard Tab to activate :focus-visible modality before interacting with detail buttons
  while ((await page.evaluate(() => document.activeElement?.id)) !== "b-act") {
    await page.keyboard.press("Tab");
  }
  await expect(page.locator("#b-act")).toBeFocused();
  await expectFocusRing(page);
  await page.keyboard.press("Enter");
  await expect(page.locator("#dr")).toHaveClass(/\bopen\b/);
  await expect(page.locator("#ch-phone")).toBeFocused();
  await expectFocusRing(page);
  await page.keyboard.press("Escape");
  await expect(page.locator("#dr")).not.toHaveClass(/\bopen\b/);
  await expect(page.locator("#b-act")).toBeFocused();

  // Tab to AI pane, open, Escape return
  await page.keyboard.press("Tab");
  await expect(page.locator("#b-ai")).toBeFocused();
  await expectFocusRing(page);
  await page.keyboard.press("Enter");
  await expect(page.locator("#dr")).toHaveClass(/\bopen\b/);
  await expect(page.locator("#din")).toBeFocused();
  await expectFocusRing(page);
  await page.keyboard.press("Escape");
  await expect(page.locator("#dr")).not.toHaveClass(/\bopen\b/);
  await expect(page.locator("#b-ai")).toBeFocused();

  // Tab to Dades i historial: close button #px -> Tab lands on .dr .bd scrollable region -> Esc closes and restores #b-data
  await page.keyboard.press("Tab");
  await expect(page.locator("#b-data")).toBeFocused();
  await expectFocusRing(page);
  await page.keyboard.press("Enter");
  await expect(page.locator("#dr")).toHaveClass(/\bopen\b/);
  await expect(page.locator("#px")).toBeFocused();
  await page.keyboard.press("Tab");
  const landed = await page.evaluate(() => ({
    isBd: document.activeElement?.classList.contains("bd") ?? false,
    role: document.activeElement?.getAttribute("role"),
    tabIndex: (document.activeElement as HTMLElement | null)?.tabIndex,
  }));
  expect(landed).toEqual({ isBd: true, role: "region", tabIndex: 0 });
  await expectFocusRing(page);

  await page.keyboard.press("Escape");
  await expect(page.locator("#dr")).not.toHaveClass(/\bopen\b/);
  await expect(page.locator("#b-data")).toBeFocused();
});

test("keyboard walk: regional table breadcrumbs, comparison toggle, sort headers, and visible focus rings", async ({
  page,
}) => {
  await enterDemo(page, "regional");
  await page.locator("#vw-table").click();
  await expect(page.locator("table.tbl")).toBeVisible();

  await page.keyboard.press("Tab");
  while ((await page.evaluate(() => document.activeElement?.id)) !== "by-man") {
    await page.keyboard.press("Tab");
  }
  await expectFocusRing(page);
  await page.keyboard.press("Tab");
  await expect(page.locator("#by-ag")).toBeFocused();
  await expectFocusRing(page);

  while ((await page.evaluate(() => document.activeElement?.id)) !== "s-pend") {
    await page.keyboard.press("Tab");
  }
  await expectFocusRing(page);
  await page.keyboard.press("Enter");
  await expect(page.locator("th[aria-sort]")).toContainText("Pendents");

  for (let i = 0; i < 6; i++) {
    await page.keyboard.press("Tab");
    if (await page.locator("table.tbl tbody .go").first().evaluate((el) => el === document.activeElement)) {
      break;
    }
  }
  await expect(page.locator("table.tbl tbody .go").first()).toBeFocused();
  await expectFocusRing(page);
  await page.keyboard.press("Enter");
  await expect(page.locator("#up0")).toBeVisible();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await expectFocusRing(page);
});

const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];
const AXE_STATES = [
  "landing",
  "roles",
  "login",
  "login-error",
  "dashboard",
  "filters",
  "alert",
  "act",
  "dismiss",
  "data",
  "ai",
  "assistant",
  "chat",
  "regional",
  "table",
  "clinics",
] as const;

for (const stateName of AXE_STATES) {
  test(`axe (wcag22aa): ${stateName}`, async ({ page, baseURL }) => {
    await page.setViewportSize(parseSize("1440x900"));
    await openState(page, baseURL!, stateName, "ca");
    const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
    expect(results.violations).toEqual([]);
  });
}
