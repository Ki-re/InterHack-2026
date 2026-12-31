// The real sign-in: what is sent and kept, and how a session ends.
import { expect, test, type Page, type Route } from "@playwright/test";

import { PASSWORD, account, mockApi } from "./support/api";
import { enterDemo } from "./support/session";
import {
  SESSION_KEY,
  chooseLanguage,
  fillLogin,
  findAlert,
  seedSession,
  sessionValue,
  signIn,
  signOut,
} from "./support/flows";

const stored = (page: Page) => page.evaluate((key) => localStorage.getItem(key), SESSION_KEY);
const store = (page: Page, value: string) =>
  page.evaluate(([key, session]) => localStorage.setItem(key, session), [SESSION_KEY, value] as const);
const storedToken = async (page: Page) => JSON.parse((await stored(page)) ?? "{}").token as string | undefined;
const chosenDelegate = (page: Page) => page.evaluate(() => sessionStorage.getItem("keepinibsa.delegate"));

/** A new history entry that the router follows, without a new document. */
const visit = (page: Page, url: string) =>
  page.evaluate((to) => {
    history.pushState({ usr: null, key: to, idx: history.state.idx + 1 }, "", to);
    dispatchEvent(new PopStateEvent("popstate", { state: history.state }));
  }, url);

/** Keeps the matching requests of the page unanswered; the test answers them later. */
async function hold(page: Page, url: string, wanted: (route: Route) => boolean = () => true) {
  const held: Route[] = [];
  await page.route(url, (route) => (wanted(route) ? void held.push(route) : route.fallback()));
  return held;
}

/** Signs out and waits for the landing page: the address changes before the session ends. */
async function leave(page: Page) {
  await signOut(page);
  await expect(page.getByRole("heading", { level: 1, name: /Cada clínica compra amb un ritme\./ })).toBeVisible();
}

const REFUSED = { status: 401, json: { detail: "Could not validate credentials." } };
const bar = (page: Page) => page.locator(".demo");
const clinic1 = (page: Page) => page.getByText("Clínica de prova 001");

for (const role of ["sales_delegate", "regional_manager"] as const) {
  test(`a ${role} signs in with address and password, and every later call carries that token`, async ({
    page,
    baseURL,
  }) => {
    const api = await mockApi(page, baseURL!);
    await page.goto("/login");
    await page.evaluate(() => sessionStorage.setItem("keepinibsa.delegate", "2"));
    const user = account(role);
    await fillLogin(page, `  ${user.email} `);

    await expect(page).toHaveURL(role === "regional_manager" ? /\/regional-dashboard$/ : /\/dashboard$/);
    await expect(bar(page)).toContainText("Sessió iniciada");
    await page.waitForLoadState("networkidle");
    expect(await chosenDelegate(page)).toBeNull();
    const session = JSON.parse((await stored(page))!);
    expect(session.user).toEqual(user);
    expect([session.token]).toEqual(api.tokens);

    const [first, ...later] = api.requests;
    expect([first.method, first.path, first.headers.authorization]).toEqual(["POST", "/auth/login", undefined]);
    expect(later.length).toBeGreaterThan(0);
    expect(later.map((r) => r.headers.authorization)).toEqual(later.map(() => `Bearer ${api.tokens[0]}`));
  });
}

test("a stored session sends its token with the very first request", async ({ page, baseURL }) => {
  const api = await mockApi(page, baseURL!);
  await seedSession(page, "sales_delegate");
  await page.goto("/dashboard");
  await expect(await findAlert(page, "Clínica de prova 001")).toBeVisible();
  await page.waitForLoadState("networkidle");

  expect(api.requests.map((r) => r.headers.authorization)).toEqual(
    api.requests.map(() => "Bearer test.sales_delegate.1.seeded"),
  );
});

const WRONG = "Correu o contrasenya incorrectes.";
const BUSY = "Massa intents. Espera un minut i torna-ho a provar.";
const DOWN = "El servidor no respon. Torna-ho a provar d’aquí a un moment.";

