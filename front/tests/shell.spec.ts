// The frame around the inner screens: what it promises at the bottom, the header and the toast.
import { expect, test, type Page } from "@playwright/test";

import { blockOutside, mockApi } from "./support/api";
import { seedSession } from "./support/flows";
import { enterDemo as enter } from "./support/session";

const bar = (page: Page) => page.locator(".demo");
const app = (page: Page) => page.locator("#app");
const bell = (page: Page) => page.locator("#bell");
const html = (page: Page) => page.locator("html");

/** The words that only a demo may say. */
const NO_EXTERNAL = /servei extern|servicios? externos?|external services/;

const TEXTS = {
  ca: {
    demo: "Mode demo: dades de mostra, no es crida cap servei extern",
    demoExit: "Sortir de la demo",
    real: "Sessió de prova: les accions canvien la pantalla, però no es desen",
    realShort: "Sessió de prova: res no es desa",
    exit: "Sortir",
    bell: "Notificacions, 3 sense llegir",
  },
  es: {
    demo: "Modo demo: datos de muestra, no se llama a ningún servicio externo",
    demoExit: "Salir de la demo",
    real: "Sesión de prueba: las acciones cambian la pantalla, pero no se guardan",
    realShort: "Sesión de prueba: no se guarda nada",
    exit: "Salir",
    bell: "Notificaciones, 3 sin leer",
  },
  en: {
    demo: "Demo mode: sample data, no external services are called",
    demoExit: "Exit demo",
    real: "Trial session: actions change the screen but are not saved",
    realShort: "Trial session: nothing is saved",
    exit: "Exit",
    bell: "Notifications, 3 unread",
  },
};

test.beforeEach(async ({ page, baseURL }) => {
  await blockOutside(page, baseURL!);
});

/** The bar and everything in it is on screen, and nothing in it is cut. */
async function expectWholeBar(page: Page) {
  const cut = await bar(page).evaluate((element) => {
    const out = [element, ...element.querySelectorAll<HTMLElement>("*")].filter((part) => {
      const box = part.getBoundingClientRect();
      if (!box.width) return false; // the form for the other width
      return box.left < 0 || box.right > innerWidth + 0.5 || box.top < 0 || box.bottom > innerHeight + 0.5;
    });
    return out.length + Number(element.scrollHeight > element.clientHeight) + Number(element.scrollWidth > element.clientWidth);
  });
  expect(cut).toBe(0);
}

test("a delegate demo has the delegate's name, the bell and the demo's promise in three languages", async ({ page }) => {
  await enter(page, "delegate");

  await expect(html(page)).toHaveClass(/\bapp\b/);
  await expect(page.locator(".hd .role")).toHaveText(/^Delegat /);
  await expect(bell(page)).toHaveAttribute("href", "/assistant?demo=delegate");
  await expect(bell(page).locator(".dot")).toHaveText("3");
  await expect(page).toHaveTitle("Alertes, KeepInibsa");
  // the new screen takes the focus
  await expect(page.locator("#main")).toBeFocused();

  for (const language of ["es", "en", "ca"] as const) {
    const text = TEXTS[language];
    await page.locator(`.lang button[lang="${language}"]`).click();
    await expect(app(page)).not.toHaveAttribute("data-enter"); // no second entrance
    await expect(html(page)).toHaveAttribute("lang", language);
    await expect(bar(page).locator("span:not(.s-l)").first()).toContainText(text.demo, { useInnerText: true });
    await expect(bar(page).getByRole("button")).toHaveText(text.demoExit, { useInnerText: true });
    await expect(bell(page)).toHaveAccessibleName(text.bell);
    await expect(page.locator(`.lang button[lang="${language}"]`)).toHaveAttribute("aria-pressed", "true");
  }

  await bell(page).click();
  await expect(page).toHaveURL(/\/assistant$/);
  await expect(html(page)).toHaveAttribute("data-dir", "fwd");
  await expect(page).toHaveTitle("Notificacions, KeepInibsa");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Notificacions");
  // the bell stays in the header and keeps the focus
  await expect(bell(page)).toBeFocused();
});

