// Assistant drawer and detail sample player: chat flow, suggestions, XSS/plain text,
// 500-char limit, 6s playback + mute + unmount timer cleanup, signed-in null-field alert 3,
// live language retranslation, and zero network / Audio / speechSynthesis calls.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { blockOutside, mockApi } from "./support/api";
import { seedSession } from "./support/flows";
import { enterDemo } from "./support/session";

async function openPreviewAlert(page: Page, id: string, lang = "ca") {
  await seedSession(page, "sales_delegate");
  await page.addInitScript((l) => {
    sessionStorage.removeItem("keepinibsa.demo");
    if (history.state && typeof history.state === "object" && "demo" in history.state) {
      const next = { ...history.state };
      delete next.demo;
      history.replaceState(next, "");
    }
    localStorage.setItem("app_lang", l);
  }, lang);
  await page.goto(`/dashboard/alerts/${id}`);
}

test.beforeEach(async ({ page, baseURL }) => {
  await blockOutside(page, baseURL!);
});

test("demo chat starts with question 0, hides used suggestions, answers free text, keeps focus in input, and announces messages", async ({
  page,
}) => {
  await enterDemo(page, "delegate");
  await page.locator("#c1").click();
  await page.locator("#b-ai").click();

  await expect(page.locator("#dr")).toHaveClass(/\bopen\b/);
  await expect(page.locator("#dt")).toHaveText("Consultar IA");
  await expect(page.locator("#din")).toBeFocused();
  await expect(page.locator("#dplay")).toHaveCount(1);

  const chat = page.locator(".dr .chat");
  await expect(chat).toHaveAttribute("aria-live", "polite");
  await expect(chat.locator(".msg.u")).toHaveCount(1);
  await expect(chat.locator(".msg.u").first()).toHaveText("Per què té aquesta prioritat?");
  await expect(chat.locator(".msg:not(.u)").first()).toContainText("91%");

  await expect(page.locator(".dr .cmp .note")).toContainText("Demo mode:");
  await expect(page.locator("#dmic")).toBeVisible();

  const axe = await new AxeBuilder({ page }).include("#dr").analyze();
  expect(axe.violations).toEqual([]);

  // Asking both suggested questions removes them one by one.
  await expect(page.locator(".dr .sug button")).toHaveCount(2);
  await page.locator(".dr .sug button", { hasText: "Què li puc dir quan truqui?" }).click();
  await expect(page.locator(".dr .sug button")).toHaveCount(1);
  await expect(page.locator(".dr .sug button", { hasText: "Què li puc dir quan truqui?" })).toHaveCount(0);
  await expect(chat).toContainText("anestèsia");
  await expect(page.locator("#din")).toBeFocused();

  await page.locator(".dr .sug button", { hasText: "Quan hauria de tornar a comprar?" }).click();
  await expect(page.locator(".dr .sug")).toHaveCount(0);
  await expect(chat).toContainText("5 d’abril");

  // Empty submit focuses the input without adding a message.
  const countBefore = await chat.locator(".msg.u").count();
  await page.locator("#din").fill("   ");
  await page.locator('.dr .cmp button[type="submit"]').click();
  await expect(chat.locator(".msg.u")).toHaveCount(countBefore);
  await expect(page.locator("#din")).toBeFocused();

  // Typed question adds message + sample answer and keeps focus in the field.
  await page.locator("#din").fill("Com està l’estoc?");
  await page.keyboard.press("Enter");
  await expect(chat.locator(".msg.u")).toHaveCount(countBefore + 1);
  await expect(chat.locator(".msg.u").last()).toHaveText("Com està l’estoc?");
  await expect(chat.locator(".msg:not(.u)").last()).toContainText("Com està l’estoc?");
  await expect(page.locator("#din")).toHaveValue("");
  await expect(page.locator("#din")).toBeFocused();
});

test("typed HTML and markdown stay literal plain text and input enforces 500-character limit", async ({
  page,
}) => {
  await page.addInitScript(() => {
    (window as unknown as { __xss?: number }).__xss = 0;
  });
  await enterDemo(page, "delegate");
  await page.locator("#c1").click();
  await page.locator("#b-ai").click();

  const payload = '<img src=x onerror="window.__xss=1"> *negreta*';
  await page.locator("#din").fill(payload);
  await page.keyboard.press("Enter");

  const chat = page.locator(".dr .chat");
  await expect(chat.locator(".msg.u").last()).toHaveText(payload);
  await expect(chat.locator(".msg:not(.u)").last()).toContainText(payload);
  await expect(chat.locator("img")).toHaveCount(0);
  await expect(chat.locator("b")).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBe(0);

  // 500-character limit truncates longer input and echoed text.
  await expect(page.locator("#din")).toHaveAttribute("maxlength", "500");
  await page.locator("#din").fill("a".repeat(550));
  await expect(page.locator("#din")).toHaveValue("a".repeat(500));
  await page.keyboard.press("Enter");
  await expect(chat.locator(".msg.u").last()).toHaveText("a".repeat(500));
});

