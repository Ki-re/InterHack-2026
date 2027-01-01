import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { blockOutside } from "./support/api";
import { enterDemo } from "./support/session";
import { openState, parseSize } from "./support/states";

async function expectFocusRing(page: Page) {
  const ring = await page.evaluate(() => {
    const active = document.activeElement as HTMLElement | null;
    if (!active) return null;
    let ringEl: HTMLElement = active;
    let cs = getComputedStyle(ringEl);
    if (
      ringEl.tagName === "INPUT" &&
      (cs.outlineStyle === "none" || parseFloat(cs.outlineWidth) === 0) &&
      ringEl.nextElementSibling instanceof HTMLElement
    ) {
      ringEl = ringEl.nextElementSibling;
      cs = getComputedStyle(ringEl);
    }
    if (cs.outlineStyle === "none" || parseFloat(cs.outlineWidth) === 0) {
      const afterCs = getComputedStyle(ringEl, "::after");
      if (afterCs.outlineStyle !== "none" && parseFloat(afterCs.outlineWidth) > 0) {
        cs = afterCs;
      }
    }

    const parseColor = (raw: string): [number, number, number, number] | null => {
      const m = raw.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,/\s]+([\d.]+))?\s*\)/i);
      if (!m) return null;
      return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])];
    };
    const compositeOver = (
      fg: [number, number, number, number],
      bg: [number, number, number],
    ): [number, number, number] => {
      const a = fg[3];
      return [fg[0] * a + bg[0] * (1 - a), fg[1] * a + bg[1] * (1 - a), fg[2] * a + bg[2] * (1 - a)];
    };
    const effectiveBg = (start: Element | null): [number, number, number] => {
      const chain: [number, number, number, number][] = [];
      let cur: Element | null = start;
      while (cur) {
        const bg = parseColor(getComputedStyle(cur).backgroundColor);
        if (bg && bg[3] > 0) chain.push(bg);
        cur = cur.parentElement;
      }
      let base: [number, number, number] = [255, 255, 255];
      for (let i = chain.length - 1; i >= 0; i--) {
        base = compositeOver(chain[i], base);
      }
      return base;
    };
    const luminance = ([r, g, b]: [number, number, number]) => {
      const ch = [r, g, b].map((v) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
      });
      return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
    };
    const contrast = (c1: [number, number, number], c2: [number, number, number]) => {
      const l1 = luminance(c1);
      const l2 = luminance(c2);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    };

    const outlineWidth = parseFloat(cs.outlineWidth);
    const outlineOffset = parseFloat(cs.outlineOffset) || 0;
    const outlineRgba = parseColor(cs.outlineColor);
    const outlineRgb: [number, number, number] = outlineRgba ? [outlineRgba[0], outlineRgba[1], outlineRgba[2]] : [0, 0, 0];

    const bgs: [number, number, number][] = [];
    if (outlineOffset < 0) {
      bgs.push(effectiveBg(ringEl));
    } else {
      const er = ringEl.getBoundingClientRect();
      const parent = ringEl.parentElement;
      bgs.push(effectiveBg(parent));
      if (parent) {
        const pr = parent.getBoundingClientRect();
        const reach = outlineOffset + outlineWidth;
        if (er.top - reach < pr.top || er.bottom + reach > pr.bottom || er.left - reach < pr.left || er.right + reach > pr.right) {
          bgs.push(effectiveBg(parent.parentElement));
        }
      }
    }
    const minContrast = Math.min(...bgs.map((bg) => contrast(outlineRgb, bg)));

    return {
      id: active.id || active.tagName,
      matchesVisible: active.matches(":focus-visible"),
      outlineStyle: cs.outlineStyle,
      outlineWidth,
      outlineColor: cs.outlineColor,
      minContrast,
    };
  });
  expect(ring).not.toBeNull();
  expect(ring!.matchesVisible).toBe(true);
  expect(ring!.outlineStyle).not.toBe("none");
  expect(ring!.outlineWidth).toBeGreaterThan(0);
  expect(ring!.minContrast, `contrast for ${ring!.id} (${ring!.outlineColor})`).toBeGreaterThanOrEqual(3);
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

  // Tabbing past #del closes #pop and moves focus naturally to the next element (#t-now)
  await page.keyboard.press("Tab");
  await expect(page.locator("#pop")).not.toHaveClass(/\bopen\b/);
  await expect(page.locator("#t-now")).toBeFocused();

  // Reopen, Shift+Tab back onto #flt closes #pop too
  await page.locator("#flt").focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#q")).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(page.locator("#pop")).not.toHaveClass(/\bopen\b/);
  await expect(page.locator("#flt")).toBeFocused();

  // Open again and Esc closes cleanly returning to #flt
  await page.keyboard.press("Enter");
  await expect(page.locator("#pop")).toHaveClass(/\bopen\b/);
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

