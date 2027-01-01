import { expect, test, type Page } from "@playwright/test";

import { blockOutside, mockApi } from "./support/api";
import { enterDemo } from "./support/session";

const root = (page: Page) => page.locator("html");
const duration = (page: Page) =>
  page.locator("button.btn").first().evaluate((button) => getComputedStyle(button).transitionDuration);

type RecordedHooks = {
  dirs: string[];
  mors: string[];
  enters: string[];
  animations: string[];
  transitions: string[];
  vtCount: number;
  errors: string[];
  rejections: string[];
  waapi: { id: string; cls: string; from: string; duration?: number }[];
};

async function installMotionRecorder(page: Page) {
  await page.addInitScript(() => {
    const log: RecordedHooks = {
      dirs: [],
      mors: [],
      enters: [],
      animations: [],
      transitions: [],
      vtCount: 0,
      errors: [],
      rejections: [],
      waapi: [],
    };
    (window as unknown as { __rec: RecordedHooks }).__rec = log;

    window.addEventListener("error", (e) => log.errors.push(e.message));
    window.addEventListener("unhandledrejection", (e) => log.rejections.push(String(e.reason)));

    const doc = document as Document & {
      startViewTransition?: (cb: () => unknown) => ViewTransition;
    };
    const origVt = doc.startViewTransition;
    if (typeof origVt === "function") {
      doc.startViewTransition = function (cb: () => unknown) {
        log.vtCount += 1;
        return origVt.call(document, cb);
      };
    }

    const origAnimate = Element.prototype.animate;
    Element.prototype.animate = function (keyframes, options) {
      const kf = Array.isArray(keyframes) ? keyframes[0] : keyframes;
      const from = kf && typeof kf === "object" && "transform" in kf ? String(kf.transform) : "";
      const duration = typeof options === "object" && options ? Number(options.duration) : undefined;
      log.waapi.push({ id: this.id, cls: this.className?.toString() ?? "", from, duration });
      return origAnimate.call(this, keyframes, options);
    };

    const attached = () => {
      const r = document.documentElement;
      if (!r) return false;
      const htmlObs = new MutationObserver(() => {
        const dir = r.getAttribute("data-dir");
        if (dir) log.dirs.push(dir);
        if (r.classList.contains("mor") && dir) log.mors.push(dir);
      });
      htmlObs.observe(r, {
        attributes: true,
        attributeFilter: ["data-dir", "class"],
      });

      const observeApp = () => {
        const app = document.getElementById("app");
        if (!app) return false;
        const appObs = new MutationObserver(() => {
          if (app.hasAttribute("data-enter")) {
            log.enters.push(app.getAttribute("data-enter") ?? "");
          }
        });
        appObs.observe(app, { attributes: true, attributeFilter: ["data-enter"] });
        return true;
      };
      if (!observeApp()) {
        const readyObs = new MutationObserver(() => {
          if (observeApp()) readyObs.disconnect();
        });
        readyObs.observe(r, { childList: true, subtree: true });
      }
      return true;
    };

    if (!attached()) {
      window.addEventListener("DOMContentLoaded", attached, { once: true });
    }

    document.addEventListener("animationstart", (e) => log.animations.push(e.animationName), true);
    const onTrans = (e: TransitionEvent) => {
      const el = e.target as HTMLElement | null;
      if (el) log.transitions.push(`${el.id || el.className}:${e.propertyName}`);
    };
    document.addEventListener("transitionrun", onTrans, true);
    document.addEventListener("transitionstart", onTrans, true);
  });
}

const resetRec = (page: Page) =>
  page.evaluate(() => {
    const r = (window as unknown as { __rec: RecordedHooks }).__rec;
    r.dirs = [];
    r.mors = [];
    r.enters = [];
    r.animations = [];
    r.transitions = [];
    r.vtCount = 0;
    r.waapi = [];
  });

const readRec = (page: Page) =>
  page.evaluate(() => (window as unknown as { __rec: RecordedHooks }).__rec);

const moving = (page: Page) =>
  page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running").length);

const visit = (page: Page, url: string) =>
  page.evaluate((to) => {
    history.pushState({ usr: null, key: to, idx: history.state.idx + 1 }, "", to);
    dispatchEvent(new PopStateEvent("popstate", { state: history.state }));
  }, url);

test.beforeEach(async ({ page, baseURL }) => {
  await blockOutside(page, baseURL!);
});

// Row 1 (3.7): html.motion and html.live
test("under reduced motion there is no motion class and no transition", async ({ page }) => {
  await page.goto("/");

  await expect(page.locator("button.btn").first()).toBeVisible();
  await expect(root(page)).not.toHaveClass(/\bmotion\b/);
  expect(await duration(page)).toBe("0s");
});