test("a regional demo has no bell, and leaving it ends on the landing page", async ({ page }) => {
  await enter(page, "regional");

  await expect(page.locator(".hd .role")).toHaveText("Direcció regional");
  await expect(page).toHaveTitle("Mapa regional, KeepInibsa");
  await expect(bell(page)).toHaveCount(0);
  await expect(page.locator(".shell")).toHaveClass(/\brg\b/);

  await bar(page).getByRole("button").click();
  await expect(page).toHaveURL(/\/$/);
  await expect(bar(page)).toHaveCount(0);
  await expect(html(page)).not.toHaveClass(/\bapp\b/);
  await expect(page).toHaveTitle("KeepInibsa");
});

test("the landing and login pages are not inside the shell", async ({ page }) => {
  for (const [path, title] of [
    ["/", "KeepInibsa"],
    ["/login", "Iniciar sessió, KeepInibsa"],
  ]) {
    await page.goto(path);
    await expect(page).toHaveTitle(title);
    await expect(html(page)).not.toHaveClass(/\bapp\b/);
  }
});

for (const { label, role, path, bellKind } of [
  { label: "the new delegate screens", role: "sales_delegate" as const, path: "/dashboard", bellKind: "new" },
  { label: "the old regional pages", role: "regional_manager" as const, path: "/regional-dashboard", bellKind: "none" },
]) {
  test(`a signed-in session on ${label} never claims that nothing external is called`, async ({ page, baseURL }) => {
    const api = await mockApi(page, baseURL!);
    await seedSession(page, role);
    await page.goto(path);

    for (const language of ["es", "en", "ca"] as const) {
      const text = TEXTS[language];
      await page.locator(`.lang button[lang="${language}"]`).click();
      await expect(bar(page)).toContainText(text.real, { useInnerText: true });
      await expect(bar(page).getByRole("button")).toHaveText(text.exit);
      expect(await bar(page).textContent()).not.toMatch(NO_EXTERNAL);
    }
    if (bellKind === "new") {
      await expect(bell(page).locator(".dot")).toHaveText("3");
      await page.waitForLoadState("networkidle");
      expect(api.requests.filter((r) => r.path.startsWith("/notifications"))).toHaveLength(1);
    } else {
      await expect(bell(page)).toHaveCount(0);
    }

    await bar(page).getByRole("button").click();
    await expect(page).toHaveURL(/\/$/);
    await expect.poll(() => page.evaluate(() => localStorage.getItem("inibsa.salesDelegateSession"))).toBeNull();
  });
}