test("sample player auto-stops after 6s, mute hides listen buttons, and unmount clears playback timer", async ({
  page,
}) => {
  await page.clock.install();
  await enterDemo(page, "delegate");
  await page.locator("#c1").click();

  // Detail listen button plays and stops after 6 seconds.
  const detailPlay = page.locator("#lsn .play");
  await expect(detailPlay).toHaveText("Escoltar");
  await detailPlay.click();
  await expect(detailPlay).toHaveText("Aturar (mostra sense so)");
  await page.clock.fastForward(6_000);
  await expect(detailPlay).toHaveText("Escoltar");

  // Drawer listen button plays and stops after 6 seconds.
  await page.locator("#b-ai").click();
  const drawerPlay = page.locator("#dplay");
  await expect(drawerPlay).toHaveText("Escoltar resposta");
  await drawerPlay.click();
  await expect(drawerPlay).toHaveText("Aturar (mostra sense so)");
  await page.clock.fastForward(6_000);
  await expect(drawerPlay).toHaveText("Escoltar resposta");

  // Mute hides both drawer and detail listen buttons, unmute restores them.
  await expect(page.locator("#dmute")).toHaveAttribute("aria-pressed", "false");
  await page.locator("#dmute").click();
  await expect(page.locator("#dmute")).toHaveAttribute("aria-pressed", "true");
  await expect(drawerPlay).toHaveCount(0);
  await expect(detailPlay).toHaveCount(0);
  await page.locator("#dmute").click();
  await expect(drawerPlay).toBeVisible();
  await expect(detailPlay).toBeVisible();

  // Start playback and leave detail screen without waiting 6s: timer is cleared on unmount.
  await page.keyboard.press("Escape");
  await page.evaluate(() => {
    const active = new Set<number>();
    const origSet = window.setTimeout.bind(window);
    const origClear = window.clearTimeout.bind(window);
    const state = { active, cleared: 0 };
    (window as unknown as { __timer6s: typeof state }).__timer6s = state;
    window.setTimeout = ((fn: TimerHandler, ms?: number, ...args: unknown[]) => {
      const id = origSet(fn, ms, ...args);
      if (ms === 6000) active.add(id);
      return id;
    }) as typeof window.setTimeout;
    window.clearTimeout = ((id?: number) => {
      if (id !== undefined && active.delete(id)) state.cleared += 1;
      return origClear(id);
    }) as typeof window.clearTimeout;
  });
  await detailPlay.click();
  await expect(detailPlay).toHaveText("Aturar (mostra sense so)");
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __timer6s: { active: Set<number> } }).__timer6s.active.size))
    .toBe(1);
  await page.locator("main .back").click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect
    .poll(
      () => page.evaluate(() => (window as unknown as { __timer6s: { cleared: number } }).__timer6s.cleared),
      { timeout: 2000 },
    )
    .toBeGreaterThanOrEqual(1);
});

