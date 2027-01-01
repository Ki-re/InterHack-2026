import { expect, test } from "@playwright/test";

import { daysBetween } from "@/domain/dates";
import { alertsOf } from "@/domain/levels";
import { lead } from "@/domain/sentences";
import type { Alert, Level } from "@/domain/types";
import type { AlertExecution, ExecutionKpis } from "@/types/regional-dashboard";
import { alertsWeekAgo, delegateData, realKpis, regionalData } from "@/workspace/adapters";

import { agentRows, alertRows, regionalResponse } from "../support/api";

const NOW = new Date("2026-05-12T09:00:00Z");
const DAY = 86_400_000;

const delegate = (id: number) => delegateData(alertRows[id], agentRows, String(id), NOW);

test("the rows of a delegate: days from the reference date, unknown where nothing says", () => {
  const { alerts, today, referenceDate, org } = delegate(1);
  expect(referenceDate).toEqual(new Date(2025, 11, 29, 12));
  expect(today).toEqual(referenceDate);
  expect(alerts).toHaveLength(alertRows[1].length);

  const byId = (id: string) => alerts.find((a) => a.id === id)!;
  expect(byId("5")).toMatchObject({
    clinicName: "Clínica Dental $& Associats",
    expected: -537,
    lastOrder: -582,
    type: { kind: "product", label: "4566" },
  });
  expect(byId("1").type).toEqual({ kind: "total" });
  expect(byId("2").type).toEqual({ kind: "combined" });
  expect(byId("3")).toMatchObject({ lastOrder: null, expected: null, history: [] });
  expect(byId("1")).toMatchObject({
    delegateId: "1",
    community: null,
    overdue: null,
    responseHours: null,
    explanation: "Senyal inventat 001: el ritme de compra ha baixat.",
  });

  expect(byId("6").history).toEqual([
    {
      day: -17,
      parts: ["phone", "answered", "result_positive"].map((k) => ({ key: `changelog.${k}` })),
      note: "Nota inventada",
    },
    { day: -17, parts: [{ key: "changelog.event_closed" }] },
  ]);
  expect(byId("7").history).toEqual([
    { day: -18, parts: [{ key: "changelog.event_dismissed" }], note: "Motiu inventat" },
  ]);
  expect(realKpis(alerts)).toMatchObject({ overdue: null, responseHours: null });

  expect(org.zones).toEqual(["south", "east"]);
  expect(org.managers).toEqual([
    { id: "11", name: "", zone: "south" },
    { id: "12", name: "", zone: "east" },
  ]);
  expect(org.delegates[2]).toEqual({ id: "3", name: "Delegat de prova 3", managerId: "12" });
});

test("a handled date: dismissedAt alone, or none at all", () => {
  const [row] = alertRows[1];
  const rows = [
    { ...row, id: "a", status: "dismissed" as const, dismissedAt: "2025-12-20T09:00:00" },
    { ...row, id: "b", status: "attended" as const },
  ];
  const [dismissed, attended] = delegateData(rows, agentRows, "1", NOW).alerts;
  expect(lead(dismissed)?.params).toEqual({ date: { day: -9 } });
  expect(attended.history).toEqual([]);
  expect(lead(attended)).toEqual({ key: "dashboard.table.row.attended", params: {} });
});

test("the history is newest first, and its newest entry is the handled date", () => {
  const rows = [
    {
      ...alertRows[1][0],
      status: "attended" as const,
      interactions: [
        { id: "i", handledBy: "other" as const, keepOpen: false, submittedAt: "2025-12-10T09:00:00" },
      ],
      events: [
        { id: "e2", type: "closed" as const, timestamp: "2025-12-20T09:00:00" },
        { id: "e1", type: "reopened" as const, timestamp: "2025-12-15T09:00:00" },
      ],
    },
  ];
  const [alert] = delegateData(rows, agentRows, "1", NOW).alerts;
  expect(alert.history.map((h) => [h.day, h.parts[0].key])).toEqual([
    [-9, "changelog.event_closed"],
    [-14, "changelog.event_reopened"],
    [-19, "changelog.other"],
  ]);
  expect(lead(alert)?.params).toEqual({ date: { day: -9 } });
});

test("an empty list, and the real date when no alert says where the data stops", () => {
  expect(delegate(3)).toMatchObject({ alerts: [], today: NOW, referenceDate: undefined });
});

