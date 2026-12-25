import { readFileSync } from "node:fs";

import { expect, test } from "@playwright/test";

import { demoAlerts } from "@/demo/alerts";
import { demoOrg } from "@/demo/org";
import { communitiesOf, riskOf } from "@/domain/levels";
import type { Speaker } from "@/domain/sentences";
import type { Alert } from "@/domain/types";
import { format } from "@/lib/format";

/** Like `t()`, but an unknown key fails. */
function translator(language: Speaker["language"]): Speaker["t"] {
  const file = new URL(`../../src/locales/${language}.json`, import.meta.url);
  const strings = JSON.parse(readFileSync(file, "utf8"));
  return (key, params) => {
    const found = key.split(".").reduce((node, part) => node?.[part], strings);
    expect(typeof found, `${language}: ${key}`).toBe("string");
    return format(found, params);
  };
}

const ca = translator("ca");
const org = demoOrg(ca);
const alerts = demoAlerts(ca);
const of = (delegateId: string) => alerts.filter((a) => a.delegateId === delegateId);
const clinics = (list: Alert[]) => new Set(list.map((a) => a.clinicId)).size;

test("the size of the demo", () => {
  expect(alerts).toHaveLength(600);
  expect(new Set(alerts.map((a) => a.id)).size).toBe(600);
  expect(org.delegates).toHaveLength(18);
  expect(org.managers.map((m) => m.id).join()).toBe(
    "east-a,east-b,north-a,north-b,south-a,south-b,balearic,canary",
  );
  expect(org.zones).toHaveLength(5);
  expect(communitiesOf(alerts)).toHaveLength(17);
  expect(clinics(alerts)).toBe(215);
  expect(new Set(alerts.map((a) => a.clinicName)).size).toBe(215);
  expect(riskOf(alerts)).toHaveLength(49);
});

test("the figures of each delegate", () => {
  // total, attended, dismissed, high, overdue, pending, clients (plan, Appendix B)
  const expected = [
    [24, 13, 1, 4, 4, 10, 24],
    [49, 41, 2, 2, 2, 6, 16],
    [28, 25, 0, 0, 0, 3, 9],
    [54, 38, 3, 6, 6, 13, 18],
    [26, 19, 2, 2, 2, 5, 9],
    [43, 35, 2, 2, 2, 6, 14],
    [19, 17, 0, 0, 0, 2, 6],
    [14, 11, 0, 2, 0, 3, 5],
    [39, 27, 2, 3, 3, 10, 13],
    [41, 38, 0, 2, 0, 3, 14],
    [18, 16, 0, 0, 0, 2, 6],
    [12, 10, 0, 0, 0, 2, 4],
    [65, 38, 5, 11, 10, 22, 22],
    [21, 11, 2, 5, 3, 8, 7],
    [67, 56, 3, 3, 2, 8, 22],
    [31, 21, 2, 3, 3, 8, 10],
    [22, 19, 0, 2, 0, 3, 7],
    [27, 17, 2, 3, 3, 8, 9],
  ];
  const figures = org.delegates.map(({ id }) => {
    const list = of(id);
    const pending = list.filter((a) => a.status === "pending");
    return [
      list.length,
      list.filter((a) => a.status === "attended").length,
      list.filter((a) => a.status === "dismissed").length,
      pending.filter((a) => a.priority === "high").length,
      pending.filter((a) => a.overdue).length,
      pending.length,
      clinics(list),
    ];
  });
  expect(figures).toEqual(expected);
  expect(alerts.every((a) => typeof a.overdue === "boolean" && !("responseHours" in a))).toBe(true);
});

test("alerts 1 and 5, and the tabs of delegate 0", () => {
  const byId = (id: string) => alerts.find((a) => a.id === id)!;
  expect(byId("1")).toMatchObject({
    clinicName: "Clínica Demo 001 - Est",
    churn: 91,
    expected: -37,
  });
  expect(byId("5").expected).toBe(4);
  const mine = of("0");
  const priority = mine.filter((a) => a.status === "pending" && a.priority === "high");
  expect([
    priority.length,
    mine.filter((a) => a.status === "pending" && a.priority !== "high").length,
    mine.filter((a) => a.status === "attended").length,
    mine.filter((a) => a.status === "dismissed").length,
  ]).toEqual([4, 6, 13, 1]);
  expect(priority.map((a) => -a.expected!).sort((a, b) => b - a)).toEqual([37, 36, 34, 31]);
});

test("names follow the language; a delegate has no community", () => {
  expect(org.delegates[0].name).toBe("Delegat Catalunya\u00a01");
  expect(org.managers[0].name).toBe("Mànager Est\u00a0A");
  expect(demoOrg(translator("es")).delegates[5].name).toBe("Delegado Galicia");
  expect(demoAlerts(translator("en"))[0].clinicName).toBe("Clinic Demo 001 - East");
  for (const delegate of org.delegates) {
    expect(Object.keys(delegate).sort()).toEqual(["id", "managerId", "name"]);
  }
});

test("each call gives its own data", () => {
  const again = demoAlerts(ca);
  const orgAgain = demoOrg(ca);
  expect(again).toEqual(alerts);
  expect(orgAgain).toEqual(org);
  const before = structuredClone({ alerts, org });
  again[0].history[0].parts[0].key = "changed";
  again[0].orders!.push(0);
  again[0].type.kind = "combined";
  orgAgain.delegates[0].name = "changed";
  expect({ alerts, org }).toEqual(before);
  expect({ alerts: demoAlerts(ca), org: demoOrg(ca) }).toEqual(before);
});

test("the demo does not reach the API", () => {
  for (const name of ["org", "alerts"]) {
    const source = readFileSync(new URL(`../../src/demo/${name}.ts`, import.meta.url), "utf8");
    expect(source, name).not.toContain("@/api");
  }
});
