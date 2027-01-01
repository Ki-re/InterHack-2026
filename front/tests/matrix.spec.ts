import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { checkLayout } from "./support/layout";
import { COMPARE_STATE_COUNT, LANGS, MATRIX_SIZES, STATES, openState, parseSize } from "./support/states";

const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];
const AXE_SIZES = ["1440x900", "360x740"] as const;

test.describe.configure({ mode: "parallel" });

test("states include all 85 from compare.cjs plus login states", { tag: "@matrix" }, () => {
  const fromCompare = STATES.filter((state) => state.fromCompare);
  const extra = STATES.filter((state) => !state.fromCompare);
  expect(fromCompare).toHaveLength(COMPARE_STATE_COUNT);
  expect(extra.map((s) => s.name)).toEqual(["login", "login-error"]);
  expect(STATES).toHaveLength(COMPARE_STATE_COUNT + 2);
});

for (const state of STATES) {
  for (const size of MATRIX_SIZES) {
    for (const lang of LANGS) {
      test(
        `matrix layout: ${state.name} (${size}, ${lang})`,
        { tag: "@matrix" },
        async ({ page, baseURL }) => {
          await page.setViewportSize(parseSize(size));
          const { api, pageErrors } = await openState(page, baseURL!, state, lang);
          await checkLayout(page, baseURL!, { api, pageErrors, allowApi: Boolean(state.api) });
        },
      );
    }
  }

  for (const size of AXE_SIZES) {
    test(
      `matrix axe: ${state.name} (${size}, ca)`,
      { tag: "@matrix" },
      async ({ page, baseURL }) => {
        await page.setViewportSize(parseSize(size));
        await openState(page, baseURL!, state, "ca");
        const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
        expect(results.violations).toEqual([]);
      },
    );
  }
}