test("no server request and no Audio or speechSynthesis call in demo or signed-in preview", async ({
  page,
  baseURL,
}) => {
  await page.addInitScript(() => {
    const calls: string[] = [];
    (window as unknown as { __mediaCalls: string[] }).__mediaCalls = calls;
    window.Audio = function FakeAudio() {
      calls.push("Audio");
      return {} as HTMLAudioElement;
    } as unknown as typeof Audio;
    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      value: {
        speak: () => calls.push("speechSynthesis.speak"),
        cancel: () => {},
      },
    });
  });

  const writes: string[] = [];
  page.on("request", (req) => {
    const url = req.url();
    if (["POST", "PUT", "PATCH", "DELETE"].includes(req.method()) || url.includes("/api/ai")) {
      writes.push(`${req.method()} ${url}`);
    }
  });

  await enterDemo(page, "delegate");
  await page.locator("#c1").click();
  await page.locator("#lsn .play").click();
  await page.locator("#b-ai").click();
  await page.locator("#dplay").click();
  await page.locator(".dr .sug button").first().click();
  await page.locator("#din").fill("Com va?");
  await page.keyboard.press("Enter");

  expect(writes).toEqual([]);
  expect(await page.evaluate(() => (window as unknown as { __mediaCalls: string[] }).__mediaCalls)).toEqual(
    [],
  );

  // Signed-in preview: listen shows TTS toast, questions make no network writes or speech calls.
  const api = await mockApi(page, baseURL!);
  await openPreviewAlert(page, "1");
  const before = api.requests.length;

  await page.locator("#lsn .play").click();
  await expect(page.locator("#toast")).toHaveClass(/\bopen\b/);
  await expect(page.locator("#toast span")).toContainText("TTS estan desactivades");

  await page.locator("#b-ai").click();
  await page.locator("#dplay").click();
  await expect(page.locator("#toast span")).toContainText("TTS estan desactivades");
  await page.locator(".dr .sug button").first().click();
  await page.locator("#din").fill("Prova");
  await page.keyboard.press("Enter");

  expect(writes).toEqual([]);
  expect(api.requests.slice(before).filter((r) => r.method !== "GET" || r.path.includes("/ai"))).toEqual([]);
  expect(api.outside).toEqual([]);
  expect(await page.evaluate(() => (window as unknown as { __mediaCalls: string[] }).__mediaCalls)).toEqual(
    [],
  );
});

test("signed-in alert 3 with all optional fields null answers every question with no pageerror or raw keys", async ({
  page,
  baseURL,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(err.message));

  await mockApi(page, baseURL!);
  await openPreviewAlert(page, "3");
  await page.locator("#b-ai").click();

  const chat = page.locator(".dr .chat");
  await expect(chat.locator(".msg.u").first()).toHaveText("Per què té aquesta prioritat?");
  await page.locator(".dr .sug button", { hasText: "Què li puc dir quan truqui?" }).click();
  await page.locator(".dr .sug button", { hasText: "Quan hauria de tornar a comprar?" }).click();
  await page.locator("#din").fill("Pregunta lliure");
  await page.keyboard.press("Enter");

  expect(errors).toEqual([]);
  const messages = await chat.locator(".msg").allInnerTexts();
  expect(messages.length).toBe(8);
  for (const msg of messages) {
    expect(msg).not.toMatch(/\b(?:risk|customer_value|churn_type|ui)\./);
    expect(msg).not.toContain("L'explicació disponible");
  }
  await expect(chat).toContainText("tipus total");
  await expect(chat).toContainText("Sense data estimada visible");

  // Signed-in alert with combinat and explanation shows both cleanly, plus localized next purchase date.
  await page.keyboard.press("Escape");
  await page.locator("main .back").click();
  await page.locator("#t-rest").click();
  await page.locator("#c2").click();
  await page.locator("#b-ai").click();
  await expect(chat).toContainText("tipus combinat");
  await expect(chat).toContainText("Senyal inventat 002");
  await expect(chat).toContainText("La següent compra estimada és 17 de des.");
  await expect(chat).not.toContainText("2025-12-17");
});

test("changing language translates questions and answers already shown in demo", async ({ page }) => {
  await enterDemo(page, "delegate");
  await page.locator("#c1").click();
  await page.locator("#b-ai").click();

  await page.locator(".dr .sug button", { hasText: "Què li puc dir quan truqui?" }).click();
  await expect(page.locator(".dr .chat")).toContainText("anestèsia");

  await page.keyboard.press("Escape");
  await page.locator("#lang1").click();
  await page.locator("#b-ai").click();

  const chat = page.locator(".dr .chat");
  await expect(chat.locator(".msg.u").nth(0)).toHaveText("¿Por qué tiene esta prioridad?");
  await expect(chat.locator(".msg.u").nth(1)).toHaveText("¿Qué le digo cuando llame?");
  await expect(chat).toContainText("anestesia");
  await expect(chat).toContainText("19 de febrero");

  await page.keyboard.press("Escape");
  await page.locator("#lang2").click();
  await page.locator("#b-ai").click();
  expect(await chat.locator(".msg.u").nth(0).innerText()).toBe("Why does it have this priority?");
  await expect(chat.locator(".msg.u").nth(1)).toHaveText("What can I say when I call?");
  await expect(chat).toContainText("anaesthesia");
  await expect(chat).toContainText("19 February");
});

