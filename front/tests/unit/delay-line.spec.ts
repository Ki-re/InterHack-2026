import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { expect, test } from "@playwright/test";

import { DelayLine, lateLine } from "@/components/ui/delay-line";
import type { Speaker } from "@/domain/sentences";
import type { Alert } from "@/domain/types";
import { format } from "@/lib/format";

const today = new Date(2026, 4, 12);

function speaker(language: Speaker["language"] = "ca"): Speaker {
  const file = new URL(`../../src/locales/${language}.json`, import.meta.url);
  const strings = JSON.parse(readFileSync(file, "utf8"));
  const t: Speaker["t"] = (key, params) => {
    const found = key.split(".").reduce((node, part) => node?.[part], strings);
    expect(typeof found, `${language}: ${key}`).toBe("string");
    return format(found, params);
  };
  return { t, today, language };
}

const base: Alert = {
  id: "1",
  clinicId: "1",
  clinicName: "Clínica de prova",
  delegateId: "1",
  community: null,
  priority: "high",
  churn: 80,
  propensity: 40,
  value: "high",
  type: { kind: "total" },
  status: "pending",
  lastOrder: -57,
  expected: -12,
  overdue: null,
  isNew: false,
  history: [],
};

test("lateLine returns null for null dates and non-late alerts (0 days)", () => {
  const sp = speaker("ca");
  expect(lateLine({ ...base, lastOrder: null, expected: null }, sp)).toBeNull();
  expect(lateLine({ ...base, expected: null }, sp)).toBeNull();
  expect(lateLine({ ...base, lastOrder: null }, sp)).toBeNull();
  expect(lateLine({ ...base, lastOrder: -45, expected: 0 }, sp)).toBeNull();
  expect(lateLine({ ...base, lastOrder: -55, expected: -10 }, sp)).toBeNull();
});

test("lateLine handles 12, 37, 167 and 537 days late", () => {
  const sp = speaker("ca");

  // 12 days late (signed in): tight, first stretch uses model label and keeps 45
  const d12 = lateLine({ ...base, lastOrder: -57, expected: -12 }, sp)!;
  expect(d12.segments.map((s) => s.length)).toEqual([45, 12]);
  expect(d12.segments[0].label).toBe("Previsió del model");
  expect(d12.segments[1].label).toBe("12 dies de retard");
  expect(d12.className).toContain("tight");

  // 37 days late (demo): room, keeps cadence 45 and usual rhythm label
  const d37 = lateLine({ ...base, lastOrder: -82, expected: -37, cadence: 45, family: "anaesthesia" }, sp)!;
  expect(d37.segments.map((s) => s.length)).toEqual([45, 37]);
  expect(d37.className).toContain("room");
  expect(d37.ariaLabel).not.toContain("..");

  // 167 and 537 days late (signed in): red stretch dominates while first stretch has room for labels
  const d167 = lateLine({ ...base, lastOrder: -212, expected: -167 }, sp)!;
  expect(d167.segments[0].length).toBeGreaterThan(45);
  expect(d167.segments[1].length).toBe(167);
  expect(d167.segments[1].length).toBeGreaterThan(d167.segments[0].length);
  expect(d167.segments[0].label).toBe("Previsió del model");
  expect(d167.className).toContain("room");

  const d537 = lateLine({ ...base, lastOrder: -582, expected: -537 }, sp)!;
  expect(d537.segments[0].length).toBeGreaterThan(45);
  expect(d537.segments[1].length).toBe(537);
  expect(d537.segments[1].length).toBeGreaterThan(d537.segments[0].length);
  expect(d537.segments[0].label).toBe("Previsió del model");
  expect(d537.className).toContain("room");
});

test("DelayLine renders segments, points and accessible role", () => {
  const props = lateLine({ ...base, lastOrder: -82, expected: -37, cadence: 45, family: "anaesthesia" }, speaker("ca"))!;
  const html = renderToStaticMarkup(createElement(DelayLine, props));
  expect(html).toContain('role="img"');
  expect(html).toContain('aria-label="');
  expect(html).toContain("--g:minmax(0,45fr) minmax(0,37fr)");
  expect(html).toContain("45 dies");
  expect(html).toContain(", el ritme habitual");
  expect(html).toContain("37 dies de retard");
  expect(html).toContain('class="d x"');
  expect(html).toContain('class="d z"');
});

test("lateLine uses Data date when referenceDate differs from visitor calendar day across ca, es, and en", () => {
  const stale = new Date(2025, 11, 29, 12);
  for (const [lang, expectedLabel, spoken] of [
    ["ca", "Data de les dades", "En la data de les dades, "],
    ["es", "Fecha de los datos", "En la fecha de los datos, "],
    ["en", "Data date", "On the date of the data, "],
  ] as const) {
    const sp = { ...speaker(lang), today: stale };
    const props = lateLine(
      { ...base, lastOrder: -82, expected: -37 },
      sp,
      { referenceDate: stale },
    )!;
    expect(props.points[props.points.length - 1].title).toBe(expectedLabel);
    expect(props.ariaLabel).toContain(spoken);
  }

  // When referenceDate is omitted (demo) or matches visitor day, keep "Today" label
  const now = new Date();
  const demoProps = lateLine({ ...base, lastOrder: -82, expected: -37, cadence: 45, family: "anaesthesia" }, speaker("ca"))!;
  expect(demoProps.points[demoProps.points.length - 1].title).toBe("Avui");
  const todayRefProps = lateLine(
    { ...base, lastOrder: -82, expected: -37 },
    { ...speaker("en"), today: now },
    { referenceDate: now },
  )!;
  expect(todayRefProps.points[todayRefProps.points.length - 1].title).toBe("Today");
});