test("focus rings contrast >= 3:1 across dark surfaces and all views, including landing s3, chooser delegate, and toast", async ({
  page,
  baseURL,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });

  for (const stateName of [
    "landing",
    "roles",
    "login",
    "dashboard",
    "alert",
    "act",
    "assistant",
    "chat",
    "regional",
    "table",
    "clinics",
  ] as const) {
    await openState(page, baseURL!, stateName, "ca");
    await page.keyboard.press("Tab");
    const count = await page.evaluate(() => {
      const sel = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';
      return [...document.querySelectorAll<HTMLElement>(sel)].filter((el) => {
        if (el.closest('[inert], [aria-hidden="true"], .sr, #dr:not(.open), #roles:not(.open), .pop:not(.open)')) return false;
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        return r.width > 0.5 && r.height > 0.5 && cs.visibility !== "hidden" && cs.display !== "none";
      }).length;
    });
    expect(count).toBeGreaterThan(0);

    for (let i = 0; i < count; i++) {
      await page.evaluate((idx) => {
        const sel = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';
        const visible = [...document.querySelectorAll<HTMLElement>(sel)].filter((el) => {
          if (el.closest('[inert], [aria-hidden="true"], .sr, #dr:not(.open), #roles:not(.open), .pop:not(.open)')) return false;
          const r = el.getBoundingClientRect();
          const cs = getComputedStyle(el);
          return r.width > 0.5 && r.height > 0.5 && cs.visibility !== "hidden" && cs.display !== "none";
        });
        visible[idx]?.scrollIntoView({ block: "center" });
        visible[idx]?.focus({ preventScroll: true });
      }, i);
      await expectFocusRing(page);
    }
  }

  // Also check toast button after closing an alert in demo
  await enterDemo(page, "delegate");
  await page.locator("#c1").click();
  await page.locator("#b-act").click();
  await page.locator('#dr form button[type="submit"]').click();
  await expect(page.locator("#toast.open button")).toBeVisible();
  await page.keyboard.press("Tab");
  await page.locator("#toast.open button").focus();
  await expectFocusRing(page);
});

test("every route has one main#main[tabindex=-1] and leaving demo by keyboard or Back never drops focus to body", async ({
  page,
}) => {
  const routes = [
    ["/", ""],
    ["/demo", ""],
    ["/login", ""],
    ["/dashboard", "delegate"],
    ["/dashboard/alerts/1", "delegate"],
    ["/assistant", "delegate"],
    ["/assistant/1", "delegate"],
    ["/regional-dashboard", "regional"],
    ["/regional-dashboard/table", "regional"],
    ["/regional-dashboard/clinics", "regional"],
  ] as const;

  for (const [route, role] of routes) {
    if (role) await enterDemo(page, role);
    await page.goto(route);
    const mains = await page.evaluate(() =>
      [...document.querySelectorAll("main")].map((m) => ({
        id: m.id,
        tabIndex: m.getAttribute("tabindex"),
      })),
    );
    expect(mains, `route ${route}`).toEqual([{ id: "main", tabIndex: "-1" }]);
    if (role) {
      await page.evaluate(() => sessionStorage.clear());
    }
  }

  for (const role of ["delegate", "regional"] as const) {
    await enterDemo(page, role);
    const exitBtn = page.locator(".demo button");
    await exitBtn.focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/$/);
    await expect(page.locator(".hero")).toBeVisible();
    await expect(page.locator("#main")).toBeFocused();
  }

  // Navigating inside demo and pressing browser Back also never leaves focus on body
  await enterDemo(page, "delegate");
  await page.locator("#c1").click();
  await expect(page).toHaveURL(/\/dashboard\/alerts\/1$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/dashboard$/);
  const afterBack = await page.evaluate(() => document.activeElement?.tagName ?? "NONE");
  expect(afterBack).not.toBe("BODY");
});

test("the filter button closes its popover by mouse and by touch, also after a press that slid off", async ({ browser }) => {
  for (const hasTouch of [false, true]) {
    const context = await browser.newContext({ hasTouch, viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    await page.addInitScript(() => sessionStorage.setItem("keepinibsa.demo", "delegate"));
    await page.goto("/dashboard");
    const button = page.locator("#flt");
    const press = () => (hasTouch ? button.tap() : button.click());
    const popover = page.locator("#pop");

    await press();
    await expect(popover).toHaveClass(/open/);
    await press();
    await expect(popover).not.toHaveClass(/open/);
    await press();
    await expect(popover).toHaveClass(/open/);

    if (!hasTouch) {
      await button.hover();
      await page.mouse.down();
      await page.mouse.move(700, 850);
      await page.mouse.up();
      await page.locator("#t-now").focus();
      await expect(popover).not.toHaveClass(/open/);
    }
    await context.close();
  }
});
