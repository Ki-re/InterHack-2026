import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { mockApi } from "./support/api";
import { seedSession, SESSION_KEY, sessionValue } from "./support/flows";

function trackTraffic(page: Page, baseURL: string) {
  const api: string[] = [];
  const otherOutside: string[] = [];
  const origin = new URL(baseURL).origin;
  page.on("request", (req) => {
    const url = req.url();
    if (url.startsWith(`${origin}/api/`)) {
      api.push(`${req.method()} ${url}`);
    } else if (!url.startsWith(origin)) {
      otherOutside.push(`${req.method()} ${url}`);
    }
  });
  return { api, otherOutside };
}

test("index follows scroll, nav/next clicks scroll without changing hash, and hash opens section on cold load and from /login", async ({
  page,
  baseURL,
}) => {
  const { api, otherOutside } = trackTraffic(page, baseURL!);
  await page.goto("/");

  await expect(page.locator("html")).toHaveClass(/\bland\b/);
  await expect(page.locator("h1")).toHaveCount(1);
  await expect(page.locator("h1")).toHaveText("Cada clínica compra amb un ritme.");
  await expect(page.locator("#ix0")).toHaveAttribute("aria-current", "true");

  // Nav link scrolls to section 2 without changing URL hash
  await page.locator("#ix1").click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator("#ix1")).toHaveAttribute("aria-current", "true");

  // Scroll through sections 3 and 4 updates section indicator
  await page.locator("#s3").scrollIntoViewIfNeeded();
  await expect(page.locator("#ix2")).toHaveAttribute("aria-current", "true");
  await page.locator("#s4").scrollIntoViewIfNeeded();
  await expect(page.locator("#ix3")).toHaveAttribute("aria-current", "true");

  // Cold loads with hash open the right section
  for (const [hash, ix] of [
    ["/#how", "#ix1"],
    ["/#models", "#ix2"],
    ["/#team", "#ix3"],
  ] as const) {
    await page.goto(hash);
    await expect(page.locator(ix)).toHaveAttribute("aria-current", "true");
  }

  // Navigating from /login to /#how puts section 2 in view even after Stage resets scroll in useLayoutEffect
  await page.goto("/#how");
  await expect(page.locator("#ix1")).toHaveAttribute("aria-current", "true");
  await page.goto("/login");
  await page.goBack();
  await expect(page).toHaveURL(/\/#how$/);
  await expect(page.locator("#ix1")).toHaveAttribute("aria-current", "true");
  await expect
    .poll(() => page.locator("#s2").evaluate((el) => Math.abs(el.getBoundingClientRect().top)))
    .toBeLessThan(120);

  expect(api).toEqual([]);
  expect(otherOutside).toEqual([]);
});

test("step player autoplays once with motion, supports pause, continue, and replay; phone autoplay moves figure only", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.clock.install();
  await page.goto("/");

  // Arrive at section 2 -> autoplay starts once at step 0, Pausa button shown
  await page.locator("#ix1").click();
  await expect(page.locator("#ply")).toContainText("Pausa");
  await expect(page.locator("#stp0")).toHaveAttribute("aria-current", "step");
  await expect(page.locator('#s2 [data-from="1"]').first()).toHaveClass(/\boff\b/);

  // Pause -> Continuar
  await page.locator("#ply").click();
  await expect(page.locator("#ply")).toContainText("Continuar");
  await page.clock.fastForward(1500);
  await expect(page.locator("#stp0")).toHaveAttribute("aria-current", "step");

  // Continue -> advances 1s -> step 1 -> 1s -> step 2 -> Repetir
  await page.locator("#ply").click();
  await page.clock.fastForward(1000);
  await expect(page.locator("#stp1")).toHaveAttribute("aria-current", "step");
  await expect(page.locator('#s2 [data-from="1"]').first()).not.toHaveClass(/\boff\b/);
  await expect(page.locator('#s2 [data-from="2"]').first()).toHaveClass(/\boff\b/);

  await page.clock.fastForward(1000);
  await expect(page.locator("#stp2")).toHaveAttribute("aria-current", "step");
  await expect(page.locator('#s2 [data-from="2"]').first()).not.toHaveClass(/\boff\b/);
  await expect(page.locator("#ply")).toContainText("Repetir");

  // Replay restarts from step 0
  await page.locator("#ply").click();
  await expect(page.locator("#stp0")).toHaveAttribute("aria-current", "step");
  await page.locator("#ply").click(); // pause

  // Phone viewport (390x844): autoplay advances figure, keeps open step 0 text untouched
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("#stp0").click();
  await expect(page.locator("#stp0")).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator("#stp1")).toHaveAttribute("aria-expanded", "false");
  await page.locator("#ply").click();
  await page.clock.fastForward(1000);
  await expect(page.locator('#s2 [data-from="1"]').first()).not.toHaveClass(/\boff\b/);
  await expect(page.locator("#stp0")).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator("#stp1")).toHaveAttribute("aria-expanded", "false");
});

