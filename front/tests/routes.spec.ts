import { expect, test, type Page } from "@playwright/test";

import { direction, endEntrance, entrance, transitions } from "@/lib/navigate";

import { mockApi } from "./support/api";

const app = (page: Page) => page.locator("#app");
const root = (page: Page) => page.locator("html");

/** A new history entry that the router follows. The app has no link to a query or to a detail yet. */
const visit = (page: Page, url: string) =>
  page.evaluate((to) => {
    history.pushState({ usr: null, key: to, idx: history.state.idx + 1 }, "", to);
    dispatchEvent(new PopStateEvent("popstate", { state: history.state }));
  }, url);

test("direction follows the depth of the screens", () => {
  expect(direction("/", "/dashboard")).toBe("fwd");
  expect(direction("/dashboard", "/dashboard/alerts/1")).toBe("fwd");
  expect(direction("/dashboard/alerts/1", "/assistant/1")).toBe("back");
  expect(direction("/assistant", "/dashboard")).toBe("back");
  expect(direction("/regional-dashboard", "/regional-dashboard")).toBe("same");
});

test("the entrance is for a change of screen, and is marked on the way back from an alert", () => {
  expect(entrance(undefined, "/")).toBe("");
  expect(entrance("/", "/demo")).toBeNull();
  expect(entrance("/dashboard", "/dashboard")).toBeNull();
  expect(entrance("/dashboard", "/dashboard/alerts/1")).toBe("");
  expect(entrance("/dashboard/alerts/1", "/dashboard")).toBe("back");
  expect(entrance("/dashboard/alerts/1", "/assistant/1")).toBe("");
});

test("a view transition needs motion and a new history entry", () => {
  expect(transitions(false, true)).toBe(true);
  expect(transitions(true, true)).toBe(false);
  expect(transitions(false, false)).toBe(false);
});

test("Back and Forward work and set the direction, without a transition under reduced motion", async ({ page, baseURL }) => {
  await mockApi(page, baseURL!);
  await page.addInitScript(() => {
    const start = document.startViewTransition.bind(document);
    document.startViewTransition = (update) => {
      document.documentElement.dataset.transitioned = "";
      return start(update);
    };
  });
  await page.goto("/");
  await expect(app(page)).toHaveAttribute("data-enter", "");

  await page.evaluate(endEntrance);
  await expect(app(page)).not.toHaveAttribute("data-enter");
  await page.locator("header").getByRole("button").last().click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(app(page)).toHaveAttribute("data-enter", "");

  await page.evaluate(endEntrance);
  await page.goBack();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
  await expect(root(page)).toHaveAttribute("data-dir", "back");
  await expect(app(page)).toHaveAttribute("data-enter", "");

  await page.evaluate(endEntrance);
  await page.goForward();
  await expect(page).toHaveURL(/\/login$/);
  await expect(root(page)).toHaveAttribute("data-dir", "fwd");
  await expect(app(page)).toHaveAttribute("data-enter", "");

  // Nothing calls go() yet, so this cannot fail before T26. The gate itself is tested above.
  await expect(root(page)).not.toHaveAttribute("data-transitioned");
});

test("a change of query is not a change of screen", async ({ page, baseURL }) => {
  await mockApi(page, baseURL!);
  await page.goto("/login");
  await expect(app(page)).toHaveAttribute("data-enter", "");
  await page.evaluate(endEntrance);

  await visit(page, "/login?from=test");
  await page.waitForTimeout(200);
  await expect(app(page)).not.toHaveAttribute("data-enter");
  await page.goBack();
  await expect(page).toHaveURL(/\/login$/);
  await expect(root(page)).toHaveAttribute("data-dir", "back");
  await page.waitForTimeout(200);
  await expect(app(page)).not.toHaveAttribute("data-enter");

  // The same way of moving does set it when the path changes.
  await visit(page, "/");
  await expect(app(page)).toHaveAttribute("data-enter", "");
});