test("the motion class follows the preference, also while the page is open", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");

  await expect(root(page)).toHaveClass(/\bmotion\b/);
  expect(await duration(page)).not.toBe("0s");

  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(root(page)).not.toHaveClass(/\bmotion\b/);
  expect(await duration(page)).toBe("0s");

  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(root(page)).toHaveClass(/\bmotion\b/);
});

test("the live class appears with the first click", async ({ page }) => {
  await page.goto("/");

  await expect(page.locator("button.btn").first()).toBeVisible();
  await expect(root(page)).not.toHaveClass(/\blive\b/);
  await page.getByRole("heading", { level: 1 }).click();
  await expect(root(page)).toHaveClass(/\blive\b/);
});

// Row 2 (3.7): #app[data-enter]
test("3.7 #app[data-enter] sets empty on entry, back from alert without scrolling away, and stays null on /demo or query change", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 600 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await installMotionRecorder(page);
  await page.goto("/");
  expect((await readRec(page)).enters).toEqual([]);

  // Opening /demo stays on landing screen (data-enter remains unset)
  await resetRec(page);
  await page.locator("#hroles").click();
  await expect(page).toHaveURL(/\/demo$/);
  expect((await readRec(page)).enters).toEqual([]);

  // Entering dashboard sets data-enter="" and scrolls to top
  await page.locator("#ro0 .btn").click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.locator("#app")).toHaveAttribute("data-enter", "");

  // Scroll down inside the container that scrolls at this height, open alert, go back -> data-enter="back" and keeps scroll
  await page.locator("#t-attended").click();
  await page.evaluate(() => {
    const main = document.getElementById("main")!;
    main.scrollTop = 120;
    const scr = document.querySelector<HTMLElement>(".scr");
    if (scr) scr.scrollTop = 120;
  });
  await resetRec(page);
  await page.locator(".row a").nth(2).click();
  await expect(page).toHaveURL(/\/dashboard\/alerts\//);
  await expect.poll(() => moving(page)).toBe(0);

  await resetRec(page);
  await page.locator("main .back").click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.locator("#app")).toHaveAttribute("data-enter", "back");
  const backRec = await readRec(page);
  expect(backRec.enters).toContain("back");
  expect(backRec.animations).not.toContain("rise");
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          window.scrollY > 0 ||
          (document.getElementById("main")?.scrollTop ?? 0) > 0 ||
          (document.querySelector(".scr")?.scrollTop ?? 0) > 0,
      ),
    )
    .toBe(true);

  // Query changes on regional map do not set data-enter
  await enterDemo(page, "regional");
  await page.locator("#cam").waitFor();
  await resetRec(page);
  await page.locator(".rl button", { hasText: "Sud" }).click();
  await expect(page).toHaveURL(/\/regional-dashboard\?region=south$/);
  expect((await readRec(page)).enters).toEqual([]);
});

// Row 3 (3.7): endEntrance() on tab, filter, delegate, language, recover, undo
test("3.7 endEntrance clears data-enter on tab, filter, delegate, language, recover, and undo without re-animating rows", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await installMotionRecorder(page);
  await enterDemo(page, "delegate");
  await expect(page.locator("#app")).toHaveAttribute("data-enter", "");
  await expect.poll(() => moving(page)).toBe(0);

  // Tab switch
  await resetRec(page);
  await page.locator("#t-rest").click();
  expect(await page.locator("#app").getAttribute("data-enter")).toBeNull();
  expect((await readRec(page)).animations).not.toContain("rise");

  // Re-enter clean so data-enter="" is present before each single action check
  for (const act of [
    async () => {
      await page.locator("#flt").click();
      await page.locator("#q").fill("001");
    },
    async () => {
      await page.locator("#flt").click();
      await page.locator("#del").selectOption("1");
    },
    async () => {
      await page.locator("#lang1").click();
    },
    async () => {
      await page.locator("#t-attended").click();
      await page.locator("#tb .row .btn").first().click();
      expect(await page.locator("#app").getAttribute("data-enter")).toBeNull();
      await page.locator("#undo").click();
    },
  ]) {
    await page.goto("/dashboard");
    await expect(page.locator("#app")).toHaveAttribute("data-enter", "");
    await expect.poll(() => moving(page)).toBe(0);
    await resetRec(page);
    await act();
    expect(await page.locator("#app").getAttribute("data-enter")).toBeNull();
    expect((await readRec(page)).animations).not.toContain("rise");
  }
});

