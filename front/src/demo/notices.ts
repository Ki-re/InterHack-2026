// The demo's notices (D437-442, D463). Everything is invented.
import { lateness, text, why, type Speaker } from "@/domain/sentences";
import type { Alert, Notice, Sentence } from "@/domain/types";

type Ago = Notice["ago"]["unit"];

/** The hand-written notices of delegate "0": alert, key, when, unread. */
const FIRST: [alertId: string, key: string, unit: Ago, n: number, unread: boolean][] = [
  ["1", "late", "minutes", 25, true],
  ["5", "window", "hours", 2, true],
  ["3", "priority", "hours", 5, true],
  ["8", "more", "days", 1, false],
  ["2", "followup", "days", 2, false],
];

/**
 * The notices of one delegate, from the generated alerts. A delegate without alerts has none.
 * The titles of the other delegates have no locale key of their own, so they are finished text:
 * call again when the language changes.
 */
export function demoNotices(alerts: Alert[], delegateId: string, speaker: Speaker): Notice[] {
  const mine = alerts.filter((a) => a.delegateId === delegateId);
  if (delegateId === "0") {
    return FIRST.map(([alertId, key, unit, n, unread], i) => {
      const alert = mine.find((a) => a.id === alertId)!;
      const params = { client: alert.clinicName };
      const body: Sentence = key === "window" ? why(alert) : { key: `ui.notif.${key}_body` };
      return {
        id: String(i + 1),
        alertId,
        title: { key: `ui.notif.${key}_title`, params },
        body,
        ago: { unit, n },
        unread,
      };
    });
  }
  return mine
    .filter((a) => a.status === "pending" && a.priority === "high")
    .slice(0, 4)
    .map((a, i) => ({
      id: String(900 + i),
      alertId: a.id,
      title: `${a.clinicName}: ${text(lateness(a)!, speaker)}`,
      body: why(a),
      ago: { unit: "hours", n: 2 + i * 3 },
      unread: i < 2,
    }));
}
