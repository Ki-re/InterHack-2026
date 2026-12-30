import { readFileSync } from "node:fs";

import { expect, test } from "@playwright/test";

import { daysBetween, formatDay, noDoubleStop, toDate } from "@/domain/dates";
import { lateness, lead, say, text, why, type Speaker } from "@/domain/sentences";
import type { Alert, Sentence } from "@/domain/types";
import { format } from "@/lib/format";

const languages = ["ca", "es", "en"] as const;
const today = new Date(2026, 4, 12);

/** Like `t()`, but an unknown key fails. */
function speaker(language: Speaker["language"]): Speaker {
  const file = new URL(`../../src/locales/${language}.json`, import.meta.url);
  const strings = JSON.parse(readFileSync(file, "utf8"));
  const t: Speaker["t"] = (key, params) => {
    const found = key.split(".").reduce((node, part) => node?.[part], strings);
    expect(typeof found, `${language}: ${key}`).toBe("string");
    return format(found, params);
  };
  return { t, today, language };
}

test("offsets and day counts are whole across clock changes", () => {
  expect(toDate(today, -82).getHours()).toBe(12);
  for (const [month, day] of [
    [2, 27],
    [9, 23],
  ]) {
    const from = new Date(2026, month, day, 23);
    expect(daysBetween(from, new Date(2026, month, day + 4, 1))).toBe(4);
    expect(daysBetween(from, toDate(from, -4))).toBe(-4);
  }
});

test("only a double full stop is collapsed", () => {
  expect(noDoubleStop("el 19 de febr.. Ja")).toBe("el 19 de febr. Ja");
  expect(noDoubleStop("el *19 de febr.*.")).toBe("el *19 de febr.*");
  expect(noDoubleStop("Un moment... … fi.")).toBe("Un moment... … fi.");
});

const alert: Alert = {
  id: "1",
  clinicId: "1",
  clinicName: "Clinic",
  delegateId: "1",
  community: null,
  priority: "high",
  churn: 91,
  propensity: 34,
  value: "high",
  type: { kind: "total" },
  status: "pending",
  lastOrder: -82,
  expected: -37,
  overdue: null,
  isNew: false,
  history: [],
};
const demo: Alert = { ...alert, family: "needles", cadence: 45 };
const growing = { ...demo, expected: 2, orders: [-12, -36, -63, -94] };

test('"19 de febr." never has two full stops', () => {
  const offset = daysBetween(today, new Date(2026, 1, 19));
  for (const language of ["ca", "es"] as const) {
    const date = formatDay(today, offset, language);
    for (const a of [
      { ...demo, expected: offset, lastOrder: offset },
      { ...alert, expected: offset, lastOrder: offset },
    ]) {
      const said = say(a)
        .map((s) => text(s, speaker(language)))
        .join(" ");
      expect(said).not.toMatch(/\.\*?\./);
    }
    const due = text({ key: "ui.why.due", params: { ofFamily: "x", expected: { day: offset } } }, speaker(language));
    expect(due).toContain(date);
    expect(due).not.toContain("..");
  }
});

test("which sentence, in which words", () => {
  const keys = (list: (Sentence | null)[]) => list.map((s) => s?.key);
  expect(keys(say(demo))).toEqual(["ui.say.rhythm", "ui.say.gone"]);
  const cases: [Alert, string][] = [
    [demo, "ui.why.late"],
    [growing, "ui.why.growing"],
    [{ ...demo, expected: -3 }, "ui.why.slightly_late"],
    [{ ...demo, expected: 4 }, "ui.why.due"],
    [alert, "ui.real.say_late"],
    [{ ...alert, expected: 4 }, "ui.real.say_due"],
    [{ ...alert, lastOrder: null }, "ui.real.no_last_late"],
    [{ ...alert, lastOrder: null, expected: 4 }, "ui.real.no_last_due"],
    [{ ...alert, expected: null }, "ui.real.no_expected"],
    [{ ...alert, lastOrder: null, expected: null }, "ui.real.no_dates"],
  ];
  for (const [a, key] of cases) expect(why(a).key).toBe(key);

  expect(text(say(demo)[0], speaker("ca"))).toBe("Compra agulles cada *45 dies*.");
  expect(text(lateness({ ...alert, expected: -1 })!, speaker("en"))).toBe("1 day late");
  expect(keys([lateness({ ...alert, expected: 1 }), lateness({ ...alert, expected: 4 })])).toEqual([
    "ui.lateness.due_one",
    "ui.lateness.due_other",
  ]);
  expect(lateness({ ...alert, expected: null })).toBeNull();

  expect(lead(alert)).toEqual({ key: "ui.lateness.col_late_other", params: { n: 37 } });
  expect(lead({ ...alert, expected: 1 })?.key).toBe("ui.lateness.col_due_one");
  expect(lead({ ...alert, expected: null })).toBeNull();
  const handled: Alert = { ...alert, status: "attended", history: [{ day: -3, parts: [] }] };
  expect(lead(handled)).toEqual({ key: "dashboard.table.row.attended", params: { date: { day: -3 } } });
});

test("every sentence resolves in the three languages with no placeholder left", () => {
  const alerts = [demo, growing, { ...demo, expected: -3 }, { ...demo, expected: 1 }, alert];
  alerts.push({ ...alert, expected: 4 }, { ...alert, expected: null }, { ...alert, expected: -1 });
  alerts.push({ ...alert, status: "dismissed" });
  for (const language of languages) {
    for (const a of alerts) {
      for (const s of [...say(a), why(a), lateness(a), lead(a)]) {
        if (s) expect(text(s, speaker(language))).not.toContain("{{");
      }
    }
  }
});