for (const [name, status, message] of [
  ["wrong credentials", 401, WRONG],
  ["a password the server does not take", 422, WRONG],
  ["too many attempts", 429, BUSY],
  ["a server error", 500, DOWN],
  ["sign-in switched off", 503, DOWN],
  ["no answer", 0, DOWN],
  ["a page instead of an answer", 200, DOWN],
  ["no token in the answer", { user: account("sales_delegate") }, DOWN],
  ["a blank token", { access_token: " ", user: account("sales_delegate") }, DOWN],
  ["no number for the user", { access_token: "t", user: { ...account("sales_delegate"), id: "1" } }, DOWN],
] as const) {
  test(`sign-in refused, ${name}: its own message, nothing kept`, async ({ page, baseURL }) => {
    await mockApi(page, baseURL!);
    await page.route("**/api/auth/login", (route) =>
      status === 0
        ? route.abort()
        : status === 200
          ? route.fulfill({ contentType: "text/html", body: "<p>Server words</p>" })
          : typeof status === "object"
            ? route.fulfill({ json: status })
            : route.fulfill({ status, json: { detail: "Server words" } }),
    );
    await page.goto("/login");
    await fillLogin(page, account("sales_delegate").email);

    await expect(page.getByRole("alert")).toHaveText(message);
    await expect(page.locator("#main")).not.toContainText("Server words");
    for (const field of ["#login-email", "#login-password"]) {
      await expect(page.locator(field)).toHaveAttribute("aria-describedby", "login-error");
      expect(await page.locator(field).getAttribute("aria-invalid")).toBe(message === WRONG ? "true" : null);
    }
    await expect(page).toHaveURL(/\/login$/);
    expect(await stored(page)).toBeNull();
    await expect(page.locator('button[type="submit"]')).toBeEnabled();
  });
}

for (const [status, code, message] of [
  [401, "ES", "Correo o contraseña incorrectos."],
  [401, "EN", "Wrong email or password."],
  [429, "ES", "Demasiados intentos. Espera un minuto y vuelve a intentarlo."],
  [429, "EN", "Too many attempts. Wait a minute and try again."],
  [500, "ES", "El servidor no responde. Vuelve a intentarlo en un momento."],
  [500, "EN", "The server did not answer. Try again in a moment."],
] as const) {
  test(`the message for a ${status} follows the language, ${code}`, async ({ page, baseURL }) => {
    await mockApi(page, baseURL!);
    await page.route("**/api/auth/login", (route) => route.fulfill({ status, json: { detail: "Server words" } }));
    await page.goto("/login");
    await chooseLanguage(page, code);
    await page.locator("#login-email").fill(account("sales_delegate").email);
    await page.locator("#login-password").fill(PASSWORD);
    await page.locator('button[type="submit"]').click();
    await expect(page.getByRole("alert")).toHaveText(message);
  });
}

const user = account("sales_delegate");
for (const [name, value] of [
  ["a mock token", JSON.stringify({ token: "mock-token-1", user })],
  ["text that is not JSON", "{"],
  ["no user", JSON.stringify({ token: "x" })],
  ["no token", JSON.stringify({ user })],
  ["a blank token", JSON.stringify({ token: " ", user })],
  ["no number for the user", JSON.stringify({ token: "x", user: { ...user, id: undefined } })],
  ["an unknown role", JSON.stringify({ token: "x", user: { ...user, role: "admin" } })],
] as const) {
  test(`a stored session with ${name} is dropped at start`, async ({ page, baseURL }) => {
    const api = await mockApi(page, baseURL!);
    await page.goto("/login");
    await store(page, value);
    await page.goto("/dashboard");

    await expect(page).toHaveURL(/\/demo$/);
    expect(await stored(page)).toBeNull();
    expect(api.requests).toEqual([]);
  });
}

test("a session the server no longer takes ends on the sign-in screen", async ({ page, baseURL }) => {
  await mockApi(page, baseURL!);
  await page.goto("/login");
  await store(page, sessionValue("sales_delegate", 1, "expired"));
  await page.goto("/dashboard");

  await expect(page).toHaveURL(/\/login$/);
  await expect(page.locator("#login-email")).toBeVisible();
  expect(await stored(page)).toBeNull();

  await fillLogin(page, user.email);
  await expect(await findAlert(page, "Clínica de prova 001")).toBeVisible();
});

