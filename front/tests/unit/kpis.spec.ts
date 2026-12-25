import { readFileSync } from "node:fs";

import { expect, test } from "@playwright/test";

import { halfEven, kpisOf, meanResponseHours, scoreCounts } from "@/domain/kpis";
import type { Alert, Kpis } from "@/domain/types";

type Vector = {
  total: number;
  attended: number;
  dismissed: number;
  high: number;
  overdue: number;
  responseHours: number | null;
  expected: {
    attendedRate: number;
    dismissalRate: number;
    executionScore: number;
    status: Kpis["status"];
  };
};

const file = new URL("../../../back/tests/kpi_vectors.json", import.meta.url);
const vectors: Vector[] = JSON.parse(readFileSync(file, "utf8"));

function alert(over: Partial<Alert>): Alert {
  return {
    id: "1",
    clinicId: "1",
    clinicName: "Clinic",
    delegateId: "1",
    community: null,
    priority: "medium",
    churn: 0,
    propensity: 0,
    value: "medium",
    type: { kind: "total" },
    status: "pending",
    lastOrder: null,
    expected: null,
    overdue: false,
    isNew: false,
    history: [],
    ...over,
  };
}

test("the shared vectors, rounding halves to even as the API does", () => {
  for (const { expected, ...counts } of vectors) {
    const { attendedRate, dismissalRate, score, status } = scoreCounts(counts, halfEven);
    expect(
      { attendedRate, dismissalRate, executionScore: score, status },
      JSON.stringify(counts),
    ).toEqual(expected);
  }
});

test("halfEven", () => {
  expect([0.5, 1.5, 2.5, 12.5, 2.4, 2.6].map(halfEven)).toEqual([0, 2, 2, 12, 2, 3]);
});

test("closed alerts are neither high risk nor overdue, and churn is over all", () => {
  const closed = { priority: "high", overdue: true } as const;
  const list = [
    alert({ priority: "high", overdue: true, churn: 81 }),
    alert({ ...closed, status: "attended", churn: 40 }),
    alert({ ...closed, status: "dismissed", churn: 40 }),
    alert({ status: "attended", overdue: null, churn: 41 }),
  ];
  expect(kpisOf(list, halfEven, 12)).toMatchObject({
    total: 4,
    pending: 1,
    attended: 2,
    dismissed: 1,
    high: 1,
    overdue: 1,
    responseHours: 12,
    churn: 51, // 50.5: Math.round, whatever rounds the rest
  });
});

test("unknown overdue and unknown hours give no penalty and stay unknown", () => {
  const list = [alert({ status: "attended" }), alert({ overdue: null })];
  expect(kpisOf(list, halfEven, null)).toMatchObject({
    overdue: null,
    responseHours: null,
    score: 50,
  });
});

test("an empty list", () => {
  expect(kpisOf([], halfEven, null)).toMatchObject({
    total: 0,
    overdue: 0,
    attendedRate: 0,
    dismissalRate: 0,
    score: 0,
    churn: 0,
  });
  expect(meanResponseHours([])).toBeNull();
});

test("the mean response time counts attended alerts with hours, to one decimal", () => {
  const attended = (responseHours: number | null) => alert({ status: "attended", responseHours });
  const list = [attended(1), attended(1), attended(2), attended(null), alert({ responseHours: 90 })];
  expect(meanResponseHours(list)).toBe(1.3);
});

test("one decimal as Python rounds it: by the exact value, a tie to even", () => {
  const mean = (...hours: number[]) =>
    meanResponseHours(hours.map((h) => alert({ status: "attended", responseHours: h })));
  expect([0.15, 0.35, 0.25, 0.75].map((h) => mean(h))).toEqual([0.1, 0.3, 0.2, 0.8]);
  expect(mean(1, 1, 2)).toBe(1.3);
});
