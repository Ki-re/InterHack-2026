import { expect, type Page } from "@playwright/test";

import { mockApi, type ApiMock } from "./api";
import { SESSION_KEY, sessionValue } from "./flows";

export type DemoRole = "" | "delegate" | "regional";
export type ApiMode = "ok" | "loading" | "empty" | "error";
export type Lang = "ca" | "es" | "en";

export type AppState = {
  name: string;
  path: string;
  role: DemoRole;
  api?: ApiMode;
  fromCompare: boolean;
  act?: (page: Page) => Promise<void>;
};

export const COMPARE_STATE_COUNT = 85;
export const MATRIX_SIZES = ["1440x900", "1366x650", "768x1024", "390x844", "360x740", "844x390"] as const;
export const SMOKE_SIZES = ["1440x900", "360x740"] as const;
export const LANGS: readonly Lang[] = ["ca", "es", "en"];

export const SMOKE_STATES = [
  "landing",
  "roles",
  "login",
  "login-error",
  "dashboard",
  "filters",
  "alert",
  "act",
  "dismiss",
  "ai",
  "regional",
  "table",
  "clinics",
] as const;

export const APP_ADDRESSES = [
  "/",
  "/#how",
  "/#models",
  "/#team",
  "/demo",
  "/login",
  "/dashboard",
  "/dashboard/alerts/1",
  "/assistant",
  "/assistant/1",
  "/regional-dashboard",
  "/regional-dashboard/table",
  "/regional-dashboard/clinics",
] as const;

const clickAll = (...selectors: string[]) => async (page: Page) => {
  for (const selector of selectors) await page.locator(selector).first().click();
};

const seq = (...steps: Array<(page: Page) => Promise<void>>) => async (page: Page) => {
  for (const step of steps) await step(page);
};

const fill = (selector: string, value: string) => (page: Page) => page.locator(selector).fill(value);
const pick = (selector: string, value: string) => (page: Page) => page.locator(selector).selectOption(value).then(() => {});
const key = (k: string) => (page: Page) => page.keyboard.press(k);
const wait = (ms: number) => (page: Page) => page.waitForTimeout(ms);

const NOTE = '[data-rec="note"],[data-act="rec"][data-p="n"]';

const s = (
  name: string,
  path: string,
  role: DemoRole = "",
  act?: (page: Page) => Promise<void>,
  extra?: { api?: ApiMode; fromCompare?: boolean },
): AppState => ({
  name,
  path,
  role,
  act,
  api: extra?.api,
  fromCompare: extra?.fromCompare ?? true,
});

const dash = (name: string, act?: (page: Page) => Promise<void>) => s(name, "/dashboard", "delegate", act);
const alertState = (name: string, act?: (page: Page) => Promise<void>) =>
  s(name, "/dashboard/alerts/1", "delegate", act);
const chatState = (name: string, act?: (page: Page) => Promise<void>) => s(name, "/assistant/1", "delegate", act);
const reg = (name: string, act?: (page: Page) => Promise<void>) => s(name, "/regional-dashboard", "regional", act);
const rreg = (name: string, act?: (page: Page) => Promise<void>) =>
  s(name, "/regional-dashboard?region=south", "regional", act);
const drill = (name: string, act?: (page: Page) => Promise<void>) =>
  s(name, "/regional-dashboard?region=south&manager=south-a&delegate=12", "regional", act);
const tab = (name: string, act?: (page: Page) => Promise<void>) =>
  s(name, "/regional-dashboard/table", "regional", act);
const tdrill = (name: string, act?: (page: Page) => Promise<void>) =>
  s(name, "/regional-dashboard/table?region=south&manager=south-a&delegate=12", "regional", act);
const cli = (name: string, act?: (page: Page) => Promise<void>) =>
  s(name, "/regional-dashboard/clinics", "regional", act);