test("after a new sign-in and sign-out, an ended session no longer leads to the sign-in screen", async ({
  page,
  baseURL,
}) => {
  await mockApi(page, baseURL!);
  await page.goto("/login");
  await store(page, sessionValue("sales_delegate", 1, "expired"));
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login$/);

  await fillLogin(page, user.email);
  await expect(page.locator(".hd .role")).toHaveText("Delegat de prova 1");
  await leave(page);
  await visit(page, "/dashboard"); // no new document: what the app remembers is still there

  await expect(page).toHaveURL(/\/demo$/);
});

test("403 is an ordinary error; a 401 in the middle of a session ends it", async ({ page, baseURL }) => {
  await mockApi(page, baseURL!);
  await page.clock.install();
  await seedSession(page, "regional_manager");
  await page.goto("/dashboard");
  await page.locator("#flt").click();
  await page.locator("#del").selectOption("2");
  await page.keyboard.press("Escape");
  expect(await chosenDelegate(page)).toBe("2");

  // the notices are asked for again every minute
  let status = 403;
  let polls = 0;
  await page.route("**/api/notifications*", (route) => {
    polls += 1;
    return route.fulfill({ status, json: { detail: "no" } });
  });
  await page.clock.fastForward(61_000);
  await expect.poll(() => polls).toBe(1);
  await expect(page).toHaveURL(/\/dashboard$/);
  expect(await storedToken(page)).toBeDefined();

  status = 401;
  await page.clock.fastForward(61_000);
  await expect(page).toHaveURL(/\/login$/);
  expect(await stored(page)).toBeNull();
  expect(await chosenDelegate(page)).toBeNull();
});

test("a refused session does not remove a newer one stored meanwhile", async ({ page, baseURL }) => {
  await mockApi(page, baseURL!);
  await seedSession(page, "sales_delegate");
  const held = await hold(page, "**/api/alerts*");
  await page.goto("/dashboard");
  await expect.poll(() => held.length).toBe(1);

  const newer = sessionValue("sales_delegate", 2, "newer");
  await store(page, newer); // no storage event in the tab that writes
  await held[0].fulfill(REFUSED);

  await expect(page).toHaveURL(/\/login$/);
  expect(await stored(page)).toBe(newer);
});

test("signing out removes its own stored session only", async ({ page, baseURL }) => {
  await mockApi(page, baseURL!);
  await seedSession(page, "sales_delegate");
  await page.goto("/dashboard");
  await expect(await findAlert(page, "Clínica de prova 001")).toBeVisible();

  const newer = sessionValue("sales_delegate", 2, "newer");
  await store(page, newer);
  await leave(page);

  expect(await stored(page)).toBe(newer);
});

for (const blocked of [false, true]) {
  test(`the session is gone at the click on exit, before the page changes${blocked ? ", without storage" : ""}`, async ({
    page,
    baseURL,
  }) => {
    const api = await mockApi(page, baseURL!);
    if (blocked) {
      await page.addInitScript(() => {
        const refuse = () => { throw new DOMException("blocked", "SecurityError"); };
        Object.defineProperty(window, "localStorage", { get: refuse });
      });
    }
    await page.clock.install();
    await signIn(page, "sales_delegate");
    await expect(await findAlert(page, "Clínica de prova 001")).toBeVisible();
    // the page change is asked for and never comes
    await page.evaluate(() => {
      history.pushState = () => {};
      document.startViewTransition = (() => {
        const never = new Promise<void>(() => {});
        return { ready: never, finished: never, updateCallbackDone: never, skipTransition() {} };
      }) as unknown as typeof document.startViewTransition;
    });
    const before = api.requests.length;
    await signOut(page);
    if (!blocked) expect(await stored(page)).toBeNull();
    await page.clock.fastForward(61_000); // the notices are asked for again every minute
    await page.waitForTimeout(300);
    expect(api.requests.slice(before).filter((r) => r.headers.authorization)).toEqual([]);
  });
}

