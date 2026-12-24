import { expect, test, type Page } from "@playwright/test";

import { blockOutside } from "./support/api";

const root = (page: Page) => page.locator("html");
const duration = (page: Page) =>
  page.locator("button.btn").first().evaluate((button) => getComputedStyle(button).transitionDuration);

test.beforeEach(async ({ page, baseURL }) => {
  await blockOutside(page, baseURL!);
});

// The config asks for reduced motion.
test("under reduced motion there is no motion class and no transition", async ({ page }) => {
  await page.goto("/");

  await expect(page.locator("button.btn").first()).toBeVisible();
  await expect(root(page)).not.toHaveClass(/\bmotion\b/);
  expect(await duration(page)).toBe("0s");
});

test("the motion class follows the preference, also while the page is open", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");

  await expect(root(page)).toHaveClass(/\bmotion\b/);
  expect(await duration(page)).not.toBe("0s");

  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(root(page)).not.toHaveClass(/\bmotion\b/);
  expect(await duration(page)).toBe("0s");

  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(root(page)).toHaveClass(/\bmotion\b/);
});

test("the live class appears with the first click", async ({ page }) => {
  await page.goto("/");

  await expect(page.locator("button.btn").first()).toBeVisible();
  await expect(root(page)).not.toHaveClass(/\blive\b/);
  await page.getByRole("heading", { level: 1 }).click();
  await expect(root(page)).toHaveClass(/\blive\b/);
});