/** All 85 states from T/compare.cjs plus the two login states (`login`, `login-error`). */
export const STATES: readonly AppState[] = [
  s("landing", "/"),
  s("landing-2", "/#how"),
  s("landing-3", "/#models"),
  s("landing-4", "/#team"),
  s("roles", "/demo"),
  s("step-1", "/#how", "", clickAll(".steps li:nth-child(1) button")),
  s("step-2", "/#how", "", clickAll(".steps li:nth-child(2) button")),
  s("model-2", "/#models", "", clickAll(".qs li:nth-child(2) button")),
  s("model-3", "/#models", "", clickAll(".qs li:nth-child(3) button")),
  s("member-2", "/#team", "", clickAll(".tb button:nth-child(2)")),
  s("member-3", "/#team", "", clickAll(".tb button:nth-child(3)")),

  dash("dashboard"),
  dash("filters", clickAll("#flt")),
  dash("tab-rest", clickAll("#t-rest")),
  dash("tab-attended", clickAll("#t-attended")),
  dash("tab-dismissed", clickAll("#t-dismissed")),
  dash("tab-empty", seq(clickAll("#flt"), pick("#del", "2"), key("Escape"))),
  dash("nomatch", seq(clickAll("#flt"), fill("#q", "zzz"), key("Escape"))),
  dash("filtered", seq(clickAll("#flt"), fill("#q", "001"), key("Escape"))),
  dash("delegate-new", seq(clickAll("#flt"), pick("#del", "new"), key("Escape"))),
  dash("more", clickAll("#more summary")),

  alertState("alert"),
  dash("alert-due", clickAll("#t-rest", "#c5")),
  dash("alert-attended", clickAll("#t-attended", "#c20")),
  dash("alert-dismissed", clickAll("#t-dismissed", "#c40")),
  alertState("alert-play", clickAll("#lsn .play")),
  alertState("act", clickAll("#b-act")),
  alertState("act-visit", clickAll("#b-act", "label:has(#ch-visit)")),
  alertState("act-nocontact", clickAll("#b-act", "label:has(#ok-no)")),
  alertState("act-other", clickAll("#b-act", "label:has(#ch-other)")),
  alertState("voice", clickAll("#b-act", NOTE)),
  alertState("voice-tr", clickAll("#b-act", NOTE, "#recstop")),
  alertState("voice-text", seq(clickAll("#b-act", NOTE, "#recstop"), wait(1100))),
  alertState("dismiss", clickAll("#b-act", "#disopen")),
  alertState("data", clickAll("#b-data")),
  alertState("ai", clickAll("#b-ai")),
  alertState("ai-answered", clickAll("#b-ai", ".dr .sug .btn")),
  alertState("ai-typed", seq(clickAll("#b-ai"), fill("#din", "Quant val?"), key("Enter"))),
  alertState("ai-play", clickAll("#b-ai", ".dr .play")),
  alertState("ai-mute", clickAll("#b-ai", "#dmute")),
  alertState("toast-saved", clickAll("#b-act", ".dr .form .btn.pri")),
  alertState("toast-dismissed", clickAll("#b-act", "#disopen", ".dr .form .btn.dan")),
  dash("toast-recovered", clickAll("#t-dismissed", ".row .btn")),

  reg("regional"),
  rreg("regional-region"),
  s("regional-manager", "/regional-dashboard?region=south&manager=south-a", "regional"),
  s("regional-community", "/regional-dashboard?region=east&community=09", "regional"),
  drill("regional-drill"),
  reg("metric-pend", clickAll("label:has(#m-pend)")),
  reg("metric-over", clickAll("label:has(#m-over)")),
  reg("metric-churn", clickAll("label:has(#m-churn)")),
  reg("focus", clickAll("#f1")),
  rreg("communities", clickAll("#f1")),
  drill("client-open", clickAll("#lst summary.c")),
  reg("regional-more", clickAll("#more summary")),

  tab("table"),
  s("table-region", "/regional-dashboard/table?region=south", "regional"),
  tdrill("table-drill"),
  tab("table-by", clickAll("#by-man")),
  tab("table-delegates", clickAll("#by-ag")),
  tab("table-sort", clickAll("#s-pend", "#s-pend")),
  tdrill("row-open", clickAll("tbody tr:nth-child(1) .go")),

  cli("clinics"),
  cli("clinics-region", clickAll("#z-south")),
  tab("clinics-empty", clickAll("#by-ag", '.go:has-text("Arag")', "#vw-clinics")),
  cli("clinics-all", clickAll(".rk .all")),
  cli("clinics-sort", clickAll("#s-cli")),

  s("assistant", "/assistant", "delegate"),
  s("assistant-read", "/assistant", "delegate", clickAll(".asl .dh .btn")),
  chatState("chat"),
  chatState("chat-answered", clickAll(".sug .btn")),
  chatState("chat-rec", clickAll("#amic")),
  chatState("chat-voice", clickAll("#amic", "#recstop")),
  chatState("chat-voice-play", clickAll("#amic", "#recstop", "#recplay")),
  chatState("chat-tr", clickAll("#amic", "#recstop", "#recsend")),

  s("dash-loading", "/dashboard", "", undefined, { api: "loading" }),
  s("dash-empty", "/dashboard", "", undefined, { api: "empty" }),
  s("dash-error", "/dashboard", "", undefined, { api: "error" }),
  s("reg-loading", "/regional-dashboard", "", undefined, { api: "loading" }),
  s("reg-error", "/regional-dashboard", "", undefined, { api: "error" }),
  s("table-loading", "/regional-dashboard/table", "", undefined, { api: "loading" }),
  s("table-error", "/regional-dashboard/table", "", undefined, { api: "error" }),
  s("clinics-loading", "/regional-dashboard/clinics", "", undefined, { api: "loading" }),
  s("clinics-error", "/regional-dashboard/clinics", "", undefined, { api: "error" }),
  s("assistant-empty", "/assistant", "", undefined, { api: "empty" }),

  // Extra login states beyond T/compare.cjs
  s("login", "/login", "", undefined, { fromCompare: false }),
  s("login-error", "/login", "", seq(fill("#login-password", ""), clickAll('button[type="submit"]')), {
    fromCompare: false,
  }),
];

