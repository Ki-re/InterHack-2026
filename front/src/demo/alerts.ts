// The demo's 600 alerts (D371-385, D443-453): the design's generator, so ids, clinic numbers and
// order are the design's. Everything is invented.
import type { Speaker } from "@/domain/sentences";
import type { Alert, Family, HistoryEntry, Sentence } from "@/domain/types";

import { ROWS, zoneOf } from "./org";

type Level = Alert["priority"];
type Kind = Alert["type"]["kind"];

/** An alert before it has its clinic's name, delegate and community. */
type Draft = Omit<Alert, "clinicId" | "clinicName" | "delegateId" | "community" | "overdue">;

function draft(
  id: number,
  priority: Level,
  churn: number,
  propensity: number,
  value: Level,
  kind: Kind,
  family: Family,
  last: number, // days since the last order
  gaps: number[], // days between earlier orders, newest first
  status: Alert["status"] = "pending",
): Draft {
  const cadence = Math.round(gaps.reduce((a, b) => a + b) / gaps.length);
  let day = -last;
  const orders = [day];
  for (const gap of gaps) {
    day -= gap;
    if (day > -330) orders.push(day);
  }
  return {
    ...{ id: String(id), priority, churn, propensity, value, family, cadence, orders, status },
    type: { kind },
    lastOrder: -last,
    expected: cadence - last,
    isNew: false,
    history: [],
  };
}

const said = (day: number, ...keys: string[]): HistoryEntry => ({
  day,
  parts: keys.map((key): Sentence => ({ key })),
});

const ANSWERED = ["changelog.phone", "changelog.answered", "changelog.result_positive"];

/** The hand-written list of delegate "0". A clinic's number is its place here. */
function handWritten(): Draft[] {
  const list = [
    draft(1, "high", 91, 34, "high", "total", "anaesthesia", 82, [44, 46, 45, 43, 47]),
    draft(2, "high", 84, 41, "high", "total", "anaesthesia", 96, [58, 62, 60]),
    draft(3, "high", 78, 62, "medium", "product", "biomaterials", 71, [40, 38, 44, 41, 39]),
    draft(4, "high", 73, 55, "medium", "segment", "disinfection", 64, [30, 31, 29, 30, 32, 30, 31]),
    draft(7, "medium", 52, 67, "low", "product", "needles", 68, [61, 64, 60, 63]),
    draft(5, "medium", 46, 88, "high", "product", "anaesthesia", 52, [55, 57, 56, 54]),
    draft(8, "medium", 41, 74, "high", "segment", "biomaterials", 12, [24, 27, 31, 36, 42, 48]),
    draft(6, "medium", 38, 81, "medium", "product", "disinfection", 27, [
      29, 31, 30, 28, 30, 32, 29, 30,
    ]),
    draft(10, "low", 22, 58, "low", "segment", "needles", 30, [70, 68, 72]),
    draft(9, "low", 18, 71, "medium", "product", "anaesthesia", 20, [34, 35, 33, 36, 34, 35]),
  ];
  list[0].history = [
    said(-9, "changelog.phone", "changelog.not_answered"),
    said(-9, "changelog.kept_open"),
  ];

  const levels: Level[] = ["high", "medium", "low"];
  const families: Family[] = ["anaesthesia", "needles", "disinfection"];
  for (let i = 0; i < 13; i++) {
    const attended = draft(
      20 + i,
      levels[i % 3],
      [71, 44, 19][i % 3] + (i % 7),
      50 + i * 3,
      levels[(i + 1) % 3],
      i % 2 ? "segment" : "product",
      families[i % 3],
      6 + (i % 5),
      [40 + i, 42 + i, 41 + i],
      "attended",
    );
    const day = -2 - i * 3;
    attended.history = [said(day, ...ANSWERED), said(day, "changelog.closed")];
    list.push(attended);
  }

  const gaps = [60, 58, 62];
  const dismissed = draft(40, "low", 24, 30, "low", "product", "needles", 50, gaps, "dismissed");
  dismissed.history = [said(-3, "ui.demo.dismissed_history")];
  return [...list, dismissed];
}

export function demoAlerts(t: Speaker["t"]): Alert[] {
  const alerts: Alert[] = [];
  const add = (delegate: (typeof ROWS)[number], clinic: number, alert: Draft) => {
    const region = t(`regional_dashboard.regions.${zoneOf(delegate.managerId)}`);
    alerts.push({
      ...alert,
      clinicId: String(clinic),
      clinicName: `${t("ui.clinic")} Demo ${String(clinic).padStart(3, "0")} - ${region}`,
      delegateId: delegate.id,
      community: delegate.community,
      overdue: alert.status === "pending" && alert.expected! < -30,
    });
  };

  const first = handWritten();
  first.forEach((alert, i) => add(ROWS[0], i + 1, alert));

  const families: Family[] = ["anaesthesia", "biomaterials", "disinfection", "needles"];
  let id = 100;
  let clinics = first.length;
  ROWS.forEach((delegate, k) => {
    if (!delegate.counts) return;
    const [total, attended, dismissed, high, overdue] = delegate.counts;
    const pending = total - attended - dismissed;
    const n = Math.max(2, Math.round(total / 3)); // clinics of this delegate
    const h = Math.max(1, Math.ceil(n / 2)); // of which the pending alerts use the first
    const base = clinics;
    clinics += n;
    for (let i = 0; i < total; i++) {
      const isPending = i < pending;
      const status = isPending ? "pending" : i < pending + attended ? "attended" : "dismissed";
      const j = isPending ? i : i - pending;
      const clinic = isPending ? j % h : n - 1 - (j % n);
      const v = (i * 7 + k * 5) % 11;
      const priority: Level = isPending
        ? i < high ? "high" : i % 2 ? "low" : "medium"
        : (["medium", "low", "medium", "high"] as const)[j % 4];
      const rhythm = [30, 38, 45, 56, 62][(i + k) % 5] + (v % 4);
      let late = -8 - v;
      if (isPending) {
        if (i < overdue) late = v < 5 ? 33 + v : 18 + v * 4 + (k % 4);
        else if (i < high) late = 13 + v;
        else late = priority === "medium" ? v - 5 : -12 - v;
      }
      const gaps = Array.from(
        { length: Math.min(8, Math.floor(300 / rhythm)) },
        (_, q) => rhythm + [0, 1, -1, 2, -2, 0, 1, -1][q],
      );
      const alert = draft(
        id++,
        priority,
        { high: 70, medium: 36, low: 14 }[priority] + v * 2,
        40 + ((i * 13 + k * 3) % 45),
        (["high", "medium", "low"] as const)[(clinic + k) % 3],
        (["product", "segment", "total"] as const)[priority === "high" ? i % 3 : i % 2],
        families[(i + Math.floor(i / h)) % 4],
        0,
        gaps,
        status,
      );
      // the orders were counted from today; move them back by the days since the last one
      const last = alert.cadence! + late;
      alert.lastOrder = -last;
      alert.expected = 0 - late; // -late would give -0
      alert.orders = alert.orders!.map((day) => day - last).filter((day) => day > -330);
      if (isPending) {
        alert.isNew = i >= overdue && (i * 3 + k) % (7 + (k % 5)) === 0;
      } else {
        const day = -1 - ((j * [4, 3, 5, 2][k % 4] + k) % 58);
        const keys = status === "attended" ? ANSWERED : ["changelog.event_dismissed"];
        alert.history = [said(day, ...keys)];
      }
      add(delegate, base + clinic + 1, alert);
    }
  });
  return alerts;
}
