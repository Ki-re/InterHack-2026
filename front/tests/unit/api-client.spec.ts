import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { expect, test } from "@playwright/test";

import { resolveApiBaseUrl } from "@/api/client";

test("resolveApiBaseUrl handles empty, unset, and explicit values in dev and prod", () => {
  expect(resolveApiBaseUrl(undefined, true)).toBe("/api");
  expect(resolveApiBaseUrl("", true)).toBe("/api");
  expect(resolveApiBaseUrl("   ", true)).toBe("/api");

  expect(resolveApiBaseUrl(undefined, false)).toBe("http://localhost:8000");
  expect(resolveApiBaseUrl("", false)).toBe("http://localhost:8000");
  expect(resolveApiBaseUrl("   ", false)).toBe("http://localhost:8000");

  expect(resolveApiBaseUrl("https://api.example.com/", true)).toBe("https://api.example.com");
  expect(resolveApiBaseUrl("http://localhost:9000/", false)).toBe("http://localhost:9000");
});

test("production build with empty VITE_API_URL requests /api/agents", async ({ page }) => {
  const outDir = mkdtempSync(join(tmpdir(), "inibsa-empty-api-"));
  try {
    execFileSync("node", ["node_modules/vite/bin/vite.js", "build", "--outDir", outDir], {
      cwd: process.cwd(),
      env: { ...process.env, VITE_API_URL: "" },
      stdio: "pipe",
    });
    const assetsDir = join(outDir, "assets");
    const bundle = readdirSync(assetsDir)
      .filter((f) => f.endsWith(".js"))
      .map((f) => readFileSync(join(assetsDir, f), "utf8"))
      .join("\n");
    expect(bundle).not.toContain('""/agents');

    const requested: string[] = [];
    const previewHtml = readFileSync(join(outDir, "index.html"), "utf8");
    const jsFile = readdirSync(assetsDir).find((f) => f.startsWith("index-") && f.endsWith(".js"))!;
    const jsCode = readFileSync(join(assetsDir, jsFile), "utf8");

    await page.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === "/login" || url.pathname === "/") {
        return route.fulfill({ status: 200, contentType: "text/html", body: previewHtml });
      }
      if (url.pathname === `/assets/${jsFile}`) {
        return route.fulfill({ status: 200, contentType: "application/javascript", body: jsCode });
      }
      if (url.pathname.startsWith("/api/") || url.pathname === "/agents") {
        requested.push(url.pathname);
        if (url.pathname.endsWith("/auth/login")) {
          return route.fulfill({
            json: { access_token: "t", token_type: "bearer", user: { id: 1, email: "a@b.c", role: "sales_delegate", full_name: "A" } },
          });
        }
        if (url.pathname.endsWith("/agents")) return route.fulfill({ json: [] });
        return route.fulfill({ json: [] });
      }
      return route.fulfill({ status: 200, body: "" });
    });

    await page.goto("http://empty-api.test/login");
    await page.locator('label:has(input[value="sales_delegate"])').click();
    await page.locator('input[type="submit"], button[type="submit"]').click();
    await expect.poll(() => requested).toContain("/api/agents");
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }
});
