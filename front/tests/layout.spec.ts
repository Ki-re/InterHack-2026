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

for (const lang of ["ca", "es", "en"] as const) {
  test(`layout smoke: landing hero at 390px keeps delay labels separate under WCAG 1.4.12 spacing (${lang})`, async ({
    page,
    baseURL,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const { api, pageErrors } = await openState(page, baseURL!, "landing", lang);
    // Without the extra spacing the label keeps the two lines of the design.
    const lines = await page.locator(".s1 .ln .r .u").evaluate((label) => {
      const range = document.createRange();
      range.selectNodeContents(label);
      return new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size;
    });
    expect(lines).toBeLessThanOrEqual(2);
    await page.addStyleTag({
      content: "*{line-height:1.5!important;letter-spacing:.12em!important;word-spacing:.16em!important}p{margin-bottom:2em!important}",
    });
    const rects = await page.evaluate(() => {
      const segs = [...document.querySelectorAll(".s1 .ln .sg")];
      const mid = segs[segs.length - 2]?.querySelector(".u")?.getBoundingClientRect();
      const late = document.querySelector(".s1 .ln .r .u")?.getBoundingClientRect();
      return mid && late
        ? {
            mid: { left: mid.left, right: mid.right, top: mid.top, bottom: mid.bottom },
            late: { left: late.left, right: late.right, top: late.top, bottom: late.bottom },
          }
        : null;
    });
    expect(rects).not.toBeNull();
    const horizGap = rects!.late.left - rects!.mid.right;
    const vertGap = Math.max(rects!.mid.top - rects!.late.bottom, rects!.late.top - rects!.mid.bottom);
    expect(horizGap >= 2 || vertGap >= 2, `hero labels touch at 390px (${lang}): ${JSON.stringify(rects)}`).toBe(true);
    await checkLayout(page, baseURL!, { api, pageErrors, allowApi: false });
  });
}