test("the reference date is an ISO date or date-time; anything else is missing", () => {
  const reference = (value: unknown) => {
    const alertContextJson = JSON.stringify({ inference_reference_date: value });
    const rows = [{ ...alertRows[1][0], alertContextJson }];
    return delegateData(rows, agentRows, "1", NOW).referenceDate;
  };
  const day = new Date(2025, 11, 29, 12);
  expect(reference("2025-12-29")).toEqual(day);
  // the latest of all the rows, wherever it is
  const dated = ["2025-12-01", "2025-12-29", "2025-12-15"].map((date) => ({
    ...alertRows[1][0],
    alertContextJson: JSON.stringify({ inference_reference_date: date }),
  }));
  expect(delegateData(dated, agentRows, "1", NOW).referenceDate).toEqual(day);
  expect(reference("2025-12-29T23:30:00")).toEqual(day);
  expect(reference("2025-12-29 00:00:00.123456+00:00")).toEqual(day);
  for (const bad of ["29/12/2025", "2025-13-01", "2025-02-30", "2025-12-29x", "", 2025, null]) {
    expect(reference(bad), String(bad)).toBeUndefined();
  }
  const broken = [{ ...alertRows[1][0], alertContextJson: "{" }];
  expect(delegateData(broken, agentRows, "1", NOW).referenceDate).toBeUndefined();
});

test("without a reference date or generatedAt the regional offsets count from now", () => {
  const data = regionalData({ ...regionalResponse, referenceDate: undefined, generatedAt: "" }, NOW);
  expect(data.today).toEqual(NOW);
  expect(data.referenceDate).toBeUndefined();
  expect(data.alerts[0].expected).toBe(daysBetween(NOW, new Date(2025, 6, 15)));
});

test("regional offsets count from the reference date; handled alerts keep their date", () => {
  const { alerts, today } = regionalData(regionalResponse, NOW);
  expect(today).toEqual(new Date(2025, 11, 29, 12));
  const byId = (id: string) => alerts.find((a) => a.id === id)!;
  expect(byId("1009")).toMatchObject({ expected: -537, lastOrder: -582 });
  expect(byId("1002").history).toEqual([{ day: -17, parts: [{ key: "changelog.event_closed" }] }]);
  expect(byId("1006").history).toEqual([
    { day: -18, parts: [{ key: "changelog.event_dismissed" }] },
  ]);
});

/** The KPI block of a list under the names of the API. */
function block(alerts: Alert[]): ExecutionKpis {
  const k = realKpis(alerts);
  return {
    totalAlerts: k.total,
    pendingAlerts: k.pending,
    attendedAlerts: k.attended,
    dismissedAlerts: k.dismissed,
    attendedRate: k.attendedRate,
    dismissalRate: k.dismissalRate,
    highRiskBacklog: k.high,
    overdueFollowups: k.overdue!,
    averageResponseHours: k.responseHours,
    executionScore: k.score,
    status: k.status,
  };
}

test("the figures are the API's at every level", () => {
  for (const now of [NOW, new Date("2090-01-01T00:00:00Z")]) {
    const { alerts, org } = regionalData(regionalResponse, now);
    const of = (level: Level) => block(alertsOf(level, org, alerts));
    expect(of({})).toEqual(regionalResponse.kpis);
    for (const region of regionalResponse.regions) {
      expect(of({ region: region.slug })).toEqual(region.kpis);
      for (const { codCcaa, kpis } of region.ccaaKpis) {
        expect(of({ region: region.slug, community: codCcaa })).toEqual(kpis);
      }
      for (const manager of region.managers) {
        const level = { region: region.slug, manager: String(manager.id) };
        expect(of(level)).toEqual(manager.kpis);
        for (const agent of manager.agents) {
          expect(of({ ...level, delegate: String(agent.id) })).toEqual(agent.kpis);
          for (const client of agent.clients) {
            const mine = alerts.filter((a) => a.clinicId === String(client.id));
            expect(block(mine)).toEqual(client.kpis);
          }
        }
      }
    }
  }
});

test("a late answer is penalised, a half is rounded to even, no community is kept", () => {
  const { alerts, org } = regionalData(regionalResponse, NOW);
  const client101 = realKpis(alerts.filter((a) => a.clinicId === "101"));
  expect(client101).toMatchObject({ responseHours: 44, score: 21 }); // 23 without the penalty
  expect(realKpis(alertsOf({ region: "south" }, org, alerts)).dismissalRate).toBe(12);

  const agent1 = alerts.filter((a) => a.delegateId === "1");
  expect([...new Set(agent1.map((a) => a.community))]).toEqual(["01", "08", null]);
  expect(agent1.find((a) => a.clinicId === "103")?.community).toBeNull();
});

/** The mock's response with these alerts only, all of one client. */
function responseOf(alerts: Partial<AlertExecution>[]) {
  const response = structuredClone(regionalResponse);
  response.generatedAt = NOW.toISOString();
  const [region] = response.regions;
  const [manager] = region.managers;
  const [agent] = manager.agents;
  const [client] = agent.clients;
  const [first] = client.alerts;
  const open = { status: "pending", attendedAt: null, dismissedAt: null } as const;
  client.alerts = alerts.map((changes) => ({ ...first, ...open, ...changes }));
  agent.clients = [client];
  manager.agents = [agent];
  region.managers = [manager];
  response.regions = [region];
  return response;
}

