import { expect, test } from "@playwright/test";

import { checkLayout } from "./support/layout";
import {
  APP_ADDRESSES,
  SMOKE_SIZES,
  SMOKE_STATES,
  openState,
  parseSize,
  type Lang,
} from "./support/states";

const SMOKE_LANGS: readonly Lang[] = ["ca", "es"];

test.describe.configure({ mode: "parallel" });

for (const stateName of SMOKE_STATES) {
  for (const size of SMOKE_SIZES) {
    for (const lang of SMOKE_LANGS) {
      test(`layout smoke: ${stateName} (${size}, ${lang})`, async ({ page, baseURL }) => {
        await page.setViewportSize(parseSize(size));
        const { state, api, pageErrors } = await openState(page, baseURL!, stateName, lang);
        await checkLayout(page, baseURL!, { api, pageErrors, allowApi: Boolean(state.api) });
      });
    }
  }
}

test("layout smoke: signed-in AI answer renders plain text cleanly", async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const { api, pageErrors } = await openState(
    page,
    baseURL!,
    {
      name: "signed-in-ai",
      path: "/assistant/201",
      role: "",
      api: "ok",
      fromCompare: false,
    },
    "ca",
  );
  await page.locator(".sug .btn").first().click();
  await page.locator("#ain").fill("Quant val?");
  await page.keyboard.press("Enter");
  await expect(page.locator(".msg").last()).toBeVisible();
  await checkLayout(page, baseURL!, { api, pageErrors, allowApi: true });
  expect(api.requests.every((r) => r.method === "GET")).toBe(true);
});

for (const address of APP_ADDRESSES) {
  test(`address check: ${address}`, async ({ page, baseURL }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const role = address.startsWith("/regional-dashboard")
      ? "regional"
      : address.startsWith("/dashboard") || address.startsWith("/assistant")
        ? "delegate"
        : "";
    const { api, pageErrors } = await openState(
      page,
      baseURL!,
      { name: `addr:${address}`, path: address, role, fromCompare: false },
      "ca",
    );
    await checkLayout(page, baseURL!, { api, pageErrors, allowApi: false });
  });
}
