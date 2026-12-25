// A request that fails: the first load shows the error with a way back, a later refresh changes
// nothing. Read on the placeholder screens, through the branch's preview switch.
import { expect, test, type Page } from "@playwright/test";

import { mockApi } from "./support/api";
import { seedSession, type Role } from "./support/flows";

const screens: { role: Role; path: string; data: string; ready: string }[] = [
  { role: "sales_delegate", path: "/assistant", data: "/alerts?agent_id=1", ready: "ready 82" },
  { role: "regional_manager", path: "/regional-dashboard", data: "/regional-dashboard", ready: "ready 11" },
];

async function open(page: Page, role: Role, path: string) {
  await seedSession(page, role);
  await page.addInitScript(() => sessionStorage.setItem("keepinibsa.preview", "1"));
  await page.goto(path);
}

for (const { role, path, data, ready } of screens) {
  test(`${role}: a refresh that fails keeps what is on screen`, async ({ page, baseURL }) => {
    const api = await mockApi(page, baseURL!);
    const asked = () => api.requests.filter((r) => r.path === data).length;
    const answered = () => page.waitForResponse((r) => r.url().endsWith(`/api${data}`));
    await page.clock.install();
    await open(page, role, path);
    await expect(page.locator("#state")).toHaveText(ready);
    expect(asked()).toBe(1);

    api.mode = "error";
    await page.clock.fastForward(70_000); // past the data's stale time
    const refresh = answered();
    await page.context().setOffline(true);
    await page.context().setOffline(false); // reconnecting asks again
    await (await refresh).finished();
    const retry = answered();
    await page.clock.fastForward(5_000); // the one retry
    await (await retry).finished();
    expect(asked()).toBe(3);
    await page.clock.runFor(1_000); // the page takes the failure in

    await expect(page.locator("#state")).toHaveText(ready);
  });

  test(`${role}: a first load that fails can be tried again`, async ({ page, baseURL }) => {
    const api = await mockApi(page, baseURL!);
    api.mode = "error";
    await open(page, role, path);
    await expect(page.locator(".state h2")).toBeVisible();

    api.mode = "ok";
    await page.locator(".state button").click();
    await expect(page.locator("#state")).toHaveText(ready);
  });
}