test("times without a zone are UTC, as the server's database hands them out", () => {
  const response = responseOf([
    { createdAt: "2026-05-01T09:00:00", dueAt: "2026-05-12T08:30:00" },
    { createdAt: "2026-05-01T09:00:00", dueAt: "2026-05-12T09:30:00" },
    { status: "attended", createdAt: "2026-05-01T09:00:00", attendedAt: "2026-05-01T21:00:00Z" },
  ]);
  // a zone other than UTC, so that this can fail on a UTC runner too
  const zone = process.env.TZ;
  process.env.TZ = "Europe/Madrid";
  try {
    const [due, open, attended] = regionalData(response, NOW).alerts;
    expect([due.overdue, open.overdue]).toEqual([true, false]);
    expect(attended.responseHours).toBe(12);
  } finally {
    if (zone === undefined) delete process.env.TZ;
    else process.env.TZ = zone;
  }
});

test("a week ago", () => {
  const at = (days: number) => new Date(NOW.getTime() - days * DAY).toISOString();
  const later = at(-30);
  const old = { createdAt: at(20), dueAt: later };
  const response = responseOf([
    { ...old, id: 1, createdAt: at(3) },
    { ...old, id: 2, status: "attended", attendedAt: at(2) },
    { ...old, id: 3, status: "dismissed", dismissedAt: at(10) },
    { ...old, id: 4, dueAt: at(3) }, // not yet due seven days ago
    { ...old, id: 5, dueAt: at(8) },
    { ...old, id: 6, status: "attended", attendedAt: at(10) },
    { ...old, id: 7, status: "attended" }, // handled, when unknown: still handled
    { ...old, id: 8, status: "dismissed", dismissedAt: at(2) },
  ]);
  const before = alertsWeekAgo(response, NOW);
  expect(before.map((a) => [a.id, a.status, a.overdue, a.responseHours])).toEqual([
    ["2", "pending", false, null],
    ["3", "dismissed", false, null],
    ["4", "pending", false, null],
    ["5", "pending", true, null],
    ["6", "attended", false, 240],
    ["7", "attended", false, null],
    ["8", "pending", false, null],
  ]);
  expect(before[0].history).toEqual([]);
  expect(regionalData(response, NOW).alerts[3].overdue).toBe(true);
});

test("regionalData org has managers 11 and 12 and delegates 1 to 3 with the mock names under their managers", () => {
  const { org } = regionalData(regionalResponse, NOW);
  expect(org.managers).toEqual([
    { id: "11", name: "Cap de zona de prova 11", zone: "south" },
    { id: "12", name: "Cap de zona de prova 12", zone: "east" },
  ]);
  expect(org.delegates).toEqual([
    { id: "1", name: "Delegat de prova 1", managerId: "11" },
    { id: "2", name: "Delegat de prova 2", managerId: "11" },
    { id: "3", name: "Delegat de prova 3", managerId: "12" },
  ]);
});

test("regionalData and alertsWeekAgo follow response.generatedAt as UTC over delayed arrival now, falling back when invalid", () => {
  const response = responseOf([
    { id: 1, createdAt: "2026-05-01T09:00:00", dueAt: "2026-05-12T08:30:00" },
    { id: 2, createdAt: "2026-05-01T09:00:00", dueAt: "2026-05-12T09:00:01" },
    { id: 3, createdAt: "2026-05-06T09:00:00", dueAt: "2026-05-15T09:00:00" },
    { id: 4, createdAt: "2026-05-01T09:00:00", status: "attended", attendedAt: "2026-05-07T09:00:00", dueAt: "2026-05-15T09:00:00" },
  ]);
  response.generatedAt = "2026-05-12T09:00:00";
  const delayedArrival = new Date("2026-05-20T09:00:00Z");

  const zone = process.env.TZ;
  process.env.TZ = "Europe/Madrid";
  try {
    const current = regionalData(response, delayedArrival);
    expect(current.alerts.map((a) => a.overdue)).toEqual([true, false, false, false]);

    const weekAgo = alertsWeekAgo(response, delayedArrival);
    expect(weekAgo.map((a) => [a.id, a.status])).toEqual([
      ["1", "pending"],
      ["2", "pending"],
      ["4", "pending"],
    ]);

    const invalid = { ...response, generatedAt: "not-a-timestamp" };
    expect(regionalData(invalid, delayedArrival).alerts[1].overdue).toBe(true);
    expect(alertsWeekAgo(invalid, delayedArrival).map((a) => [a.id, a.status])).toEqual([
      ["1", "pending"],
      ["2", "pending"],
      ["3", "pending"],
      ["4", "attended"],
    ]);
  } finally {
    if (zone === undefined) delete process.env.TZ;
    else process.env.TZ = zone;
  }
});