test("question voice flow (keyboard only): record, preview, 4s playback, discard restores #dmic, and 900ms send adds question 1", async ({
  page,
}) => {
  await page.clock.install();
  await enterDemo(page, "delegate");
  await page.locator("#c1").click();
  await page.locator("#b-ai").click();

  // Keyboard-only: open recorder from #dmic -> #recstop focused.
  await page.locator("#dmic").focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#recstop")).toBeFocused();
  await expect(page.locator("#dr .rec .t")).toHaveText("0:04");
  await expect(page.locator("#dr .wave.live i")).toHaveCount(44);
  await expect(page.locator('#dr .rec button[aria-label="Descartar àudio"]')).toBeVisible();

  // Stop -> preview (#recsend focused), toggle play preserving focus on #recplay, 4s auto-stop.
  await page.keyboard.press("Enter");
  await expect(page.locator("#recsend")).toBeFocused();
  await expect(page.locator("#dr .wave.pre i")).toHaveCount(44);
  const play = page.locator("#recplay");
  await expect(play).toHaveAttribute("aria-label", "Reproduir");
  await play.focus();
  await page.keyboard.press("Enter");
  await expect(play).toBeFocused();
  await expect(play).toHaveAttribute("aria-label", "Pausar");
  await expect(page.locator("#dr .wave.pp i")).toHaveCount(44);

  await page.clock.fastForward(4_000);
  await expect(play).toBeFocused();
  await expect(play).toHaveAttribute("aria-label", "Reproduir");
  await expect(page.locator("#dr .wave.pre i")).toHaveCount(44);

  // Discard returns to idle composer with focus back on #dmic and no added message.
  const msgCountBefore = await page.locator(".dr .chat .msg.u").count();
  await page.locator('#dr .rec button[aria-label="Descartar àudio"]').click();
  await expect(page.locator("#dmic")).toBeFocused();
  await expect(page.locator(".dr .chat .msg.u")).toHaveCount(msgCountBefore);

  // Record -> stop -> send: status stays focused during 900ms, then adds question 1 and focuses #din.
  await page.keyboard.press("Enter");
  await expect(page.locator("#recstop")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#recsend")).toBeFocused();
  await page.keyboard.press("Enter");

  const status = page.locator('#dr .rec[role="status"]');
  await expect(status).toHaveText("Transcrivint…");
  await expect(status).toBeFocused();

  await page.clock.fastForward(900);
  await expect(page.locator("#din")).toBeFocused();
  await expect(page.locator(".dr .chat .msg.u")).toHaveCount(msgCountBefore + 1);
  await expect(page.locator(".dr .chat .msg.u").last()).toHaveText("Què li puc dir quan truqui?");
  await expect(page.locator(".dr .sug button", { hasText: "Què li puc dir quan truqui?" })).toHaveCount(0);
});

test("question voice flow: blocks media APIs and network writes in demo and signed-in, and aborts cleanly on close or leave", async ({
  page,
  baseURL,
}) => {
  await page.addInitScript(() => {
    const calls: string[] = [];
    (window as unknown as { __mediaCalls: string[] }).__mediaCalls = calls;
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: async () => {
          calls.push("getUserMedia");
          throw new Error("Blocked mediaDevices");
        },
      },
    });
    window.MediaRecorder = function FakeRecorder() {
      calls.push("MediaRecorder");
      return {} as MediaRecorder;
    } as unknown as typeof MediaRecorder;
    window.Audio = function FakeAudio() {
      calls.push("Audio");
      return {} as HTMLAudioElement;
    } as unknown as typeof Audio;
  });

  const writes: string[] = [];
  page.on("request", (req) => {
    const url = req.url();
    if (["POST", "PUT", "PATCH", "DELETE"].includes(req.method()) || url.includes("/api/ai")) {
      writes.push(`${req.method()} ${url}`);
    }
  });

  await page.clock.install();
  await enterDemo(page, "delegate");
  await page.locator("#c1").click();
  await page.locator("#b-ai").click();
  await page.locator("#dmic").click();
  await page.locator("#recstop").click();
  await page.locator("#recsend").click();
  await expect(page.locator('#dr .rec[role="status"]')).toHaveText("Transcrivint…");

  // Close mid-transcription and navigate to alert 2: timer cleared, nothing written to either alert.
  await page.keyboard.press("Escape");
  await page.clock.fastForward(1_000);
  await page.locator("main .back").click();
  await page.locator("#c2").click();
  await page.locator("#b-ai").click();
  await expect(page.locator(".dr .chat .msg.u")).toHaveCount(1);

  await page.keyboard.press("Escape");
  await page.locator("main .back").click();
  await page.locator("#c1").click();
  await page.locator("#b-ai").click();
  await expect(page.locator(".dr .chat .msg.u")).toHaveCount(1);
  expect(writes).toEqual([]);
  expect(await page.evaluate(() => (window as unknown as { __mediaCalls: string[] }).__mediaCalls)).toEqual(
    [],
  );

  // Signed-in preview: #dmic shows STT disabled toast and does not start recording.
  const api = await mockApi(page, baseURL!);
  await openPreviewAlert(page, "1");
  const before = api.requests.length;
  await page.locator("#b-ai").click();
  await page.locator("#dmic").click();

  await expect(page.locator("#toast")).toHaveClass(/\bopen\b/);
  await expect(page.locator("#toast span")).toContainText("STT estan desactivades");
  await expect(page.locator("#recstop")).toHaveCount(0);
  expect(writes).toEqual([]);
  expect(api.requests.slice(before).filter((r) => r.method !== "GET" || r.path.includes("/ai"))).toEqual([]);
  expect(api.outside).toEqual([]);
  expect(await page.evaluate(() => (window as unknown as { __mediaCalls: string[] }).__mediaCalls)).toEqual(
    [],
  );
});

