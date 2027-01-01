// Starting a session in the screens of the redesign.
import { expect, type Page } from "@playwright/test";

export const BUTTON = { delegate: "Delegat de vendes", regional: "Direcció regional" };

export async function enterDemo(page: Page, role: keyof typeof BUTTON) {
  await page.goto("/demo");
  await page.getByRole("button", { name: BUTTON[role] }).locator(".btn").click();
  await expect(page.locator(".demo")).toBeVisible();
}
