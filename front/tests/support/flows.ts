// Every click path and every screen-dependent locator of the behaviour tests.
// When a screen changes, only this file changes.
import type { Locator, Page } from "@playwright/test";

export type Role = "sales_delegate" | "regional_manager";

export const SESSION_KEY = "inibsa.salesDelegateSession";

/** Puts a stored session in place before the first document of the tab, and never again. */
export async function seedSession(page: Page, role: Role) {
  const user = {
    id: role === "regional_manager" ? "regional-001" : "delegate-001",
    name: role === "regional_manager" ? "Regional Manager" : "Delegado de Ventas",
    email: "prova@example.test",
    role,
  };
  await page.addInitScript(
    ([key, value]) => {
      if (sessionStorage.getItem("test.seeded")) return;
      sessionStorage.setItem("test.seeded", "1");
      localStorage.setItem(key, value);
    },
    [SESSION_KEY, JSON.stringify({ token: "mock-token-1", user })] as const,
  );
}

const roleName: Record<Role, RegExp> = {
  sales_delegate: /^Delegat de vendes/,
  regional_manager: /^Direcció regional/,
};

const submitLogin = (page: Page) => page.getByRole("button", { name: /Entrar al/ }).click();

export async function signIn(page: Page, role: Role) {
  await page.goto("/login");
  await page.getByRole("button", { name: roleName[role] }).click();
  await submitLogin(page);
}

export async function signInWithEmptyPassword(page: Page) {
  await page.goto("/login");
  await page.getByLabel(/Contrasenya/).fill("");
  await submitLogin(page);
}

export const loginError = (page: Page) => page.getByText(/correu i contrasenya/);

/** The clinic's entry in the list on screen (pending alerts until another view is chosen). */
export const alertEntry = (page: Page, clinic: string) =>
  page.getByRole("row").filter({ has: page.getByText(clinic, { exact: true }) });

/** Brings a clinic's entry on screen and returns it. */
export async function findAlert(page: Page, clinic: string): Promise<Locator> {
  return alertEntry(page, clinic);
}

/** Where the regional screen names a delegate. */
export async function findDelegate(page: Page, name: string): Promise<Locator> {
  return page.getByText(name).first();
}

export async function openAlert(page: Page, clinic: string) {
  await alertEntry(page, clinic).getByRole("button", { name: /Veure explicació/ }).click();
}

/** Returns where the opened alert shows its explanation. Call after `openAlert`. */
export async function showExplanation(page: Page): Promise<Locator> {
  return page.locator("td[colspan]");
}

export async function submitAction(page: Page, clinic: string) {
  await alertEntry(page, clinic).getByRole("button", { name: /Marcar atesa/ }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: /Guardar gesti/ }).click();
  await dialog.waitFor({ state: "hidden" });
}

export async function dismiss(page: Page, clinic: string) {
  await alertEntry(page, clinic).getByRole("button", { name: /Descartar/ }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: /Confirmar descart/ }).click();
  await dialog.waitFor({ state: "hidden" });
}

/** Asks the sample assistant about a clinic and returns its conversation. */
export async function askAi(page: Page, clinic: string, question: string): Promise<Locator> {
  await alertEntry(page, clinic).getByRole("button", { name: /Consultar IA/ }).click();
  const panel = page.getByRole("complementary");
  await panel.getByRole("textbox").fill(question);
  await panel.getByRole("button", { name: /Enviar/ }).click();
  return panel;
}

const bell = (page: Page) => page.getByRole("button", { name: /Notificacions/ });

export const unreadCount = (page: Page) => bell(page).locator("span");

export async function openNotices(page: Page) {
  await bell(page).click();
}

export async function markNoticeRead(page: Page, title: string) {
  await page.getByText(title).click();
}

export async function markAllNoticesRead(page: Page) {
  await page.getByRole("button", { name: /Marcar totes/ }).click();
}

export async function chooseLanguage(page: Page, code: "CA" | "ES" | "EN") {
  // the button's name is the language's own ("Español"), its text is the code
  await page.getByRole("group", { name: "Idioma" }).getByText(code, { exact: true }).click();
}

export async function signOut(page: Page) {
  await page.getByRole("button", { name: /Sortir/ }).click();
}