test("a signed-in regional manager has no bell on regional pages, and sees delegate screens on delegate paths", async ({
  page,
  baseURL,
}) => {
  await mockApi(page, baseURL!);
  await seedSession(page, "regional_manager");
  await page.goto("/regional-dashboard");

  await expect(page).toHaveURL(/\/regional-dashboard$/);
  await expect(page.locator(".hd .role")).toHaveText("Direcció regional");
  await expect(bell(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Notificacions" })).toHaveCount(0);

  await page.goto("/assistant");
  await expect(page).toHaveURL(/\/assistant$/);
  await expect(page.locator(".asl h1")).toHaveText("Notificacions");
  await expect(bell(page).locator(".dot")).toHaveText("3");
});

test("the whole bottom bar is on a 360x740 screen, in three languages", async ({ page, baseURL }) => {
  await mockApi(page, baseURL!);
  await page.setViewportSize({ width: 360, height: 740 });

  await enter(page, "delegate");
  for (const language of ["ca", "es", "en"]) {
    await page.locator(`.lang button[lang="${language}"]`).click();
    await expectWholeBar(page);
  }

  await bar(page).getByRole("button").click();
  await expect(bar(page)).toHaveCount(0); // the demo ends with its screens
  await seedSessionNow(page);
  await page.goto("/dashboard");
  for (const language of ["ca", "es", "en"] as const) {
    await page.locator(`.lang button[lang="${language}"]`).click();
    await expect(bar(page)).toContainText(TEXTS[language].realShort, { useInnerText: true });
    await expectWholeBar(page);
  }
});

/** A stored session put in place after the page has loaded. */
function seedSessionNow(page: Page) {
  return page.evaluate(() => {
    const user = { id: "delegate-001", name: "x", email: "prova@example.test", role: "sales_delegate" };
    localStorage.setItem("inibsa.salesDelegateSession", JSON.stringify({ token: "mock-token-1", user }));
  });
}

test("the toast of a recovered alert closes after 7 seconds, waits for pointer and focus, and undoes", async ({ page }) => {
  await page.clock.install();
  await enter(page, "delegate");
  const toast = page.locator("#toast");
  const recover = async () => {
    await page.locator("#t-dismissed").click();
    await page.locator(".row .btn").click();
    await expect(page.locator(".row")).toHaveCount(0);
    await expect(toast).toHaveClass(/\bopen\b/);
  };
  const undo = async () => {
    await toast.getByRole("button", { name: "Desfer" }).click();
    await expect(toast).not.toHaveClass(/\bopen\b/);
    await expect(page.locator(".row")).toHaveCount(1);
  };

  await recover();
  await expect(toast).toContainText(": alerta recuperada.");
  await page.clock.fastForward(6_900);
  await expect(toast).toHaveClass(/\bopen\b/);
  await page.clock.fastForward(200);
  await expect(toast).not.toHaveClass(/\bopen\b/);
  await page.locator("#t-now").click();
  await page.locator("#t-dismissed").click();
  await expect(page.locator(".row")).toHaveCount(0); // closing it keeps the recovery

  // the demo starts again: one dismissed alert
  await page.goto("/dashboard");
  for (const hold of ["pointer", "focus"] as const) {
    await recover();
    if (hold === "pointer") await toast.hover();
    else await toast.getByRole("button").focus();
    await page.clock.fastForward(60_000);
    await expect(toast).toHaveClass(/\bopen\b/);
    if (hold === "pointer") await page.mouse.move(0, 0);
    else await page.locator("#t-dismissed").focus();
    await page.clock.fastForward(6_900);
    await expect(toast).toHaveClass(/\bopen\b/);
    await page.clock.fastForward(200);
    await expect(toast).not.toHaveClass(/\bopen\b/);
    await page.goto("/dashboard");
  }

  await recover();
  await undo();
  await recover();
  await bell(page).click();
  await expect(page).toHaveURL(/\/assistant$/);
  await expect(toast).not.toHaveClass(/\bopen\b/);
});

// This pins that it is always there and that `.open` moves it.
test("the toast is in the page and has a transition both ways", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await enter(page, "delegate");
  const toast = page.locator(".toast");
  await expect(toast).toHaveAttribute("role", "status");
  await expect(toast).toBeHidden();

  for (const open of [true, false]) {
    const running = await toast.evaluate((element, on) => {
      element.getAnimations().forEach((animation) => animation.finish());
      getComputedStyle(element).transform; // the state to move from
      element.classList.toggle("open", on);
      return element.getAnimations().map((animation) => (animation as CSSTransition).transitionProperty);
    }, open);
    expect(running).toContain("transform");
  }
});

for (const [width, height] of [[390, 844], [1440, 900]]) {
  test(`the open toast is in the middle of a ${width}x${height} screen, with all of its button`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await enter(page, "delegate");
    const { offCentre, undo } = await page.locator("#toast").evaluate((toast) => {
      toast.innerHTML = '<span>Clínica Demo 001: alerta reoberta.</span><button id="undo">Desfer</button>';
      toast.classList.add("open");
      const box = toast.getBoundingClientRect();
      const { left, right, top, bottom } = toast.querySelector("#undo")!.getBoundingClientRect();
      return { offCentre: box.left + box.width / 2 - document.documentElement.clientWidth / 2, undo: { left, right, top, bottom } };
    });
    expect(Math.abs(offCentre)).toBeLessThanOrEqual(1);
    expect(undo.left).toBeGreaterThanOrEqual(0);
    expect(undo.top).toBeGreaterThanOrEqual(0);
    expect(undo.right).toBeLessThanOrEqual(width);
    expect(undo.bottom).toBeLessThanOrEqual(height);
  });
}

// at 844x390 the window scrolls, at the other sizes `#main`
for (const [width, height] of [[390, 844], [1440, 900], [1366, 650], [844, 390]]) {
  test(`a new screen opens at its top at ${width}x${height}, by link, Back and Forward`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await enter(page, "delegate");
    await page.addStyleTag({ content: '#main::after{content:"";display:block;height:3000px}' });
    /** Window and `#main`, after the next frame has been drawn. */
    const places = () =>
      page.evaluate(
        () =>
          new Promise<number[]>((done) =>
            requestAnimationFrame(() =>
              requestAnimationFrame(() => done([window.scrollY, document.querySelector("#main")!.scrollTop])),
            ),
          ),
      );
    const moves = [
      { title: "Notificacions", move: () => bell(page).click() },
      { title: "Alertes", move: () => page.goBack() },
      { title: "Notificacions", move: () => page.goForward() },
    ];
    for (const { title, move } of moves) {
      await page.evaluate(() => {
        window.scrollTo(0, 300);
        document.querySelector("#main")!.scrollTo(0, 300);
      });
      expect(Math.max(...(await places()))).toBeGreaterThan(200);
      await move();
      // the title is set in the same commit as the scroll; the URL changes before it
      await expect(page).toHaveTitle(`${title}, KeepInibsa`);
      expect(await places()).toEqual([0, 0]);
    }
  });
}