// Row 4 (3.7): html.app & html.land
test("3.7 html.land mounts on landing, html.app mounts on shell, and login has neither", async ({
  page,
  baseURL,
}) => {
  await mockApi(page, baseURL!);
  await page.goto("/");
  await expect(root(page)).toHaveClass(/\bland\b/);
  await expect(root(page)).not.toHaveClass(/\bapp\b/);

  await page.goto("/login");
  await expect(root(page)).not.toHaveClass(/\bland\b/);
  await expect(root(page)).not.toHaveClass(/\bapp\b/);

  await enterDemo(page, "delegate");
  await expect(root(page)).toHaveClass(/\bapp\b/);
  await expect(root(page)).not.toHaveClass(/\bland\b/);
});

// Row 5 (3.7): html.mor and .row.cur (`late`)
test("3.7 html.mor and unique late morph back by back link, header logo, and browser Back/Forward", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await installMotionRecorder(page);
  await enterDemo(page, "delegate");

  const checkSingleLate = async () => {
    await expect
      .poll(() =>
        page.evaluate(() =>
          [...document.querySelectorAll("*")].filter(
            (el) => getComputedStyle(el).viewTransitionName === "late",
          ).length,
        ),
      )
      .toBeLessThanOrEqual(1);
  };

  // Back link
  await resetRec(page);
  await page.locator("#c1").click();
  await expect(page).toHaveURL(/\/dashboard\/alerts\/1$/);
  await checkSingleLate();
  await expect.poll(() => moving(page)).toBe(0);
  await resetRec(page);
  await page.locator("main .back").click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await checkSingleLate();
  await expect
    .poll(() =>
      readRec(page).then(
        (rec) => rec.mors.includes("back") && rec.dirs.includes("back") && rec.vtCount === 1,
      ),
    )
    .toBe(true);

  // Header logo
  await page.locator("#c1").click();
  await expect(page).toHaveURL(/\/dashboard\/alerts\/1$/);
  await expect.poll(() => moving(page)).toBe(0);
  await resetRec(page);
  await page.locator("header .logo").click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect
    .poll(() =>
      readRec(page).then(
        (rec) => rec.mors.includes("back") && rec.dirs.includes("back") && rec.vtCount === 1,
      ),
    )
    .toBe(true);

  // Browser Back & Forward
  await page.locator("#c1").click();
  await expect(page).toHaveURL(/\/dashboard\/alerts\/1$/);
  await expect.poll(() => moving(page)).toBe(0);
  await resetRec(page);
  await page.goBack();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.locator("#c1").locator("xpath=ancestor::li")).toHaveClass(/\bcur\b/);
  await expect
    .poll(() =>
      readRec(page).then(
        (rec) => rec.mors.includes("back") && rec.dirs.includes("back") && rec.vtCount === 1,
      ),
    )
    .toBe(true);

  await expect.poll(() => moving(page)).toBe(0);
  await resetRec(page);
  await page.goForward();
  await expect(page).toHaveURL(/\/dashboard\/alerts\/1$/);
  await expect
    .poll(() => readRec(page).then((rec) => rec.mors.includes("fwd") && rec.dirs.includes("fwd")))
    .toBe(true);
});

// Row 6 (3.7): data-dir across links and popstate
test("3.7 data-dir follows screen depth, stays same across regional views, and query Back sets back", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await installMotionRecorder(page);
  await enterDemo(page, "delegate");

  // dashboard -> assistant (fwd) -> assistant/1 (fwd) -> dashboard/alerts/1 (fwd) -> dashboard (back)
  await resetRec(page);
  await page.locator("#bell").click();
  await expect(page).toHaveURL(/\/assistant$/);
  expect((await readRec(page)).dirs).toContain("fwd");

  await resetRec(page);
  await page.locator(".nl button").first().click();
  await expect(page).toHaveURL(/\/assistant\/[^/]+$/);
  expect((await readRec(page)).dirs).toContain("fwd");

  await resetRec(page);
  await page.locator(".chh a.btn").click();
  await expect(page).toHaveURL(/\/dashboard\/alerts\//);
  expect((await readRec(page)).dirs).toContain("fwd");

  await resetRec(page);
  await page.goBack();
  await expect(page).toHaveURL(/\/assistant\/[^/]+$/);
  expect((await readRec(page)).dirs).toContain("back");

  // Regional views use same on both ViewSwitch clicks and popstate
  await enterDemo(page, "regional");
  await resetRec(page);
  await page.locator("#vw-table").click();
  await expect(page).toHaveURL(/\/regional-dashboard\/table$/);
  expect((await readRec(page)).dirs).toContain("same");

  await resetRec(page);
  await page.locator("#vw-clinics").click();
  await expect(page).toHaveURL(/\/regional-dashboard\/clinics$/);
  expect((await readRec(page)).dirs).toContain("same");

  await resetRec(page);
  await page.goBack();
  await expect(page).toHaveURL(/\/regional-dashboard\/table$/);
  expect((await readRec(page)).dirs).toContain("same");

  // Query-only Back sets back (same pathname, different query via SPA history)
  await page.locator("#vw-map").click();
  await expect(page).toHaveURL(/\/regional-dashboard$/);
  await visit(page, "/regional-dashboard?region=south");
  await expect(page.locator("#ph")).toHaveText("Regió Sud");
  await resetRec(page);
  await page.goBack();
  await expect(page).toHaveURL(/\/regional-dashboard$/);
  await expect.poll(() => readRec(page).then((rec) => rec.dirs)).toContain("back");
});