for (const [name, after] of [
  ["signed in", null],
  ["signed in and out", (other: Page) => leave(other)],
] as const) {
  test(`a sign-in answered after another tab ${name} is not taken`, async ({ page, context, baseURL }) => {
    const api = await mockApi(page, baseURL!);
    const held = await hold(page, "**/api/auth/login");
    await page.goto("/login");
    await fillLogin(page, account("sales_delegate").email);
    await expect.poll(() => held.length).toBe(1);

    const other = await context.newPage();
    await other.goto("/login");
    await fillLogin(other, account("regional_manager").email);
    await expect(other).toHaveURL(/\/regional-dashboard$/);
    await expect(bar(other)).toContainText("Sessió iniciada");
    await after?.(other);
    await held[0].fallback();

    await expect(page.getByRole("alert")).toHaveText(/en una altra pestanya/);
    await expect(page).toHaveURL(/\/login$/);
    expect(await storedToken(page)).toBe(after ? undefined : api.tokens[0]);
    if (!after) await expect(bar(other)).toContainText("Sessió iniciada");

    await page.unroute("**/api/auth/login");
    await page.locator('button[type="submit"]').click(); // the visitor may still choose to
    await expect(page.locator(".hd .role")).toHaveText("Delegat de prova 1");
  });
}

test("a password of spaces is sent as typed; an empty one is not sent", async ({ page, baseURL }) => {
  await mockApi(page, baseURL!);
  const sent: unknown[] = [];
  await page.route("**/api/auth/login", (route) => {
    sent.push(route.request().postDataJSON().password);
    return route.fulfill(REFUSED);
  });
  await page.goto("/login");
  await fillLogin(page, user.email, "");
  await expect(page.locator("#login-password")).toHaveAttribute("aria-invalid", "true");
  expect(sent).toEqual([]);
  await fillLogin(page, user.email, " ".repeat(8));
  await expect(page.getByRole("alert")).toHaveText(WRONG);
  expect(sent).toEqual([" ".repeat(8)]);
});

test("the mock takes a token only to the letter", async ({ page, baseURL }) => {
  await mockApi(page, baseURL!);
  await page.goto("/login");
  const ask = (token: string, scheme = "Bearer ") =>
    page.evaluate((header) => fetch("/api/agents", { headers: { Authorization: header } }).then((r) => r.status), scheme + token);
  expect(await ask("test.sales_delegate.1.seeded")).toBe(200);
  expect(await ask("test.sales_delegate.1.seeded", "")).toBe(401);
  expect(await ask("test.sales_delegate.1.")).toBe(401);
  expect(await ask("test.sales_delegate.1.another")).toBe(401);
});

test("a late 401 of an old token does not end the next session", async ({ page, baseURL }) => {
  await mockApi(page, baseURL!);
  await seedSession(page, "sales_delegate");
  const held = await hold(page, "**/api/alerts*", (route) => route.request().url().endsWith("agent_id=1"));
  await page.goto("/dashboard");
  await expect.poll(() => held.length).toBe(1);

  await leave(page);
  await visit(page, "/login");
  await fillLogin(page, account("sales_delegate", 2).email);
  await expect(page.locator(".hd .role")).toHaveText("Delegat de prova 2");

  await held[0].fulfill(REFUSED);
  await page.waitForTimeout(500);
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.locator(".hd .role")).toHaveText("Delegat de prova 2");
  expect(await storedToken(page)).toContain("test.sales_delegate.2.");
});

test("a 401 that arrives while a demo is open leaves the demo on the screen", async ({ page, baseURL }) => {
  await mockApi(page, baseURL!);
  await seedSession(page, "sales_delegate");
  const held = await hold(page, "**/api/alerts*");
  await page.goto("/dashboard");
  await expect.poll(() => held.length).toBe(1);

  await visit(page, "/demo");
  await page.locator("#ro0 .btn").click();
  await expect(bar(page)).toContainText("Mode demo:");
  await held[0].fulfill(REFUSED);

  await expect.poll(() => stored(page)).toBeNull();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(bar(page)).toContainText("Mode demo:");
});