test("demo notices: 3 unread, announced to screen readers, mark read alone and read all update bell and hide button", async ({
  page,
}) => {
  await enterDemo(page, "delegate");

  const bell = page.locator("#bell");
  await expect(bell).toHaveAttribute("aria-label", "Notificacions, 3 sense llegir");
  await expect(bell.locator(".dot")).toHaveText("3");

  await bell.click();
  await expect(page).toHaveURL(/\/assistant$/);
  await expect(page.locator("html")).toHaveAttribute("data-dir", "fwd");
  await expect(page.locator(".asl .nl li")).toHaveCount(5);
  await expect(page.locator(".asl .nl li.un")).toHaveCount(3);
  await expect(page.locator("#n1 .sr")).toHaveText(" (no llegida)");

  const axeList = await new AxeBuilder({ page }).include("#main").analyze();
  expect(axeList.violations).toEqual([]);

  // Click unread notice 1 -> marks read, bell drops to 2, opens /assistant/1, back sets data-dir="back".
  await page.locator("#n1").click();
  await expect(page).toHaveURL(/\/assistant\/1$/);
  await expect(bell.locator(".dot")).toHaveText("2");
  await expect(bell).toHaveAttribute("aria-label", "Notificacions, 2 sense llegir");

  await page.locator(".asc .back").click();
  await expect(page).toHaveURL(/\/assistant$/);
  await expect(page.locator("html")).toHaveAttribute("data-dir", "back");
  await expect(page.locator("#n1").locator("..")).not.toHaveClass(/\bun\b/);
  await expect(page.locator(".asl .nl li.un")).toHaveCount(2);

  // Mark all read -> removes unread dots, bell dot disappears, button hides, focus moves to #main.
  const readAll = page.locator(".asl .dh button");
  await expect(readAll).toBeVisible();
  await readAll.click();
  await expect(readAll).toHaveCount(0);
  await expect(page.locator(".asl .nl li.un")).toHaveCount(0);
  await expect(bell.locator(".dot")).toHaveCount(0);
  await expect(bell).toHaveAttribute("aria-label", "Notificacions, 0 sense llegir");
  await expect(page.locator("#main")).toBeFocused();
});

