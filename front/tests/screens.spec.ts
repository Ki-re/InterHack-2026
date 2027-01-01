import { mkdirSync } from "node:fs";
import { join } from "node:path";

import { test } from "@playwright/test";

import { SMOKE_SIZES, STATES, openState, parseSize } from "./support/states";

if (process.env.SCREENS === "1") {
  const outDir = join(process.cwd(), "node_modules/.screens");
  mkdirSync(outDir, { recursive: true });

  for (const state of STATES) {
    for (const size of SMOKE_SIZES) {
      test(`screen: ${state.name} (${size})`, async ({ page, baseURL }) => {
        await page.setViewportSize(parseSize(size));
        await openState(page, baseURL!, state, "ca");
        await page.screenshot({ path: join(outDir, `${state.name}-${size}.png`) });
      });
    }
  }
}
