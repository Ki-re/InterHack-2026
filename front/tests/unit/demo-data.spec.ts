import { readFileSync } from "node:fs";

import { expect, test } from "@playwright/test";

import { demoAlerts } from "@/demo/alerts";
import { demoAnswer, QUESTIONS, TRANSCRIPT } from "@/demo/assistant";
import { demoKpis, demoWeekAgo } from "@/demo/kpis";
import { demoNotices } from "@/demo/notices";
import { demoOrg, demoToday } from "@/demo/org";
import { alertsOf, COMMUNITIES, communitiesOf, riskOf } from "@/domain/levels";
import { text, type Speaker } from "@/domain/sentences";
import type { Alert, Level, Sentence } from "@/domain/types";
import { format } from "@/lib/format";

/** Like `t()`, but an unknown key fails. */
function translator(language: Speaker["language"]): Speaker["t"] {
  const file = new URL(`../../src/locales/${language}.json`, import.meta.url);
  const strings = JSON.parse(readFileSync(file, "utf8"));
  return (key, params) => {
    const found = key.split(".").reduce((node, part) => node?.[part], strings);
    // only on failure: each passing `expect` is a recorded step, and there are thousands of calls
    if (typeof found !== "string") expect(typeof found, `${language}: ${key}`).toBe("string");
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

const speaker = (language: Speaker["language"]): Speaker => ({
  t: translator(language),
  language,
  today: demoToday(),
});
const say = (sentence: Sentence | string, to: Speaker) =>
  typeof sentence === "string" ? sentence : text(sentence, to);

test("the scores of each delegate, today and a week ago", () => {
  // score, score a week ago, response hours, churn, total and pending a week ago
  const figures = org.delegates.map(({ id }) => {
    const [now, before] = [demoKpis(of(id)), demoWeekAgo(of(id))];
    return [now.score, before.score, now.responseHours, now.churn, before.total, before.pending];
  });
  expect(figures).toEqual([
    [44, 40, 26, 50, 24, 13],
    [81, 67, 21, 48, 48, 11],
    [89, 77, 18, 48, 28, 6],
    [62, 54, 31, 51, 53, 17],
    [67, 59, 27, 50, 26, 7],
    [78, 71, 22, 49, 42, 8],
    [89, 81, 16, 47, 19, 3],
    [75, 75, 25, 51, 14, 3],
    [64, 63, 29, 49, 38, 12],
    [92, 81, 14, 50, 41, 7],
    [89, 81, 19, 47, 18, 3],
    [83, 83, 20, 44, 12, 2],
    [46, 46, 38, 51, 61, 22],
    [37, 38, 44, 54, 21, 8],
    [81, 73, 17, 49, 67, 14],
    [61, 63, 30, 49, 31, 9],
    [84, 83, 23, 50, 21, 3],
    [54, 47, 36, 48, 27, 10],
  ]);
});

test("the figures of the country, the regions and the managers", () => {
  const figures = (level: Level) => {
    const list = alertsOf(level, org, alerts);
    const k = demoKpis(list);
    const before = demoWeekAgo(list);
    return [
      ...[k.total, k.attended, k.dismissed, k.high, k.overdue, k.responseHours],
      ...[k.attendedRate, k.score, before.score, k.pending, k.churn],
    ];
  };
  // total, attended, dismissed, high, overdue, response, rate, score, a week ago, pending, churn
  expect(figures({})).toEqual([600, 452, 26, 50, 40, 24, 75, 70, 65, 122, 49]);
  expect(org.zones.map((region) => figures({ region }))).toEqual([
    [184, 126, 12, 22, 18, 28, 68, 60, 60, 46, 50], // south
    [27, 17, 2, 3, 3, 36, 63, 54, 47, 8, 48], // canary
    [181, 136, 8, 14, 14, 25, 75, 70, 60, 37, 50], // east
    [186, 154, 4, 9, 5, 20, 83, 80, 74, 28, 49], // north
    [22, 19, 0, 2, 0, 23, 86, 84, 83, 3, 50], // balearic
  ]);
  const managers = org.managers.map((m) => {
    const list = alertsOf({ region: m.zone, manager: m.id }, org, alerts);
    return [m.id, demoKpis(list).score, demoKpis(list).pending];
  });
  expect(managers).toEqual([
    ["east-a", 74, 19],
    ["east-b", 63, 18],
    ["north-a", 74, 21],
    ["north-b", 89, 7],
    ["south-a", 43, 30],
    ["south-b", 74, 16],
    ["balearic", 84, 3],
    ["canary", 54, 8],
  ]);
});

test("last week is today without the new alerts, plus those handled since (D761)", () => {
  const fresh = alerts.filter((a) => a.isNew).length;
  const handled = alerts.filter((a) => a.status !== "pending" && a.history[0].day > -7).length;
  const before = demoWeekAgo(alerts);
  expect(fresh).toBe(9);
  expect(before.total).toBe(600 - fresh);
  expect(before.pending).toBe(demoKpis(alerts).pending - fresh + handled);
  expect(alerts).toEqual(demoAlerts(ca)); // the list of a week ago is a copy
});

test("a client has no response hours", () => {
  const byClinic = new Map<string, Alert[]>();
  for (const a of of("12")) byClinic.set(a.clinicId, [...(byClinic.get(a.clinicId) ?? []), a]);
  const clients = [...byClinic.values()];
  // score today and a week ago
  const scores = clients.map((list) => [
    demoKpis(list, "client").score,
    demoWeekAgo(list, "client").score,
  ]);
  expect(scores).toEqual([
    [15, 22],
    [5, 13],
    [5, 11],
    [5, 17],
    [5, 13],
    [5, 5],
    [36, 59],
    ...[[36, 36], [36, 36], [36, 15], [44, 44]],
    ...[[100, 100], [100, 100], [100, 100], [100, 100], [100, 35], [100, 37]],
    ...[[100, 100], [100, 100], [100, 100], [100, 100], [100, 100]],
  ]);
  for (const list of clients) {
    expect(demoKpis(list, "client").responseHours).toBe(0);
    // with the 38 hours of the delegate, each would be one point lower
    expect(demoKpis(list).score).toBe(demoKpis(list, "client").score - 1);
  }
});

test("the notices of delegate 0", () => {
  const to = speaker("ca");
  const notices = demoNotices(alerts, "0", to);
  expect(notices.map((n) => [n.id, n.alertId, n.ago.n, n.ago.unit, n.unread])).toEqual([
    ["1", "1", 25, "minutes", true],
    ["2", "5", 2, "hours", true],
    ["3", "3", 5, "hours", true],
    ["4", "8", 1, "days", false],
    ["5", "2", 2, "days", false],
  ]);
  expect(notices.map((n) => say(n.title, to))).toEqual([
    "Clínica Demo 001 - Est acumula 37 dies de retard",
    "Clínica Demo 006 - Est entra en finestra de compra",
    "Clínica Demo 003 - Est passa a prioritat alta",
    "Clínica Demo 007 - Est compra més sovint",
    "Seguiment vençut: Clínica Demo 002 - Est",
  ]);
  expect(notices.map((n) => say(n.body, to))).toEqual([
    "El potencial de fuga ha pujat al 91%.",
    "La pròxima comanda d’anestèsia s’espera el 16 de maig.",
    "Només s’ha aturat la família de biomaterials.",
    "Les dues últimes comandes són les més grans de l’any.",
    "L’alerta continua oberta sense cap gestió registrada.",
  ]);
});

test("the notices of other delegates come from their first pending high alerts", () => {
  const to = speaker("es");
  const mine = demoAlerts(to.t);
  const notices = demoNotices(mine, "12", to);
  const high = mine.filter(
    (a) => a.delegateId === "12" && a.status === "pending" && a.priority === "high",
  );
  expect(notices.map((n) => n.alertId)).toEqual(high.slice(0, 4).map((a) => a.id));
  expect(notices.map((n) => [n.id, n.ago.n, n.ago.unit, n.unread])).toEqual([
    ["900", 2, "hours", true],
    ["901", 5, "hours", true],
    ["902", 8, "hours", false],
    ["903", 11, "hours", false],
  ]);
  expect(say(notices[0].title, to)).toMatch(/^Clínica Demo \d{3} - Sur: \d+ días de retraso$/);
  expect(demoNotices(alerts, "new", speaker("ca"))).toEqual([]);
});

test("the sample answers, in the three languages", () => {
  const answers = (language: Speaker["language"], question: number | string) => {
    const to = speaker(language);
    return demoAnswer(demoAlerts(to.t)[0], question, to).map((p) =>
      p.map((sentence) => say(sentence, to)).join(" "),
    );
  };
  expect(answers("ca", 0)).toEqual([
    "Compra anestèsia cada 45 dies de mitjana i en fa 82 de l’última comanda. Són 37 dies més del previst, fora de la variació normal d’aquest client.",
    "El potencial de fuga és del 91% i el valor del client és alt. La combinació dona prioritat alta.",
  ]);
  expect(answers("en", 1)).toEqual([
    "Start with the last anaesthesia order, from 19 February, and ask whether they still have stock.",
    "If they changed supplier, ask why and record it in the notes. If they only postponed the purchase, suggest a specific date.",
  ]);
  expect(answers("es", 2)).toEqual([
    "La fecha esperada era el 5 de abril. Ya ha pasado, así que conviene contactar hoy.",
    "El cálculo sale de los últimos 6 pedidos, con 45 días de media entre uno y otro.",
  ]);
  expect(answers("en", "Why?")).toEqual([
    "For the question \"Why?\", the demo reading for Clinic Demo 001 - East is the following.",
    "The incidence combines high risk, 91% churn potential, 34% purchase propensity, high value and total type.",
    "The available explanation says: Buys anaesthesia every 45 days on average. The last order was 82 days ago.",
  ]);

  // every question of every alert has its strings, with nothing left to fill
  for (const language of ["ca", "es", "en"] as const) {
    const to = speaker(language);
    for (const sentence of [...QUESTIONS, TRANSCRIPT]) say(sentence, to);
    const all = demoAlerts(to.t).flatMap((alert) =>
      [0, 1, 2, "?"].flatMap((q) => demoAnswer(alert, q, to).flat()),
    );
    expect(all.map((s) => say(s, to)).filter((s) => s.includes("{{"))).toEqual([]);
  }
});

test("an alert that is not due yet gets the other answers", () => {
  const to = speaker("ca");
  const due = alerts.find((a) => a.id === "5")!;
  const answer = (question: number) =>
    demoAnswer(due, question, to).map((p) => p.map((s) => say(s, to)).join(" "));
  expect(answer(0)[0]).toMatch(/El retard no és el factor principal en aquest cas\.$/);
  expect(answer(1)[1]).toMatch(/^Proposa preparar la pròxima comanda/);
  expect(answer(2)[0]).toBe("S’espera cap al 16 de maig, d’aquí a 4 dies.");
});

test("notices and answers are new on each call, and generated data is not shared", () => {
  const to = speaker("ca");
  const mine = demoAlerts(ca);
  const first = () => ({
    notices: demoNotices(mine, "0", to),
    answer: demoAnswer(mine[0], 0, to),
    kpis: demoKpis(mine),
    weekAgo: demoWeekAgo(mine),
  });
  const before = structuredClone(first());
  const changed = first();
  changed.notices[0].ago.n = 0;
  changed.answer[0].pop();
  changed.kpis.score = 0;
  expect(first()).toEqual(before);

  const snapshot = structuredClone(alerts);
  const generated = mine.filter((a) => Number(a.id) >= 100 && a.status === "attended");
  generated[0].history[0].parts[0].key = "changed";
  expect(generated[1].history[0].parts[0].key).toBe("changelog.phone");
  expect(alerts).toEqual(snapshot);
  expect(demoAlerts(ca)).toEqual(snapshot);
});

test("the table of communities (T09b)", () => {
  expect(COMMUNITIES).toEqual({
    south: ["01", "08", "11", "13"],
    east: ["02", "09", "10", "14"],
    north: ["03", "06", "07", "12", "15", "16", "17"],
    balearic: ["04"],
    canary: ["05"],
  });
});

test("the demo's figures, notices and answers do not reach the API", () => {
  for (const name of ["kpis", "notices", "assistant"]) {
    const source = readFileSync(new URL(`../../src/demo/${name}.ts`, import.meta.url), "utf8");
    expect(source, name).not.toContain("@/api");
  }
});

test("the new delegate has no notices, and its figures are zero", () => {
  expect(demoNotices(alerts, "new", speaker("ca"))).toEqual([]);
  expect(demoKpis(of("new"))).toMatchObject({ total: 0, pending: 0, attended: 0, dismissed: 0, high: 0, overdue: 0, churn: 0 });
});