test("assistant page shares conversation and mute state with the drawer, and links back to the alert", async ({
  page,
}) => {
  await page.clock.install();
  await enterDemo(page, "delegate");
  await page.locator("#c1").click();
  await page.locator("#b-ai").click();

  await page.locator("#din").fill("Pregunta des del calaix");
  await page.keyboard.press("Enter");
  await page.locator("#dmute").click();
  await expect(page.locator("#dmute")).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");

  await page.locator("#bell").click();
  await page.locator("#n1").click();
  await expect(page).toHaveURL(/\/assistant\/1$/);

  const axeChat = await new AxeBuilder({ page }).include("#main").analyze();
  expect(axeChat.violations).toEqual([]);

  // Conversation and shared mute carry over from the drawer.
  await expect(page.locator(".asc .chat .msg.u").last()).toHaveText("Pregunta des del calaix");
  await expect(page.locator(".asc #amute")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#aplay")).toHaveCount(0);

  await page.locator("#amute").click();
  await expect(page.locator("#aplay")).toBeVisible();
  await page.locator("#aplay").click();
  await expect(page.locator("#aplay")).toHaveText("Aturar (mostra sense so)");
  await page.clock.fastForward(6_000);
  await expect(page.locator("#aplay")).toHaveText("Escoltar resposta");

  // "Veure alerta" goes to alert detail and missing alert shows alert_missing state.
  await page.locator('.asc .chh a.btn[href="/dashboard/alerts/1?demo=delegate"]').click();
  await expect(page).toHaveURL(/\/dashboard\/alerts\/1$/);

  await page.goto("/assistant/9999");
  await expect(page.locator(".asc .state h2")).toHaveText("Aquesta alerta no existeix");
});

test("demo read marks stay isolated per delegate (900) and new delegate shows empty notices without bell number", async ({
  page,
}) => {
  await enterDemo(page, "delegate");

  // Switch to delegate 1 (notices 900..903, 2 unread).
  await page.locator("#flt").click();
  await page.locator("#del").selectOption("1");
  await page.keyboard.press("Escape");
  await expect(page.locator("#bell .dot")).toHaveText("2");

  await page.locator("#bell").click();
  await page.locator("#n900").click();
  await expect(page.locator("#bell .dot")).toHaveText("1");

  // Switch to delegate 3 (also has notice 900): notice 900 is still unread.
  await page.locator(".asc .back").click();
  await page.locator(".asl .back").click();
  await page.locator("#flt").click();
  await page.locator("#del").selectOption("3");
  await page.keyboard.press("Escape");
  await expect(page.locator("#bell .dot")).toHaveText("2");
  await page.locator("#bell").click();
  await expect(page.locator("#n900").locator("..")).toHaveClass(/\bun\b/);

  // New delegate has no bell badge and /assistant shows empty state.
  await page.locator(".asl .back").click();
  await page.locator("#flt").click();
  await page.locator("#del").selectOption("new");
  await page.keyboard.press("Escape");
  await expect(page.locator("#bell .dot")).toHaveCount(0);
  await page.locator("#bell").click();
  await expect(page.locator(".asl .state h2")).toHaveText("No hi ha notificacions");
});

test("signed-in notices: 0, 1 and 40 rows, one notice per alert without emoji, plain text, failed poll keeps list and 60s poll preserves read marks", async ({
  page,
  baseURL,
}) => {
  type RawNotice = {
    id: number;
    agent_id: number;
    alert_id: string;
    title: string;
    body: string;
    created_at: string;
    read_at: string | null;
  };
  let mockNotices: RawNotice[] = [];
  let failNotices = false;
  const writes: string[] = [];

  await page.clock.install();
  await mockApi(page, baseURL!);
  await page.route(
    (url) => url.pathname === "/api/notifications",
    async (route) => {
      if (route.request().method() !== "GET") {
        writes.push(`${route.request().method()} ${route.request().url()}`);
      }
      if (failNotices) {
        await route.fulfill({ status: 500, json: { detail: "fail" } });
        return;
      }
      await route.fulfill({ json: mockNotices });
    },
  );
  page.on("request", (req) => {
    if (["POST", "PUT", "PATCH", "DELETE"].includes(req.method())) {
      writes.push(`${req.method()} ${req.url()}`);
    }
  });

  // 0 notices
  await seedSession(page, "sales_delegate");
  await page.addInitScript(() => {
    sessionStorage.removeItem("keepinibsa.demo");
    if (history.state && typeof history.state === "object" && "demo" in history.state) {
      const next = { ...history.state };
      delete next.demo;
      history.replaceState(next, "");
    }
    localStorage.setItem("app_lang", "ca");
  });
  await page.goto("/assistant");
  await expect(page.locator(".asl .state h2")).toHaveText("No hi ha notificacions");
  await expect(page.locator("#bell .dot")).toHaveCount(0);

  // 1 notice with leading emoji, HTML tags in text, plus an older duplicate row for same alert_id.
  mockNotices = [
    {
      id: 10,
      agent_id: 1,
      alert_id: "1",
      title: "🔔 <b>Antiga</b>",
      body: "Cos antic",
      created_at: "2025-12-28T08:00:00Z",
      read_at: null,
    },
    {
      id: 11,
      agent_id: 1,
      alert_id: "1",
      title: "🚨 <b>Nou avís</b> <img src=x>",
      body: "<i>Cos pla</i> *no rich*",
      created_at: "2025-12-28T10:00:00Z",
      read_at: null,
    },
  ];
  await page.clock.fastForward(60_000);
  await expect(page.locator(".asl .nl li")).toHaveCount(1);
  await expect(page.locator("#n11 b")).toContainText("<b>Nou avís</b> <img src=x>");
  await expect(page.locator("#n11")).not.toContainText("🔔");
  await expect(page.locator("#n11")).not.toContainText("🚨");
  await expect(page.locator("#n11 span")).toHaveText("<i>Cos pla</i> *no rich*");
  await expect(page.locator("#n11 img")).toHaveCount(0);
  await expect(page.locator("#bell .dot")).toHaveText("1");

  // Mark notice 11 read, fail next poll (list stays as it is), then succeed next poll (stays read, 0 writes).
  await page.locator("#n11").click();
  await expect(page).toHaveURL(/\/assistant\/1$/);
  await page.locator(".asc .back").click();
  await expect(page.locator("#n11").locator("..")).not.toHaveClass(/\bun\b/);
  await expect(page.locator("#bell .dot")).toHaveCount(0);

  failNotices = true;
  await page.clock.fastForward(60_000);
  await expect(page.locator(".asl .nl li")).toHaveCount(1);
  await expect(page.locator("#n11").locator("..")).not.toHaveClass(/\bun\b/);

  // Succeed poll with 40 notices (plus notice 11 still present -> stays read; mark all stays read after poll).
  failNotices = false;
  mockNotices = [
    mockNotices[1],
    ...Array.from({ length: 39 }, (_, i) => ({
      id: 100 + i,
      agent_id: 1,
      alert_id: String(i + 2),
      title: `Avís ${i + 2}`,
      body: `Detall ${i + 2}`,
      created_at: "2025-12-28T09:00:00Z",
      read_at: null,
    })),
  ];
  await page.clock.fastForward(60_000);
  await expect(page.locator(".asl .nl li")).toHaveCount(40);
  await expect(page.locator("#n11").locator("..")).not.toHaveClass(/\bun\b/);
  await expect(page.locator("#bell .dot")).toHaveText("39");

  await page.locator(".asl .dh button").click();
  await expect(page.locator(".asl .nl li.un")).toHaveCount(0);
  await expect(page.locator("#bell .dot")).toHaveCount(0);

  await page.clock.fastForward(60_000);
  await expect(page.locator(".asl .nl li.un")).toHaveCount(0);
  await expect(page.locator("#bell .dot")).toHaveCount(0);
  expect(writes).toEqual([]);
});

test("signed-in /assistant keeps heading and back link with ListSkeleton while first /notifications request is held back", async ({
  page,
  baseURL,
}) => {
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });

  await mockApi(page, baseURL!);
  await page.route(
    (url) => url.pathname === "/api/notifications",
    async (route) => {
      await pending;
      await route.fulfill({
        json: [
          {
            id: 50,
            agent_id: 1,
            alert_id: "1",
            title: "Avís carregat",
            body: "Detall carregat",
            created_at: "2025-12-29T10:00:00Z",
            read_at: null,
          },
        ],
      });
    },
  );
  await seedSession(page, "sales_delegate");
  await page.addInitScript(() => {
    localStorage.setItem("app_lang", "ca");
  });

  await page.goto("/assistant");
  await expect(page.locator(".asl .back")).toBeVisible();
  await expect(page.locator(".asl h1")).toHaveText("Notificacions");
  await expect(page.locator(".asl .row .sk").first()).toBeVisible();
  await expect(page.locator(".asl .state")).toHaveCount(0);

  release();
  await expect(page.locator("#n50")).toBeVisible();
  await expect(page.locator(".asl .row .sk")).toHaveCount(0);
});

