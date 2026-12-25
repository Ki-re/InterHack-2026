import { expect, test } from "@playwright/test";

import { halfEven, kpisOf, meanResponseHours } from "@/domain/kpis";
import {
  alertsOf,
  breadcrumb,
  childrenOf,
  communitiesOf,
  delegateLevel,
  delegatesOf,
  parentLevel,
  parseLevel,
  regionOfCommunity,
  riskOf,
  writeLevel,
} from "@/domain/levels";
import type { Alert, Level, Org } from "@/domain/types";

// The south of the mock in tests/support/api.ts, and an east delegate without alerts.
const org: Org = {
  zones: ["south", "east"],
  managers: [
    { id: "11", name: "South", zone: "south" },
    { id: "12", name: "East", zone: "east" },
  ],
  delegates: [
    { id: "1", name: "One", managerId: "11" },
    { id: "2", name: "Two", managerId: "11" },
    { id: "3", name: "Three", managerId: "12" },
  ],
};

type Row = [
  id: string,
  delegateId: string,
  clinicId: string,
  community: string | null,
  status: Alert["status"],
  priority: Alert["priority"],
  churn: number,
  overdue: boolean,
  responseHours: number | null,
];

const rows: Row[] = [
  ["1001", "1", "101", "01", "pending", "high", 80, true, null],
  ["1002", "1", "101", "01", "attended", "medium", 40, false, 44],
  ["1003", "1", "102", "08", "attended", "low", 20, false, 10],
  ["1004", "1", "102", "08", "attended", "medium", 50, false, 20],
  ["1005", "1", "102", "08", "pending", "medium", 60, false, null],
  ["1006", "1", "103", null, "dismissed", "medium", 30, false, null],
  ["1007", "2", "104", "11", "attended", "low", 10, false, 6],
  ["1008", "2", "104", "11", "pending", "low", 20, false, null],
];

const alerts: Alert[] = rows.map(
  ([id, delegateId, clinicId, community, status, priority, churn, overdue, responseHours]) => ({
    ...{ id, delegateId, clinicId, community, status, priority, churn, overdue, responseHours },
    clinicName: `Clinic ${clinicId}`,
    propensity: 0,
    value: "medium",
    type: { kind: "total" },
    lastOrder: null,
    expected: null,
    isNew: false,
    history: [],
  }),
);

const parse = (query: string) => writeLevel(parseLevel(query, org, alerts));
const ids = (list: { id: string }[]) => list.map((x) => x.id);

function figures(level: Level) {
  const list = alertsOf(level, org, alerts);
  const { total, score } = kpisOf(list, halfEven, meanResponseHours(list, halfEven));
  return { total, score };
}

test("a delegate in two communities has the figures of each, and all of them under the manager", () => {
  for (const community of ["01", "08"]) {
    expect(ids(delegatesOf({ region: "south", community }, org, alerts))).toEqual(["1"]);
  }
  expect(figures({ region: "south", community: "01", delegate: "1" })).toEqual({
    total: 2,
    score: 21,
  });
  expect(figures({ region: "south", community: "08", delegate: "1" })).toEqual({
    total: 3,
    score: 67,
  });
  expect(figures({ region: "south", manager: "11", delegate: "1" })).toEqual({
    total: 6,
    score: 37,
  });
});

test("an alert without a community counts everywhere but in a community", () => {
  const total = (level: Level) => alertsOf(level, org, alerts).length;
  expect(total({})).toBe(8);
  expect(total({ region: "south" })).toBe(8);
  expect(total({ region: "south", manager: "11" })).toBe(8);
  expect(total({ region: "south", manager: "11", delegate: "1" })).toBe(6);
  expect(total({ region: "east" })).toBe(0);
  expect(communitiesOf(alerts)).toEqual(["01", "08", "11"]);
  const inCommunities = communitiesOf(alerts).map((community) =>
    total({ region: "south", community }),
  );
  expect(inCommunities).toEqual([2, 3, 2]);
});

test("a manager or a delegate selects their alerts also without a region", () => {
  expect(alertsOf({ delegate: "1" }, org, alerts)).toHaveLength(6);
  expect(alertsOf({ manager: "11" }, org, alerts)).toHaveLength(8);
  expect(alertsOf({ manager: "12" }, org, alerts)).toHaveLength(0);
});

