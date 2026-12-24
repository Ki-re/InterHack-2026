import { expect, test } from "@playwright/test";

import { cn } from "@/lib/utils";

test("the production build opens the landing page without errors", async ({ page, baseURL }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  // Tests never leave this machine: the landing page loads pictures from GitHub.
  await page.route((url) => url.origin !== new URL(baseURL!).origin, (route) => route.abort());

  await page.goto("/");

  await expect(page).toHaveTitle("KeepInibsa");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(errors).toEqual([]);
});

// Unit tests use the same runner and never ask for `page`.
test("unit tests resolve the @/ alias", () => {
  expect(cn("p-2", false, "p-4")).toBe("p-4");
});