test("signed-in /assistant shows error with Retry when first /notifications fails and keeps loaded rows if later 60s poll fails", async ({
  page,
  baseURL,
}) => {
  let fail = true;
  await page.clock.install();
  await mockApi(page, baseURL!);
  await page.route(
    (url) => url.pathname === "/api/notifications",
    async (route) => {
      if (fail) {
        await route.fulfill({ status: 500, json: { detail: "fail" } });
        return;
      }
      await route.fulfill({
        json: [
          {
            id: 51,
            agent_id: 1,
            alert_id: "1",
            title: "Avís recuperat",
            body: "Després de reintentar",
            created_at: "2025-12-29T10:00:00Z",
            read_at: null,
          },
        ],
      });
    },
  );
  await seedSession(page, "sales_delegate");
  await page.addInitScript(() => {
    localStorage.setItem("app_lang", "ca");
  });

  await page.goto("/assistant");
  await expect(page.locator(".asl .back")).toBeVisible();
  await expect(page.locator(".asl h1")).toHaveText("Notificacions");
  await expect(page.locator(".asl .state h2")).toHaveText("No s’han pogut carregar les alertes");
  await expect(page.locator(".asl .row .sk")).toHaveCount(0);

  fail = false;
  await page.locator(".asl .state button").click();
  await expect(page.locator("#n51")).toBeVisible();
  await expect(page.locator(".asl .state")).toHaveCount(0);

  // A subsequent background poll failure preserves the already-loaded rows.
  fail = true;
  await page.clock.fastForward(60_000);
  await expect(page.locator("#n51")).toBeVisible();
  await expect(page.locator(".asl .state")).toHaveCount(0);
});

