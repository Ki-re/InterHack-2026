import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

function trackTraffic(page: Page, baseURL: string) {
  const api: string[] = [];
  const otherOutside: string[] = [];
  const origin = new URL(baseURL).origin;
  page.on("request", (req) => {
    const url = req.url();
    if (url.startsWith(`${origin}/api/`)) {
      api.push(`${req.method()} ${url}`);
    } else if (!url.startsWith(origin)) {
      if (!/^https:\/\/(github\.com\/[^/]+\.png|avatars\.githubusercontent\.com\/)/.test(url)) {
        otherOutside.push(`${req.method()} ${url}`);
      }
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

test("passes axe at 1366x650 and 390x844, keyboard reaches four sections and player, and keeps locked strings", async ({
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

  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    (await new AxeBuilder({ page }).disableRules(["label-content-name-mismatch"]).analyze()).violations,
  ).toEqual([]);
  expect((await new AxeBuilder({ page }).include("main").analyze()).violations).toEqual([]);
});