// Row 7 (3.7): .open stays mounted with transitions on scrim, dr, roles, pop, toast
test("3.7 .open toggles stay mounted and run transitions on open and close for scrim, drawer, chooser, popover, and toast", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await installMotionRecorder(page);

  // Chooser
  await page.goto("/");
  await expect(page.locator("#roles")).toBeAttached();
  await resetRec(page);
  await page.locator("#hroles").click();
  await expect(page.locator("#roles")).toHaveClass(/\bopen\b/);
  await expect
    .poll(() => readRec(page).then((r) => r.transitions.some((t) => t.includes("ro0:transform"))))
    .toBe(true);
  await expect
    .poll(() =>
      page.locator("#ro0").evaluate((el) => el.getAnimations().filter((a) => a.playState === "running").length),
    )
    .toBe(0);
  await resetRec(page);
  await page.keyboard.press("Escape");
  await expect(page.locator("#roles")).not.toHaveClass(/\bopen\b/);
  await expect
    .poll(() => readRec(page).then((r) => r.transitions.some((t) => t.includes("ro0:transform"))))
    .toBe(true);

  // Popover and Toast
  await enterDemo(page, "delegate");
  await expect(page.locator(".pop")).toBeAttached();
  await expect(page.locator("#toast")).toBeAttached();

  await resetRec(page);
  await page.locator("#flt").click();
  await expect
    .poll(() => readRec(page).then((r) => r.transitions.some((t) => t.includes("pop:opacity"))))
    .toBe(true);
  await expect.poll(() => moving(page)).toBe(0);
  await resetRec(page);
  await page.keyboard.press("Escape");
  await expect
    .poll(() => readRec(page).then((r) => r.transitions.some((t) => t.includes("pop:opacity"))))
    .toBe(true);

  await page.locator("#t-attended").click();
  await resetRec(page);
  await page.locator("#tb .row .btn").first().click();
  await expect
    .poll(() => readRec(page).then((r) => r.transitions.some((t) => t.includes("toast:transform"))))
    .toBe(true);

  // Drawer + Scrim
  await page.locator("#t-now").click();
  await page.locator("#c1").click();
  await expect(page.locator("#dr")).toBeAttached();
  await expect(page.locator("#scrim")).toBeAttached();
  await resetRec(page);
  await page.locator("#b-act").click();
  await expect
    .poll(() =>
      readRec(page).then(
        (rec) =>
          rec.transitions.some((t) => t.includes("dr:transform")) &&
          rec.transitions.some((t) => t.includes("scrim:opacity")),
      ),
    )
    .toBe(true);
  await expect.poll(() => moving(page)).toBe(0);
  await resetRec(page);
  await page.keyboard.press("Escape");
  await expect
    .poll(() =>
      readRec(page).then(
        (rec) =>
          rec.transitions.some((t) => t.includes("dr:transform")) &&
          rec.transitions.some((t) => t.includes("scrim:opacity")),
      ),
    )
    .toBe(true);
});

// Row 8 (3.7): .on / .off / .done keep elements mounted
test("3.7 .on, .off, and .done stay mounted and animate across landing steps, models accordion, and team tabs", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await installMotionRecorder(page);
  await page.goto("/#how");

  await expect(page.locator("#s2 .steps li")).toHaveCount(3);
  await resetRec(page);
  await page.locator("#stp2").click();
  await expect(page.locator("#s2 .steps li.done")).toHaveCount(3);

  await page.locator("#s3").scrollIntoViewIfNeeded();
  await expect(page.locator("#s3 .acc")).toHaveCount(3);
  await expect(page.locator("#st3 .lay")).toHaveCount(3);
  await resetRec(page);
  await page.locator("#md1").click();
  await expect(page.locator("#mp1")).toHaveClass(/\bon\b/);
  await expect
    .poll(() => readRec(page).then((r) => r.transitions.some((t) => t.includes("mp1:grid-template-rows"))))
    .toBe(true);

  await page.locator("#s4").scrollIntoViewIfNeeded();
  await expect(page.locator("#s4 .tp > div")).toHaveCount(3);
  await resetRec(page);
  await page.locator("#tm1").click();
  await expect(page.locator("#tp1")).toHaveClass(/\bon\b/);
  await expect
    .poll(() =>
      readRec(page).then(
        (rec) => rec.animations.includes("swap") && rec.transitions.some((t) => t.startsWith("tp0:")),
      ),
    )
    .toBe(true);
});