for (const session of ["demo", "signed-in"]) {
  test(`a double click on the exit button of a ${session} session adds one history entry`, async ({ page, baseURL }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.emulateMedia({ reducedMotion: "no-preference" });
    if (session === "demo") {
      await enter(page, "delegate");
    } else {
      await mockApi(page, baseURL!);
      await seedSession(page, "sales_delegate");
      await page.goto("/dashboard");
    }
    await expect(bar(page)).toBeVisible();
    const before = await page.evaluate(() => history.length);

    await bar(page).getByRole("button").dblclick();
    await expect(page).toHaveURL(/\/$/);
    await expect(bar(page)).toHaveCount(0);
    // until the view transition is over
    await page.waitForFunction(() =>
      document.getAnimations().every((a) => !(a.effect as KeyframeEffect).pseudoElement?.startsWith("::view-transition")),
    );
    expect(await page.evaluate(() => history.length)).toBe(before + 1);
    expect(errors).toEqual([]);
  });
}

test("all 10 screens have distinct localized titles in ca, es, and en, with clinic name on alert detail", async ({
  page,
}) => {
  for (const lang of ["ca", "es", "en"] as const) {
    const seen = new Set<string>();

    await page.goto("/");
    await page.locator(`.lang button[lang="${lang}"]`).click();
    await expect(html(page)).toHaveAttribute("lang", lang);
    const landingTitle = await page.title();
    expect(landingTitle).not.toBe("");
    seen.add(landingTitle);

    await page.goto("/demo");
    await expect(page).not.toHaveTitle(landingTitle);
    const chooserTitle = await page.title();
    expect(chooserTitle).not.toBe("");
    seen.add(chooserTitle);

    await page.goto("/login");
    await expect(page).not.toHaveTitle(chooserTitle);
    const loginTitle = await page.title();
    expect(loginTitle).not.toBe("");
    seen.add(loginTitle);

    await page.goto("/demo");
    await page.locator("#ro0").click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page).not.toHaveTitle(chooserTitle);
    const listTitle = await page.title();
    seen.add(listTitle);

    await page.locator("#c1").click();
    await expect(page).toHaveURL(/\/dashboard\/alerts\/1$/);
    await expect(page).toHaveTitle(/Demo 001/);
    const detailTitle = await page.title();
    seen.add(detailTitle);

    await bell(page).click();
    await expect(page).toHaveURL(/\/assistant$/);
    await expect(page).not.toHaveTitle(detailTitle);
    const noticesTitle = await page.title();
    seen.add(noticesTitle);

    await page.locator(".nl button").first().click();
    await expect(page).toHaveURL(/\/assistant\/[^/]+$/);
    await expect(page).not.toHaveTitle(noticesTitle);
    const chatTitle = await page.title();
    seen.add(chatTitle);

    await page.evaluate(() => sessionStorage.clear());
    await page.goto("/demo");
    await page.locator("#ro1").click();
    await expect(page).toHaveURL(/\/regional-dashboard$/);
    await expect(page).not.toHaveTitle(chooserTitle);
    const mapTitle = await page.title();
    seen.add(mapTitle);

    await page.locator("#vw-table").click();
    await expect(page).toHaveURL(/\/regional-dashboard\/table$/);
    await expect(page).not.toHaveTitle(mapTitle);
    const tableTitle = await page.title();
    seen.add(tableTitle);

    await page.locator("#vw-clinics").click();
    await expect(page).toHaveURL(/\/regional-dashboard\/clinics$/);
    await expect(page).not.toHaveTitle(tableTitle);
    const clinicsTitle = await page.title();
    seen.add(clinicsTitle);

    expect(seen.size, `all 10 titles must be distinct in ${lang}: ${[...seen].join(" | ")}`).toBe(10);
    await page.evaluate(() => sessionStorage.clear());
  }
});