test("reduced motion shows step 3 with no player button, readable text without IntersectionObserver, and keeps hero entrance off", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    delete (window as unknown as { IntersectionObserver?: unknown }).IntersectionObserver;
  });
  await page.goto("/");

  await expect(page.locator("html")).not.toHaveClass(/\bmotion\b/);
  await expect(page.locator("#ply")).toHaveCount(0);
  await expect(page.locator("#stp2")).toHaveAttribute("aria-current", "step");
  await expect(page.locator("#s2 .steps li.done")).toHaveCount(3);
  await expect(page.locator("#s2 .off")).toHaveCount(0);

  for (const id of ["#sp0", "#sp1", "#sp2"]) {
    const el = page.locator(id);
    await expect(el).toBeVisible();
    expect(await el.evaluate((node) => getComputedStyle(node).opacity)).toBe("1");
  }
});

test("motion hero line animates on entry and does not replay on language change while keeping scroll position", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const log = { heroDraws: 0 };
    (window as unknown as { __heroMotion: typeof log }).__heroMotion = log;
    document.addEventListener("animationstart", (event) => {
      if (event.animationName === "draw" && (event.target as HTMLElement)?.closest(".s1 .ln")) {
        log.heroDraws += 1;
      }
    });
  });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");

  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __heroMotion: { heroDraws: number } }).__heroMotion.heroDraws))
    .toBe(4);

  // Scroll to section 2, wait for smooth scroll to settle, reset draw counter, change language -> 0 hero draws
  await page.locator("#ix1").click();
  await expect(page.locator("#ix1")).toHaveAttribute("aria-current", "true");
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(200);
  await expect
    .poll(async () => {
      const a = await page.evaluate(() => window.scrollY);
      await page.waitForTimeout(80);
      const b = await page.evaluate(() => window.scrollY);
      return a > 200 && Math.abs(a - b) < 2;
    })
    .toBe(true);
  const scrollBefore = await page.evaluate(() => window.scrollY);

  await page.evaluate(() => {
    (window as unknown as { __heroMotion: { heroDraws: number } }).__heroMotion.heroDraws = 0;
  });
  const langBox = await page.locator("#lang1").boundingBox();
  if (!langBox) throw new Error("#lang1 boundingBox missing");
  await page.mouse.click(langBox.x + langBox.width / 2, langBox.y + langBox.height / 2);
  await expect(page.locator("h1")).toHaveText("Cada clínica compra con un ritmo.");
  expect(await page.evaluate(() => (window as unknown as { __heroMotion: { heroDraws: number } }).__heroMotion.heroDraws)).toBe(0);
  const scrollAfter = await page.evaluate(() => window.scrollY);
  expect(Math.abs(scrollAfter - scrollBefore)).toBeLessThan(10);

  await page.locator("#lang2").click();
  await expect(page.locator("h1")).toHaveText("Every clinic buys at a rhythm.");
});