test("a query keeps the deepest valid level", () => {
  const cases: [query: string, kept: string][] = [
    ["", ""],
    ["region=nowhere&manager=11", ""],
    ["manager=11&delegate=1", ""],
    ["region=south&manager=12", "region=south"],
    ["region=south&manager=11&delegate=3", "region=south&manager=11"],
    ["region=south&delegate=1", "region=south"],
    ["region=south&community=08&delegate=1", "region=south&community=08&delegate=1"],
    ["region=south&community=13&delegate=1", "region=south&community=13"],
    ["region=south&community=12", "region=south"],
    ["region=east&community=09", "region=east&community=09"],
    ["region=south&community=08&manager=11&delegate=2", "region=south&manager=11&delegate=2"],
    ["region=south&manager=12&community=08", "region=south&community=08"],
  ];
  expect(cases.map(([query]) => [query, parse(query)])).toEqual(cases);
});

test("the level a pressed delegate opens survives writing and parsing", () => {
  const from08: Level = { region: "south", community: "08" };
  const cases: [current: Level, delegate: string, query: string][] = [
    [from08, "1", "region=south&community=08&delegate=1"],
    [from08, "2", "region=south&manager=11&delegate=2"],
    [{}, "1", "region=south&manager=11&delegate=1"],
  ];
  for (const [current, delegate, query] of cases) {
    const level = delegateLevel(current, delegate, org, alerts);
    expect(writeLevel(level)).toBe(query);
    expect(parseLevel(query, org, alerts)).toEqual(level);
  }
});

test("the level above, and the way down to a level", () => {
  expect(parentLevel({})).toBeNull();
  expect(breadcrumb({ region: "south", community: "08", delegate: "1" }).map(writeLevel)).toEqual([
    "",
    "region=south",
    "region=south&community=08",
    "region=south&community=08&delegate=1",
  ]);
  expect(breadcrumb({ region: "south", manager: "11", delegate: "1" }).map(writeLevel)[2]).toBe(
    "region=south&manager=11",
  );
});

test("the children a level is compared by", () => {
  const children = (level: Level) => {
    const { regions, managers, communities, delegates } = childrenOf(level, org, alerts);
    return {
      ...(regions && { regions }),
      ...(managers && { managers: ids(managers) }),
      ...(communities && { communities }),
      ...(delegates && { delegates: ids(delegates) }),
    };
  };
  expect(children({})).toEqual({
    regions: ["south", "east"],
    managers: ["11", "12"],
    delegates: ["1", "2", "3"],
  });
  expect(children({ region: "south" })).toEqual({
    managers: ["11"],
    communities: ["01", "08", "11"],
    delegates: ["1", "2"],
  });
  expect(children({ region: "east" })).toEqual({
    managers: ["12"],
    communities: [],
    delegates: ["3"],
  });
  expect(children({ region: "south", manager: "11" })).toEqual({ delegates: ["1", "2"] });
  expect(children({ region: "south", community: "11" })).toEqual({ delegates: ["2"] });
  expect(children({ region: "south", community: "11", delegate: "2" })).toEqual({});
});

test("every community has one region", () => {
  const all = Array.from({ length: 17 }, (_, i) => String(i + 1).padStart(2, "0"));
  expect(all.filter((c) => !regionOfCommunity(c))).toEqual([]);
  expect(regionOfCommunity("99")).toBeUndefined();
});

test("a clinic at risk is listed once, with its latest alert, the latest first", () => {
  const risky = (id: string, clinicId: string, expected: number, over?: Partial<Alert>): Alert => ({
    ...alerts[0],
    ...{ id, clinicId, expected },
    ...over,
  });
  const list = [
    risky("a", "1", -20),
    risky("b", "1", -40),
    risky("c", "2", -60),
    risky("d", "3", -10), // ten days is not late yet
    risky("e", "4", -90, { priority: "medium" }),
    risky("f", "5", -90, { status: "attended" }),
  ];
  expect(ids(riskOf(list))).toEqual(["c", "b"]);
});