test("a wrong password keeps a running demo", async ({ page, baseURL }) => {
  await mockApi(page, baseURL!);
  await enterDemo(page, "delegate");
  await visit(page, "/login");
  await fillLogin(page, user.email, "not-the-password");

  await expect(page.getByRole("alert")).toHaveText(WRONG);
  expect(await page.evaluate(() => sessionStorage.getItem("keepinibsa.demo"))).toBe("delegate");
});

test("a sign-in answered after the visitor entered the demo changes nothing", async ({ page, baseURL }) => {
  await mockApi(page, baseURL!);
  const held = await hold(page, "**/api/auth/login");
  await page.goto("/login");
  await fillLogin(page, user.email);
  await expect.poll(() => held.length).toBe(1);

  await page.locator('a[href="/demo"]').click();
  await page.locator("#ro0 .btn").click();
  await expect(bar(page)).toContainText("Mode demo:");
  await held[0].fallback().catch(() => {}); // the page may have given the request up
  await page.waitForTimeout(500);

  expect(await stored(page)).toBeNull();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(bar(page)).toContainText("Mode demo:");
});

test("a second account on the same page sees nothing of the first", async ({ page, baseURL }) => {
  const api = await mockApi(page, baseURL!);
  await signIn(page, "sales_delegate");
  await expect(await findAlert(page, "Clínica de prova 001")).toBeVisible();
  await leave(page);

  const held = await hold(page, "**/api/agents");
  const before = api.requests.length;
  await visit(page, "/login");
  await fillLogin(page, account("sales_delegate", 2).email);
  await expect.poll(() => held.length).toBe(1);

  await expect(page.locator("#main .sk").first()).toBeVisible();
  await expect(page.locator("body")).not.toContainText("Delegat de prova 1");
  await expect(clinic1(page)).toHaveCount(0);

  await held[0].fallback();
  await expect(page.locator(".hd .role")).toHaveText("Delegat de prova 2");
  await expect(clinic1(page)).toHaveCount(0);
  await page.waitForLoadState("networkidle");
  expect(api.requests.slice(before).filter((r) => r.path.includes("agent_id=1"))).toEqual([]);
});

for (const [name, change] of [
  ["signs out", (other: Page) => signOut(other)],
  ["holds another account", (other: Page) => store(other, sessionValue("sales_delegate", 2, "other"))],
  ["is wiped", (other: Page) => other.evaluate(() => localStorage.clear())],
] as const) {
  test(`a tab drops its session when another tab ${name}`, async ({ page, context, baseURL }) => {
    await mockApi(page, baseURL!);
    await page.clock.install();
    await signIn(page, "sales_delegate");
    await expect(page.locator(".hd .role")).toHaveText("Delegat de prova 1");

    // an answer of this session that is still on its way
    const held = await hold(page, "**/api/notifications*");
    await page.clock.fastForward(61_000);
    await expect.poll(() => held.length).toBe(1);
    const sent: string[] = [];
    page.on("request", (request) => {
      if (request.url().includes("/api/")) sent.push(request.url());
    });

    const other = await context.newPage();
    await other.goto("/dashboard");
    await expect(other.locator(".hd .role")).toHaveText("Delegat de prova 1");
    await other.evaluate(() => localStorage.setItem("app_lang", "ca")); // another key: nothing happens
    await expect(page.locator(".hd .role")).toHaveText("Delegat de prova 1");
    await change(other);

    await expect(page).toHaveURL(/\/login$/);
    await expect(bar(page)).toHaveCount(0);
    await held[0].fallback();
    await page.clock.fastForward(61_000);
    await page.waitForTimeout(500);
    await expect(page.locator("body")).not.toContainText("Delegat de prova 1");
    await expect(clinic1(page)).toHaveCount(0);
    expect(sent).toEqual([]);
  });
}
