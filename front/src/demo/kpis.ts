// The demo's figures of today and of a week ago (D454-461).
import { kpisOf } from "@/domain/kpis";
import type { Alert, Kpis } from "@/domain/types";

import { ROWS } from "./org";

const HOURS = new Map(ROWS.map((row) => [row.id, row.responseHours]));

/** Each delegate has a fixed figure; a group takes the mean over its attended alerts. */
function responseHours(alerts: Alert[]): number {
  const attended = alerts.filter((a) => a.status === "attended");
  const sum = attended.reduce((total, a) => total + HOURS.get(a.delegateId)!, 0);
  return Math.round(sum / (attended.length || 1));
}

/** `of` = "client": the list is one client, which has no response hours (D461). */
export function demoKpis(alerts: Alert[], of?: "client"): Kpis {
  return kpisOf(alerts, Math.round, of ? 0 : responseHours(alerts));
}

/**
 * The list as it was 7 days ago: new alerts did not exist, and those handled since then were
 * still pending, with an invented delay (D458-459).
 */
function aWeekAgo(alerts: Alert[]): Alert[] {
  return alerts
    .filter((a) => !a.isNew)
    .map((a) => {
      const reopened = a.status !== "pending" && a.history.length > 0 && a.history[0].day > -7;
      const status = reopened ? "pending" : a.status;
      // every demo alert has an expected date
      const expected = (reopened ? -31 * (Number(a.id) % 2) - 7 : a.expected!) + 7;
      return { ...a, status, expected, overdue: status === "pending" && expected < -30 };
    });
}

export function demoWeekAgo(alerts: Alert[], of?: "client"): Kpis {
  return demoKpis(aWeekAgo(alerts), of);
}
