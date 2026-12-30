// Every click path and every screen-dependent locator of the behaviour tests.
// When a screen changes, only this file changes.
import type { Locator, Page } from "@playwright/test";

import { PASSWORD, account, bearer } from "./api";

export type Role = "sales_delegate" | "regional_manager";

export const SESSION_KEY = "inibsa.salesDelegateSession";

/** A stored session as the app writes it, with a bearer that the mock knows. */
export const sessionValue = (role: Role, agentId = 1, token = bearer(role, agentId)) =>
  JSON.stringify({ token, user: account(role, agentId) });

/** Puts a stored session in place before the first document of the tab, and never again. */
export async function seedSession(page: Page, role: Role, agentId = 1) {
  await page.addInitScript(
    ([key, value, mark]) => {
      // one mark per seed: a later seed of the same tab still takes effect, after the earlier ones
      if (sessionStorage.getItem(mark)) return;
      sessionStorage.setItem(mark, "1");
      localStorage.setItem(key, value);
    },
    [SESSION_KEY, sessionValue(role, agentId), `test.seeded.${role}.${agentId}`] as const,
  );
}

export const submitLogin = (page: Page) => page.getByRole("button", { name: /Entrar al/ }).click();

/** Fills the sign-in form of the screen on show and sends it. */
export async function fillLogin(page: Page, email: string, password = PASSWORD) {
  await page.locator("#login-email").fill(email);
  await page.locator("#login-password").fill(password);
  await page.locator('button[type="submit"]').click();
}

export async function signIn(page: Page, role: Role, agentId = 1) {
  await page.goto("/login");
  await fillLogin(page, account(role, agentId).email);
}

export async function signInWithEmptyPassword(page: Page) {
  await page.goto("/login");
  await page.getByLabel(/Correu/).fill("delegat1@example.test");
  await submitLogin(page);
}

export const loginError = (page: Page) => page.getByText(/correu i contrasenya/);

/** The clinic's entry in the list on screen (pending alerts until another view is chosen). */
export const alertEntry = (page: Page, clinic: string) =>
  page.locator(".row").filter({ has: page.getByRole("link", { name: clinic, exact: true }) });

/** Brings a clinic's entry on screen and returns it. */
export async function findAlert(page: Page, clinic: string): Promise<Locator> {
  await page.locator("#t-now").waitFor();
  if ((await alertEntry(page, clinic).count()) === 0) {
    await page.locator("#t-rest").click();
  }
  return alertEntry(page, clinic);
}

/** Where the regional screen names a delegate (listed under Focus de risc at country level). */
export async function findDelegate(page: Page, name: string): Promise<Locator> {
  const focus = page.locator("#f1");
  await focus.waitFor();
  if ((await focus.getAttribute("aria-pressed")) !== "true") {
    await focus.click();
  }
  return page.locator(".rl").getByText(name).first();
}

export async function openAlert(page: Page, clinic: string) {
  await (await findAlert(page, clinic)).getByRole("link", { name: clinic, exact: true }).click();
}

/** Returns where the opened alert shows its explanation. Call after `openAlert`. */
export async function showExplanation(page: Page): Promise<Locator> {
  await page.locator("#b-data").click();
  await page.locator(".dr.open").waitFor();
  return page.locator(".dr .bd");
}

async function closeDrawerIfOpen(page: Page) {
  if (await page.locator(".dr.open").count()) {
    await page.locator("#px").click();
    await page.locator(".dr.open").waitFor({ state: "detached" }).catch(() => {});
  }
}

async function ensureAlertOpen(page: Page, clinic: string) {
  if (!page.url().includes("/dashboard/alerts/")) {
    await openAlert(page, clinic);
  }
  await closeDrawerIfOpen(page);
}

export async function submitAction(page: Page, clinic: string) {
  await ensureAlertOpen(page, clinic);
  await page.locator("#b-act").click();
  await page.locator(".dr.open").waitFor();
  await page.locator('.dr .form button[type="submit"]').click();
  await page.waitForURL(/\/dashboard$/);
}

export async function dismiss(page: Page, clinic: string) {
  await ensureAlertOpen(page, clinic);
  await page.locator("#b-act").click();
  await page.locator(".dr.open").waitFor();
  await page.locator("#disopen").click();
  await page.locator(".dr .form button.dan").click();
  await page.waitForURL(/\/dashboard$/);
}

/** Asks the sample assistant about a clinic and returns its conversation. */
export async function askAi(page: Page, clinic: string, question: string): Promise<Locator> {
  await ensureAlertOpen(page, clinic);
  await page.locator("#b-ai").click();
  await page.locator(".dr.open").waitFor();
  await page.locator("#din").fill(question);
  await page.locator('.dr .ask button[type="submit"]').click();
  return page.locator(".dr .chat");
}

const bell = (page: Page) => page.locator("#bell");

export const unreadCount = (page: Page) => bell(page).locator(".dot");

export async function openNotices(page: Page) {
  await bell(page).click();
}

export async function markNoticeRead(page: Page, title: string) {
  await page.locator(".nl button", { hasText: title }).click();
  await page.waitForURL(/\/assistant\/[^/]+$/);
}

export async function markAllNoticesRead(page: Page) {
  if (!/\/assistant$/.test(page.url())) {
    await page.locator(".asc .back").click();
    await page.waitForURL(/\/assistant$/);
  }
  await page.locator(".asl .dh button").click();
}

export async function chooseLanguage(page: Page, code: "CA" | "ES" | "EN") {
  // the button's name is the language's own ("Español"), its text is the code
  await page.getByRole("group", { name: "Idioma" }).getByText(code, { exact: true }).click();
}

export async function signOut(page: Page) {
  await page.getByRole("button", { name: /Sortir/ }).click();
}
