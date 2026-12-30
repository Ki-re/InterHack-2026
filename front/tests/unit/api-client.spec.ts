import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { expect, test } from "@playwright/test";

import { API_BASE_URL, apiRequest, resolveApiBaseUrl, takesBearer } from "@/api/client";
import { setAuthToken } from "@/auth/token";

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

/** The Authorization header that each address gets from the client while a session is held. */
async function sentTo(...paths: string[]) {
  const real = globalThis.fetch;
  const sent: (string | null)[] = [];
  globalThis.fetch = async (_url, init) => {
    sent.push(new Headers(init?.headers).get("authorization"));
    return new Response("{}", { headers: { "content-type": "application/json" } });
  };
  setAuthToken("held");
  try {
    for (const path of paths) await apiRequest(path);
  } finally {
    setAuthToken(null);
    globalThis.fetch = real;
  }
  return sent;
}

test("the cross-origin development API gets the bearer, except on sign-in", async () => {
  expect(API_BASE_URL).toBe("http://localhost:8000");
  expect(await sentTo("/agents", "alerts?agent_id=1", "http://localhost:8000/agents")).toEqual(
    Array(3).fill("Bearer held"),
  );
  expect(await sentTo("/auth/login")).toEqual([null]);
});

test("another address gets no bearer", async () => {
  expect(
    await sentTo("http://other.example.test/agents", "http://localhost:8000.example.test/agents", "http://localhost:8001/agents"),
  ).toEqual([null, null, null]);
});

test("the bearer follows the resolved address, with the relative base of production", () => {
  const page = "https://keepinibsa.example.test/dashboard";
  const takes = (url: string) => takesBearer(url, "/api", page);
  for (const url of ["/api/agents", "https://keepinibsa.example.test/api/agents"]) expect(takes(url), url).toBe(true);
  for (const url of [
    "/api/../other",
    "/api/%2e%2e/other",
    "/apis/agents",
    "https://other.example.test/api/agents",
    "//other.example.test/api/agents",
    "/api/auth/login",
    "/api/auth/login?next=1",
    "/api/x/../auth/login",
  ])
    expect(takes(url), url).toBe(false);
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
            json: { access_token: "t", token_type: "bearer", user: { id: 1, email: "a@example.test", role: "sales_delegate", name: "A" } },
          });
        }
        if (url.pathname.endsWith("/agents")) return route.fulfill({ json: [] });
        return route.fulfill({ json: [] });
      }
      return route.fulfill({ status: 200, body: "" });
    });

    await page.goto("http://empty-api.test/login");
    await page.locator("#login-email").fill("a@example.test");
    await page.locator("#login-password").fill(crypto.randomUUID());
    await page.locator('button[type="submit"]').click();
    await expect.poll(() => requested).toEqual(expect.arrayContaining(["/api/auth/login", "/api/agents"]));
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }
});
