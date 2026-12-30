import { readFileSync } from "node:fs";

import { expect, test } from "@playwright/test";

import { account, mockApi } from "./support/api";
import { fillLogin } from "./support/flows";

const NGINX_CONF = readFileSync(new URL("../nginx.conf", import.meta.url), "utf8");

const EXPECTED_HEADERS = [
  'add_header Cache-Control "no-cache" always;',
  'add_header Content-Security-Policy "default-src \'self\'; script-src \'self\'; style-src \'self\'; img-src \'self\' data:; font-src \'self\'; connect-src \'self\'; media-src \'self\' blob:; object-src \'none\'; base-uri \'self\'; form-action \'self\'; frame-ancestors \'none\'" always;',
  'add_header X-Content-Type-Options "nosniff" always;',
  'add_header Referrer-Policy "strict-origin-when-cross-origin" always;',
  'add_header X-Frame-Options "DENY" always;',
] as const;

function extractLocationBlock(config: string, pattern: RegExp): string {
  const match = pattern.exec(config);
  if (!match || match.index === undefined) throw new Error(`Missing block ${pattern}`);
  const start = config.indexOf("{", match.index);
  let depth = 0;
  for (let i = start; i < config.length; i++) {
    if (config[i] === "{") depth++;
    else if (config[i] === "}") {
      depth--;
      if (depth === 0) return config.slice(start + 1, i);
    }
  }
  throw new Error(`Unclosed block ${pattern}`);
}

function readCspFromNginx(): string {
  const locRoot = extractLocationBlock(NGINX_CONF, /location\s+\/\s*\{/);
  const match = /add_header\s+Content-Security-Policy\s+"([^"]+)"\s+always;/.exec(locRoot);
  if (!match) throw new Error("Content-Security-Policy header not found in nginx.conf");
  return match[1];
}

test("front/nginx.conf configures required security and cache headers", () => {
  const locRoot = extractLocationBlock(NGINX_CONF, /location\s+\/\s*\{/);
  for (const line of EXPECTED_HEADERS) {
    expect(locRoot).toContain(line);
  }

  const locAssets = extractLocationBlock(NGINX_CONF, /location\s+~\*\s+\\\.\(/);
  expect(locAssets).toContain('add_header Cache-Control "public, immutable";');
  expect(locAssets).toContain('add_header X-Content-Type-Options "nosniff" always;');
});

test("CSP from front/nginx.conf causes zero violations or errors across landing, chooser, demos, drawer, recorder, and login", async ({
  page,
  baseURL,
}) => {
  const csp = readCspFromNginx();
  const origin = new URL(baseURL!).origin;
  const cspViolations: string[] = [];
  const pageErrors: string[] = [];

  await page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (event) => {
      (window as unknown as { __csp: string[] }).__csp ??= [];
      (window as unknown as { __csp: string[] }).__csp.push(
        `${event.violatedDirective}:${event.blockedURI || event.sample}`,
      );
    });
  });

  page.on("pageerror", (err) => pageErrors.push(err.message));
  await mockApi(page, baseURL!);

  await page.route("**/*", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin !== origin) return route.abort();
    if (req.resourceType() === "document") {
      const response = await route.fetch();
      return route.fulfill({
        response,
        headers: {
          ...response.headers(),
          "content-security-policy": csp,
          "x-content-type-options": "nosniff",
          "referrer-policy": "strict-origin-when-cross-origin",
        },
      });
    }
    return route.fallback(); // to the mock of the API, then to the server
  });

  const collectViolations = async () => {
    const found = await page.evaluate(() => (window as unknown as { __csp?: string[] }).__csp ?? []);
    cspViolations.push(...found);
  };

  // Landing + sections + Team + Chooser
  await page.goto("/");
  await page.locator("#s3").scrollIntoViewIfNeeded();
  await page.locator("#md1").click();
  await page.locator("#s4").scrollIntoViewIfNeeded();
  await page.locator("#tm1").click();
  await page.locator("#eroles").click();
  await expect(page.locator("#roles")).toHaveClass(/\bopen\b/);

  // Delegate demo: list, alert detail, action drawer, voice recorder flow, AI chat
  await page.locator("#ro0 .btn").click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.locator("#flt").click();
  await page.keyboard.press("Escape");
  await page.locator("#c1").click();
  await expect(page).toHaveURL(/\/dashboard\/alerts\/1$/);
  await page.locator("#b-act").click();
  await page.locator('#dr [data-rec="note"]').click();
  await page.locator("#recstop").click();
  await page.locator("#px").click();
  await page.locator("#b-ai").click();
  await page.locator("#dmic").click();
  await page.locator("#recstop").click();
  await page.locator("#px").click();

  // Regional demo: map, drill, table, clinics
  await page.locator(".demo button").click();
  await expect(page).toHaveURL(/\/$/);
  await page.locator("#hroles").click();
  await page.locator("#ro1 .btn").click();
  await page.locator("#cam").waitFor();
  await page.locator(".rl button", { hasText: "Est" }).click();
  await page.locator("#vw-table").click();
  await page.locator("#vw-clinics").click();
  await page.locator(".demo button").click();
  await collectViolations();

  // Login screen (validation error + sign in -> leave)
  await page.goto("/login");
  await page.getByLabel(/Contrasenya/).fill("");
  await page.locator('button[type="submit"]').click();
  await expect(page.getByRole("alert")).toBeVisible();
  await fillLogin(page, account("regional_manager").email);
  await expect(page).toHaveURL(/\/regional-dashboard$/);
  await collectViolations();

  expect(cspViolations).toEqual([]);
  expect(pageErrors).toEqual([]);
});

if (process.env.APP_URL) {
  test("live stack serves security headers, non-cached HTML, immutable assets, and working /docs", async ({
    request,
    page,
  }) => {
    const appUrl = process.env.APP_URL!.replace(/\/$/, "");
    const csp = readCspFromNginx();

    for (const path of ["/", "/dashboard"]) {
      const res = await request.get(`${appUrl}${path}`);
      expect(res.status()).toBe(200);
      const headers = res.headers();
      expect(headers["cache-control"]).toBe("no-cache");
      expect(headers["content-security-policy"]).toBe(csp);
      expect(headers["x-content-type-options"]).toBe("nosniff");
      expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
      expect(headers["x-frame-options"]).toBe("DENY");
    }

    const html = await (await request.get(`${appUrl}/`)).text();
    const asset = /\/assets\/[^"']+\.(?:js|css)/.exec(html)?.[0];
    expect(asset).toBeTruthy();
    const assetRes = await request.get(`${appUrl}${asset}`);
    expect(assetRes.status()).toBe(200);
    expect(assetRes.headers()["cache-control"]).toContain("immutable");
    expect(assetRes.headers()["x-content-type-options"]).toBe("nosniff");

    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    await page.goto(`${appUrl}/`);
    expect(consoleErrors).toEqual([]);

    const docsRes = await request.get(`${appUrl}/docs`);
    expect(docsRes.status()).toBe(200);
  });
}