for (const [width, height] of [
  [360, 640],
  [360, 740],
  [844, 390],
] as const) {
  test(`all content reachable by scrolling with no snap cutoff or overflow at ${width}x${height}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    // Scroll to bottom CTA & team cards and verify fully reachable inside viewport without cutoff
    await page.locator("#eroles").scrollIntoViewIfNeeded();
    const box = await page.locator("#eroles").boundingBox();
    expect(box).not.toBeNull();
    expect(box!.y + box!.height).toBeLessThanOrEqual(height + 2);
    expect(await page.locator("#s4").evaluate((el) => el.scrollHeight)).toBeGreaterThan(0);

    // Also reach step bodies inside section 2
    await page.locator("#sp0").scrollIntoViewIfNeeded();
    await expect(page.locator("#sp0")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
}

test("passes axe at 1366x650 and 390x844 on all sections and open chooser, keyboard reaches sections and player", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.setViewportSize({ width: 1366, height: 650 });
  await page.goto("/");

  expect(
    (await new AxeBuilder({ page }).disableRules(["label-content-name-mismatch"]).analyze()).violations,
  ).toEqual([]);
  expect((await new AxeBuilder({ page }).include("main").analyze()).violations).toEqual([]);

  // Locked names, award literals, hero figures, and demo alert 1 name
  const body = page.locator("body");
  await expect(body).toContainText("Erik Batiste");
  await expect(body).toContainText("Ernest Rull");
  await expect(body).toContainText("Alvaro Saenz-Torre");
  await expect(body).toContainText("Best Use of ElevenLabs — MLH");
  await expect(body).toContainText("fictícia");
  await expect(body).toContainText("6k");
  await expect(body).toContainText("600");

  // Keyboard reaches section links and step player
  for (const id of ["#ix0", "#ix1", "#ix2", "#ix3", "#ply"]) {
    await page.locator(id).focus();
    await expect(page.locator(id)).toBeFocused();
  }

  await page.locator("#hroles").click();
  await expect(page.locator("#roles")).toHaveClass(/\bopen\b/);
  expect((await new AxeBuilder({ page }).include("#roles").analyze()).violations).toEqual([]);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.keyboard.press("Escape");
  await expect(page.locator("#roles")).not.toHaveClass(/\bopen\b/);
  expect(
    (await new AxeBuilder({ page }).disableRules(["label-content-name-mismatch"]).analyze()).violations,
  ).toEqual([]);
  expect((await new AxeBuilder({ page }).include("main").analyze()).violations).toEqual([]);

  await page.locator("#hroles").click();
  await expect(page.locator("#roles")).toHaveClass(/\bopen\b/);
  expect((await new AxeBuilder({ page }).include("#roles").analyze()).violations).toEqual([]);
});

test("models accordion keeps one panel open and switches synced clinic examples without outside traffic", async ({
  page,
  baseURL,
}) => {
  const { api, otherOutside } = trackTraffic(page, baseURL!);
  await page.goto("/#models");

  // Always one expanded: starts on question 0
  await expect(page.locator("#md0")).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator("#md1")).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator("#md2")).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator('#st3 .lay[data-m="0"]')).not.toHaveClass(/\boff\b/);
  await expect(page.locator('#st3 .lay[data-m="0"]')).toContainText("Clínica Demo 001 - Est");

  // Clicking the already open question leaves it open
  await page.locator("#md0").click();
  await expect(page.locator("#md0")).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator('#st3 .lay[data-m="0"]')).not.toHaveClass(/\boff\b/);

  // Clicking question 1 expands mp1 and reveals example for alert id "5" (Clínica Demo 006 - Est)
  await page.locator("#md1").click();
  await expect(page.locator("#md0")).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator("#md1")).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator("#md2")).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator('#st3 .lay[data-m="1"]')).not.toHaveClass(/\boff\b/);
  await expect(page.locator('#st3 .lay[data-m="1"]')).toContainText("Clínica Demo 006 - Est");

  // Clicking question 2 expands mp2 and reveals example for alert id "8" (Clínica Demo 007 - Est)
  await page.locator("#md2").click();
  await expect(page.locator("#md1")).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator("#md2")).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator('#st3 .lay[data-m="2"]')).not.toHaveClass(/\boff\b/);
  await expect(page.locator('#st3 .lay[data-m="2"]')).toContainText("Clínica Demo 007 - Est");

  expect(api).toEqual([]);
  expect(otherOutside).toEqual([]);
});

test("team vertical tablist supports arrows/Home/End, bundled portraits, safe links, separated tech bar, and locked translations", async ({
  page,
  baseURL,
}) => {
  const { api, otherOutside } = trackTraffic(page, baseURL!);
  await page.goto("/#team");

  const tablist = page.locator('#s4 [role="tablist"]');
  await expect(tablist).toHaveAttribute("aria-orientation", "vertical");

  // Initial state: tm0 selected with tabIndex 0, tm1/tm2 with -1
  await expect(page.locator("#tm0")).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("#tm0")).toHaveAttribute("tabindex", "0");
  await expect(page.locator("#tm1")).toHaveAttribute("tabindex", "-1");
  await expect(page.locator("#tp0")).toHaveClass(/\bon\b/);
  await expect(page.locator("#tp1")).not.toHaveClass(/\bon\b/);

  // Bundled portraits loaded from same origin (no external requests)
  const imgStates = await page.locator("#s4 .av img").evaluateAll((imgs) =>
    imgs.map((img) => ({
      src: (img as HTMLImageElement).src,
      complete: (img as HTMLImageElement).complete,
      naturalWidth: (img as HTMLImageElement).naturalWidth,
      alt: (img as HTMLImageElement).alt,
    })),
  );
  const origin = new URL(baseURL!).origin;
  expect(imgStates).toHaveLength(3);
  for (const state of imgStates) {
    expect(state.src.startsWith(origin) || state.src.startsWith("data:image/")).toBe(true);
    expect(state.complete && state.naturalWidth > 0).toBe(true);
    expect(state.alt).toBe("");
  }

  // Fallback initials appear if a portrait image errors
  await page.locator("#s4 .av img").first().dispatchEvent("error");
  await expect(page.locator("#s4 .av i").first()).toHaveText("EB");

  // Safe external links
  for (const link of await page.locator('#s4 a[target="_blank"]').all()) {
    await expect(link).toHaveAttribute("rel", "noopener noreferrer");
  }

  // Keyboard navigation across vertical tablist
  await page.locator("#tm0").focus();
  await page.keyboard.press("ArrowDown");
  await expect(page.locator("#tm1")).toBeFocused();
  await expect(page.locator("#tm1")).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("#tm1")).toHaveAttribute("tabindex", "0");
  await expect(page.locator("#tm0")).toHaveAttribute("tabindex", "-1");
  await expect(page.locator("#tp1")).toHaveClass(/\bon\b/);
  await expect(page.locator("#tp1")).toContainText("@Yearsuck");

  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#tm2")).toBeFocused();
  await expect(page.locator("#tp2")).toHaveClass(/\bon\b/);
  await expect(page.locator("#tp2")).toContainText("@Alvaroost8");

  await page.keyboard.press("ArrowUp");
  await expect(page.locator("#tm1")).toBeFocused();

  await page.keyboard.press("Home");
  await expect(page.locator("#tm0")).toBeFocused();
  await expect(page.locator("#tp0")).toContainText("@Ki-re");

  await page.keyboard.press("End");
  await expect(page.locator("#tm2")).toBeFocused();

  await page.keyboard.press("ArrowLeft");
  await expect(page.locator("#tm1")).toBeFocused();

  // Separated tech bar and locked strings across CA, ES, EN
  const techText =
    "React, Vite, TypeScript, Tailwind, shadcn/ui, FastAPI, SQLite, Docker, PyTorch, Gemini, ElevenLabs, AssemblyAI.";
  await expect(page.locator("#s4 .end .stk")).toContainText(techText);

  const expectedByLang = [
    {
      btn: "#lang0",
      award: "1r Premi — Repte INIBSA",
      event: "Projecte creat per a InterHack-2026 amb el repte Smart Demand Signals d’INIBSA.",
      roles: [
        "Core Full Stack Engineer",
        "DevOps & Frontend Engineer",
        "Lead Machine Learning Engineer",
      ],
    },
    {
      btn: "#lang1",
      award: "1er Premio — Reto INIBSA",
      event: "Proyecto creado para InterHack-2026 con el reto Smart Demand Signals de INIBSA.",
      roles: [
        "Core Full Stack Engineer",
        "DevOps & Frontend Engineer",
        "Lead Machine Learning Engineer",
      ],
    },
    {
      btn: "#lang2",
      award: "1st Place — INIBSA Challenge",
      event: "Project created for InterHack-2026 with INIBSA’s Smart Demand Signals challenge.",
      roles: [
        "Core Full Stack Engineer",
        "DevOps & Frontend Engineer",
        "Lead Machine Learning Engineer",
      ],
    },
  ] as const;

  for (const item of expectedByLang) {
    await page.locator(item.btn).click();
    await expect(page.locator("#s4 h2")).toContainText(item.award);
    await expect(page.locator("#s4 h2")).toContainText("Best Use of ElevenLabs — MLH");
    await expect(page.locator("#s4 > div").first()).toContainText(item.event);
    await expect(page.locator("#tm0")).toContainText(item.roles[0]);
    await expect(page.locator("#tm1")).toContainText(item.roles[1]);
    await expect(page.locator("#tm2")).toContainText(item.roles[2]);
    await expect(page.locator("#s4 .end .stk")).toContainText(techText);
  }

  expect(api).toEqual([]);
  expect(otherOutside).toEqual([]);
});

test("chooser opens without view transition or scroll rebuild, traps focus/inert, restores opener focus on Escape/Close/Back, and respects reduced motion", async ({
  page,
  baseURL,
}) => {
  const { api, otherOutside } = trackTraffic(page, baseURL!);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.addInitScript(() => {
    (window as unknown as { __vtCalls: number }).__vtCalls = 0;
    const orig = document.startViewTransition;
    if (orig) {
      document.startViewTransition = function (...args: Parameters<Document["startViewTransition"]>) {
        (window as unknown as { __vtCalls: number }).__vtCalls += 1;
        return orig.apply(this, args);
      };
    }
  });

  await page.goto("/");
  await expect
    .poll(() => page.locator("#s1").evaluate((el) => el instanceof HTMLElement))
    .toBe(true);
  await page.evaluate(() => {
    (window as unknown as { __s1El: Element | null }).__s1El = document.querySelector("#s1");
  });

  // Under motion, .ro slides have transition enabled (450ms)
  const motionDur = await page.locator("#ro0").evaluate((el) => getComputedStyle(el).transitionDuration);
  expect(motionDur).not.toBe("0s");

  // Scroll to section 1 CTA (#sroles), open chooser -> preserves scroll, same #s1 node, 0 view transitions
  await page.locator("#sroles").scrollIntoViewIfNeeded();
  const scrollBefore = await page.evaluate(() => window.scrollY);
  await page.locator("#sroles").click();

  await expect(page).toHaveURL(/\/demo$/);
  await expect(page.locator("#roles")).toHaveClass(/\bopen\b/);
  await expect(page.locator("#ro0")).toBeFocused();
  expect(await page.evaluate(() => (window as unknown as { __vtCalls: number }).__vtCalls)).toBe(0);
  expect(await page.evaluate(() => document.querySelector("#s1") === (window as unknown as { __s1El: Element | null }).__s1El)).toBe(true);

  // Page behind is inert and excluded from Chromium's active accessibility tree
  const behindInert = await page.locator("#s1").evaluate((el) => el.closest("[inert]") !== null);
  expect(behindInert).toBe(true);
  const cdp = await page.context().newCDPSession(page);
  const ax = await cdp.send("Accessibility.getFullAXTree");
  const activeNames = ax.nodes
    .filter((node) => !node.ignored && node.name?.value)
    .map((node) => String(node.name?.value));
  expect(activeNames.some((n) => n.includes("Tria un perfil"))).toBe(true);
  expect(activeNames.some((n) => n.includes("InterHack-2026") || n.includes("Tres preguntes"))).toBe(false);
  await cdp.detach();

  // Tab trap cycles strictly within #roles
  const focusedIds: string[] = [];
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press("Tab");
    focusedIds.push(await page.evaluate(() => document.activeElement?.id || document.activeElement?.tagName || ""));
    expect(await page.evaluate(() => document.activeElement?.closest("#roles") !== null)).toBe(true);
  }
  await page.keyboard.press("Shift+Tab");
  expect(await page.evaluate(() => document.activeElement?.closest("#roles") !== null)).toBe(true);

  // Escape closes chooser (replaces to /), preserves scroll, restores focus to #sroles
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator("#roles")).not.toHaveClass(/\bopen\b/);
  await expect(page.locator("#sroles")).toBeFocused();
  const scrollAfter = await page.evaluate(() => window.scrollY);
  expect(Math.abs(scrollAfter - scrollBefore)).toBeLessThan(10);

  // Open from #eroles, close with X button -> restores focus to #eroles
  await page.locator("#eroles").scrollIntoViewIfNeeded();
  await page.locator("#eroles").click();
  await expect(page.locator("#ro0")).toBeFocused();
  await page.locator("#roles .rtop button").click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator("#eroles")).toBeFocused();

  // Open from #hroles, close via browser Back
  await page.locator("#hroles").click();
  await expect(page).toHaveURL(/\/demo$/);
  await expect(page.locator("#ro0")).toBeFocused();
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator("#roles")).not.toHaveClass(/\bopen\b/);

  // Reduced motion disables chooser transition duration
  await page.emulateMedia({ reducedMotion: "reduce" });
  const reducedDur = await page.locator("#ro0").evaluate((el) => getComputedStyle(el).transitionDuration);
  expect(reducedDur).toBe("0s");

  // Compact mobile viewports (360x640, 844x390) show chooser controls without cutoff or horizontal overflow
  for (const [width, height] of [
    [360, 640],
    [844, 390],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.goto("/demo");
    await expect(page.locator("#roles")).toHaveClass(/\bopen\b/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.locator("#ro0 .btn").scrollIntoViewIfNeeded();
    await expect(page.locator("#ro0 .btn")).toBeVisible();
    await page.locator("#ro1 .btn").scrollIntoViewIfNeeded();
    await expect(page.locator("#ro1 .btn")).toBeVisible();
  }

  expect(api).toEqual([]);
  expect(otherOutside).toEqual([]);
});

test("chooser enters delegate (4/6/13/1) and regional demos, resets on Back to /demo, and leaves stored session untouched", async ({
  page,
  baseURL,
}) => {
  const { api, otherOutside } = trackTraffic(page, baseURL!);
  await page.goto("/demo");
  expect(await page.evaluate((key) => localStorage.getItem(key), SESSION_KEY)).toBeNull();

  // Enter as delegate -> counts 4, 6, 13, 1
  await page.locator("#ro0").click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.locator("#t-now")).toContainText("4");
  await expect(page.locator("#t-rest")).toContainText("6");
  await expect(page.locator("#t-attended")).toContainText("13");
  await expect(page.locator("#t-dismissed")).toContainText("1");

  // Mutate an alert in demo memory, verify count drops to 3, go back to /demo, re-enter -> resets to 4, 6, 13, 1
  await page.locator(".row a").first().click();
  await expect(page).toHaveURL(/\/dashboard\/alerts\//);
  await page.locator("#b-act").click();
  await page.locator('.dr.open form button[type="submit"]').click();
  await expect(page.locator("#toast.open")).toBeVisible();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.locator("#t-now")).toContainText("3");

  await page.goto("/demo");
  await page.locator("#ro0").click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.locator("#t-now")).toContainText("4");
  await expect(page.locator("#t-rest")).toContainText("6");
  await expect(page.locator("#t-attended")).toContainText("13");
  await expect(page.locator("#t-dismissed")).toContainText("1");

  // Back to /demo and enter as regional manager
  await page.goto("/demo");
  await page.locator("#ro1").click();
  await expect(page).toHaveURL(/\/regional-dashboard$/);
  expect(await page.evaluate((key) => localStorage.getItem(key), SESSION_KEY)).toBeNull();

  expect(api).toEqual([]);
  expect(otherOutside).toEqual([]);
});

test("signed-in visitor clicking any landing demo CTA opens chooser, demo uses zero API, and login returns to trial session", async ({
  page,
  baseURL,
}) => {
  const api = await mockApi(page, baseURL!);

  for (const [role, expectedHome] of [
    ["sales_delegate", /\/dashboard$/],
    ["regional_manager", /\/regional-dashboard$/],
  ] as const) {
    await page.goto("/");
    await page.evaluate(
      ([key, value]) => localStorage.setItem(key, value),
      [SESSION_KEY, sessionValue(role)] as const,
    );

    for (const cta of ["#hroles", "#sroles", "#eroles"] as const) {
      await page.goto("/");
      await page.locator(cta).scrollIntoViewIfNeeded();
      await page.locator(cta).click();
      await expect(page).toHaveURL(/\/demo$/);
      await expect(page.locator("#roles")).toHaveClass(/\bopen\b/);
    }

    const beforeApi = api.requests.length;
    await page.locator("#ro0").click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.locator(".demo")).toContainText("Mode demo:");
    expect(api.requests.slice(beforeApi)).toEqual([]);

    await page.locator(".demo button").click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.locator("#roles")).not.toHaveClass(/\bopen\b/);
    expect(await page.evaluate((key) => localStorage.getItem(key), SESSION_KEY)).not.toBeNull();

    // /login still returns straight to the saved trial session
    await page.goto("/login");
    await expect(page).toHaveURL(expectedHome);
    await page.evaluate(() => localStorage.clear());
  }
});

for (const [width, height] of [
  [640, 360],
  [640, 500],
  [360, 640],
  [844, 390],
] as const) {
  for (const lang of ["ca", "es", "en"] as const) {
    test(`profile chooser has no card overlap and every text and button scrolls into view as top hit at ${width}x${height} (${lang})`, async ({
      page,
    }) => {
      await page.addInitScript((l) => localStorage.setItem("app_lang", l), lang);
      await page.setViewportSize({ width, height });
      await page.goto("/demo");
      await expect(page.locator("#roles")).toHaveClass(/\bopen\b/);

      const boxes = await page.evaluate(() => {
        const r0 = document.getElementById("ro0")!.getBoundingClientRect();
        const r1 = document.getElementById("ro1")!.getBoundingClientRect();
        return {
          r0: { left: r0.left, right: r0.right, top: r0.top, bottom: r0.bottom },
          r1: { left: r1.left, right: r1.right, top: r1.top, bottom: r1.bottom },
        };
      });
      const horizSep = boxes.r0.right <= boxes.r1.left + 1 || boxes.r1.right <= boxes.r0.left + 1;
      const vertSep = boxes.r0.bottom <= boxes.r1.top + 1 || boxes.r1.bottom <= boxes.r0.top + 1;
      expect(horizSep || vertSep, `cards overlap at ${width}x${height} (${lang}): ${JSON.stringify(boxes)}`).toBe(true);

      for (const id of ["ro0", "ro1"]) {
        for (const sub of ["> b", "> em", "> .btn"]) {
          const target = page.locator(`#${id} ${sub}`);
          await target.scrollIntoViewIfNeeded();
          const hit = await target.evaluate((el, ownerId) => {
            const rect = el.getBoundingClientRect();
            const topEl = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
            const owner = document.getElementById(ownerId);
            return Boolean(topEl && owner && (topEl === owner || owner.contains(topEl)));
          }, id);
          expect(hit, `#${id} ${sub} covered at center at ${width}x${height} (${lang})`).toBe(true);
        }
      }
    });
  }
}