// Level slide + transitions(replace, motion) + interrupted/fast navigation + zero unhandledrejection
test("3.7 transitions(replace, motion), WAAPI panel slide on level change, fast drills, and interrupted Back leave no rejection or blocked input", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await installMotionRecorder(page);

  // Interrupted opening -> quick Back ends cleanly on list with no unhandledrejection
  await enterDemo(page, "delegate");
  await resetRec(page);
  await page.locator("#c1").click();
  await page.evaluate(() => history.back());
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.locator("#c1")).toBeVisible();
  let r = await readRec(page);
  expect(r.errors).toEqual([]);
  expect(r.rejections).toEqual([]);

  // Regional level change slides .hh and #lst without calling startViewTransition (replace=true)
  await enterDemo(page, "regional");
  await page.locator("#cam").waitFor();
  await resetRec(page);
  await page.locator(".rl button", { hasText: "Est" }).click();
  await expect(page.locator("#ph")).toHaveText("Regió Est");
  await expect
    .poll(() =>
      readRec(page).then(
        (rec) =>
          rec.vtCount === 0 &&
          rec.waapi.some((w) => w.id === "lst" && w.from.includes("28px")) &&
          rec.waapi.some((w) => w.cls.includes("hh") && w.from.includes("28px")),
      ),
    )
    .toBe(true);

  // Going up slides opposite (-28px)
  await resetRec(page);
  await page.locator("#up0").click();
  await expect(page.locator("#ph")).toHaveText("Totes les regions");
  await expect
    .poll(() => readRec(page).then((rec) => rec.waapi.some((w) => w.id === "lst" && w.from.includes("-28px"))))
    .toBe(true);

  // Five fast level changes settle on the final level cleanly
  await resetRec(page);
  await page.locator(".rl button", { hasText: "Est" }).click();
  await page.locator(".rl button", { hasText: "Mànager Est A" }).click();
  await page.locator(".rl button", { hasText: "Delegat Catalunya 1" }).click();
  await page.locator("#up1").click();
  await page.locator(".rl button", { hasText: "Mànager Est A" }).click();
  await expect(page).toHaveURL(/region=east&manager=east-a$/);
  await expect(page.locator("#ph")).toHaveText("Mànager Est A");

  // Two fast screen changes skip the first in-flight ViewTransition cleanly and land on the second screen with zero unhandledrejection
  await resetRec(page);
  await page.locator("#vw-table").click();
  await expect.poll(() => readRec(page).then((rec) => rec.vtCount)).toBeGreaterThanOrEqual(1);
  await page.locator("#vw-clinics").click();
  await expect(page).toHaveURL(/\/regional-dashboard\/clinics\?region=east&manager=east-a$/);
  await expect(page.locator("#ph")).toContainText("clíniques en risc");
  await expect.poll(() => moving(page)).toBe(0);
  r = await readRec(page);
  expect(r.vtCount).toBeGreaterThanOrEqual(1);
  expect(r.errors).toEqual([]);
  expect(r.rejections).toEqual([]);
});

// Reduced motion end-state across the whole app
test("reduced motion never calls startViewTransition and renders final end states immediately with zero animations", async ({
  page,
}) => {
  await installMotionRecorder(page);

  await page.goto("/");
  await page.locator("#hroles").click();
  await page.locator("#ro0 .btn").click();
  await page.locator("#c1").click();
  await page.locator("main .back").click();
  await expect(page).toHaveURL(/\/dashboard$/);

  await enterDemo(page, "regional");
  await page.locator("#cam").waitFor();
  await page.locator(".rl button", { hasText: "Est" }).click();
  await page.locator("#vw-table").click();
  await page.locator("#vw-clinics").click();

  const rec = await readRec(page);
  expect(rec.vtCount).toBe(0);
  expect(rec.waapi).toEqual([]);
  expect(rec.errors).toEqual([]);
  expect(rec.rejections).toEqual([]);
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
});