export const STATE_BY_NAME: Record<string, AppState> = Object.fromEntries(
  STATES.map((entry) => [entry.name, entry]),
);

export function parseSize(size: string): { width: number; height: number } {
  const [width, height] = size.split("x").map(Number);
  return { width, height };
}

const SIGNED_IN_BAR: Record<Lang, string> = {
  ca: "Sessió iniciada",
  es: "Sesión iniciada",
  en: "Signed in",
};

export async function openState(
  page: Page,
  baseURL: string,
  stateOrName: AppState | string,
  lang: Lang = "ca",
): Promise<{ state: AppState; api: ApiMock; pageErrors: string[] }> {
  const state = typeof stateOrName === "string" ? STATE_BY_NAME[stateOrName] : stateOrName;
  if (!state) throw new Error(`Unknown state: ${String(stateOrName)}`);

  const api = await mockApi(page, baseURL);
  if (state.api === "loading") api.mode = "hang";
  if (state.api === "empty") api.mode = "empty";
  if (state.api === "error") api.mode = "error";

  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  await page.addInitScript(
    ([language, role, useApi, sessionKey, session]) => {
      localStorage.setItem("app_lang", language);
      if (role) sessionStorage.setItem("keepinibsa.demo", role);
      if (useApi) {
        sessionStorage.setItem("keepinibsa.preview", "1");
        localStorage.setItem(sessionKey, session);
      }
    },
    [
      lang,
      state.role,
      Boolean(state.api),
      SESSION_KEY,
      // delegate 2: the signed-in states show that delegate's two alerts
      sessionValue(state.path.startsWith("/regional") ? "regional_manager" : "sales_delegate", 2),
    ] as const,
  );

  await page.goto(state.path, { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);
  // no skeleton is also true of a wrong page: a signed-in state shows the signed-in bar
  if (state.api) await expect(page.locator(".demo")).toContainText(SIGNED_IN_BAR[lang]);

  if (state.api === "error") {
    await page.locator("#main .sk").first().waitFor({ state: "detached", timeout: 6000 });
  } else if (state.api === "empty" || state.api === "ok") {
    await page.locator("#main .sk").first().waitFor({ state: "detached", timeout: 4000 });
  } else if (state.api === "loading") {
    await expect(page.locator("#main .sk").first()).toBeVisible();
  }

  if (state.act) {
    await state.act(page);
  }
  await page.evaluate(
    () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
  );

  return { state, api, pageErrors };
}