test("signed-in /assistant shows empty state once /notifications answers with zero rows", async ({
  page,
  baseURL,
}) => {
  const api = await mockApi(page, baseURL!);
  api.mode = "empty";
  await seedSession(page, "sales_delegate");
  await page.addInitScript(() => {
    localStorage.setItem("app_lang", "ca");
  });

  await page.goto("/assistant");
  await expect(page.locator(".asl .state h2")).toHaveText("No hi ha notificacions");
  await expect(page.locator(".asl .row .sk")).toHaveCount(0);
});

test("signed-in changing delegate shows ListSkeleton rather than empty state before new /notifications answers", async ({
  page,
  baseURL,
}) => {
  let releaseSecond!: () => void;
  const secondPending = new Promise<void>((resolve) => {
    releaseSecond = resolve;
  });

  await mockApi(page, baseURL!);
  await page.route(
    (url) => url.pathname === "/api/notifications",
    async (route) => {
      const id = new URL(route.request().url()).searchParams.get("agent_id");
      if (id === "2") {
        await secondPending;
        await route.fulfill({ json: [] });
        return;
      }
      await route.fulfill({
        json: [
          {
            id: 60,
            agent_id: 1,
            alert_id: "1",
            title: "Avís del primer delegat",
            body: "Cos",
            created_at: "2025-12-29T10:00:00Z",
            read_at: null,
          },
        ],
      });
    },
  );
  await seedSession(page, "regional_manager"); // only a manager has several delegates
  await page.addInitScript(() => {
    localStorage.setItem("app_lang", "ca");
  });

  await page.goto("/dashboard");
  await page.locator("#flt").click();
  await page.locator("#del").selectOption("2");
  await page.keyboard.press("Escape");

  await page.locator("#bell").click();
  await expect(page).toHaveURL(/\/assistant$/);
  await expect(page.locator(".asl h1")).toHaveText("Notificacions");
  await expect(page.locator(".asl .row .sk").first()).toBeVisible();
  await expect(page.locator(".asl .state")).toHaveCount(0);

  releaseSecond();
  await expect(page.locator(".asl .state h2")).toHaveText("No hi ha notificacions");
  await expect(page.locator(".asl .row .sk")).toHaveCount(0);
});

test("signed-in /assistant shows error with Retry when /agents fails and empty state when /agents returns []", async ({
  page,
  baseURL,
}) => {
  await mockApi(page, baseURL!);
  let agentsState: "error" | "empty" | "ok" = "error";
  await page.route(
    (url) => url.pathname === "/api/agents",
    async (route) => {
      if (agentsState === "error") {
        await route.fulfill({ status: 500, json: { detail: "fail" } });
        return;
      }
      if (agentsState === "empty") {
        await route.fulfill({ json: [] });
        return;
      }
      await route.fallback();
    },
  );
  await seedSession(page, "sales_delegate");
  await page.addInitScript(() => {
    localStorage.setItem("app_lang", "ca");
  });

  // 1. /agents fails -> error box with Retry, then Retry recovers to notices
  await page.goto("/assistant");
  await expect(page.locator(".asl .state h2")).toHaveText("No s’han pogut carregar les alertes");
  await expect(page.locator(".asl .row .sk")).toHaveCount(0);
  const retryBtn = page.locator(".asl .state button");
  await expect(retryBtn).toBeVisible();

  agentsState = "ok";
  await retryBtn.click();
  await expect(page.locator(".asl .nl li").first()).toBeVisible();

  // 2. /agents returns [] -> empty state instead of infinite skeleton
  agentsState = "empty";
  await page.goto("/assistant");
  await expect(page.locator(".asl .state h2")).toHaveText("No hi ha notificacions");
  await expect(page.locator(".asl .row .sk")).toHaveCount(0);
});
