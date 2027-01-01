import { expect, test } from "@playwright/test";

import { cn } from "@/lib/utils";

import { blockOutside } from "./support/api";

test("the production build opens the landing page without errors", async ({ page, baseURL }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  // The landing page loads pictures from GitHub.
  await blockOutside(page, baseURL!);

  await page.goto("/");

  await expect(page).toHaveTitle("KeepInibsa");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(errors).toEqual([]);
});

// Unit tests use the same runner and never ask for `page`.
test("unit tests resolve the @/ alias", () => {
  expect(cn("p-2", false, "p-4")).toBe("p-4");
});