test("HowItWorks sets aria-expanded only when narrow and uses aria-current=step on wide layout", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/#how");
  for (const id of ["#stp0", "#stp1", "#stp2"]) {
    await expect(page.locator(id)).not.toHaveAttribute("aria-expanded", /.*/);
  }
  await expect(page.locator("#stp0")).toHaveAttribute("aria-current", "step");

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator("#stp0")).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator("#stp1")).toHaveAttribute("aria-expanded", "false");
});

test("a figure of how it works is as wide as its value, so its label never squeezes the step's text", async ({
  page,
}) => {
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
    [360, 740],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.goto("/#how");
    for (const lang of ["ca", "es", "en"] as const) {
      await page.locator(`.lang button[lang="${lang}"]`).click();
      if (!(await page.locator("#sp1").isVisible())) await page.locator("#stp1").click();
      const { figure, value, text, gap } = await page.locator("#sp1").evaluate((step) => {
        const box = (selector: string) => step.querySelector(selector)!.getBoundingClientRect();
        const value = step.querySelector(".fig b")!;
        const range = document.createRange();
        range.selectNodeContents(value);
        return {
          figure: box(".fig").width,
          value: range.getBoundingClientRect().width,
          text: box("p").width,
          gap: box(".fig").left - box("p").right,
        };
      });
      const at = `${width}x${height} ${lang}`;
      expect(figure, at).toBeLessThanOrEqual(Math.max(104, value) + 1);
      expect(text, at).toBeGreaterThan(figure * 0.9);
      expect(gap, at).toBeGreaterThan(0);
    }
  }
});

