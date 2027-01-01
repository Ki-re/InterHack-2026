import { defineConfig } from "@playwright/test";

const own = !process.env.APP_URL;
const vite = "node node_modules/vite/bin/vite.js";

export default defineConfig({
  testDir: "tests",
  tsconfig: "./tsconfig.app.json",
  workers: 2,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: "list",
  outputDir: "node_modules/.e2e-results",
  use: {
    baseURL: process.env.APP_URL ?? "http://127.0.0.1:4411",
    locale: "ca-ES",
    timezoneId: "Europe/Madrid",
    contextOptions: { reducedMotion: "reduce" },
  },
  webServer: own
    ? {
        command: `${vite} build --outDir node_modules/.e2e && ${vite} preview --outDir node_modules/.e2e --host 127.0.0.1 --port 4411 --strictPort`,
        url: "http://127.0.0.1:4411",
        timeout: 240_000,
        reuseExistingServer: false,
        env: { VITE_API_URL: "http://127.0.0.1:4411/api" },
      }
    : undefined,
});
