// The KPI formula of back/app/services/regional_dashboard.py (_calculate_kpis).
// back/tests/kpi_vectors.json pins both.
import type { Alert, Kpis } from "./types";

type Round = (n: number) => number;
type Counts = Pick<
  Kpis,
  "total" | "attended" | "dismissed" | "high" | "overdue" | "responseHours"
>;

/** Python's `round` to a whole number: an exact half goes to the even one. */
export function halfEven(n: number): number {
  const floor = Math.floor(n);
  const rest = n - floor;
  if (rest === 0.5) return floor % 2 === 0 ? floor : floor + 1;
  return rest > 0.5 ? floor + 1 : floor;
}

export function scoreCounts(counts: Counts, round: Round): Omit<Kpis, "churn"> {
  const { total, attended, dismissed, high, overdue, responseHours } = counts;
  const share = (n: number, of: number) => (total ? round((n / total) * of) : 0);
  const attendedRate = share(attended, 100);
  const dismissalRate = share(dismissed, 100);
  const slow =
    responseHours !== null && responseHours > 30
      ? Math.min(12, round((responseHours - 30) / 6))
      : 0;
  const penalty = share(overdue ?? 0, 30) + share(high, 25) + round(dismissalRate * 0.25) + slow;
  const score = Math.max(0, Math.min(100, attendedRate - penalty));
  return {
    ...counts,
    pending: total - attended - dismissed,
    attendedRate,
    dismissalRate,
    score,
    status: score >= 75 ? "good" : score >= 55 ? "warning" : "critical",
  };
}

export function kpisOf(alerts: Alert[], round: Round, responseHours: number | null): Kpis {
  const pending = alerts.filter((a) => a.status === "pending");
  const churn = alerts.reduce((sum, a) => sum + a.churn, 0) / (alerts.length || 1);
  const counts: Counts = {
    total: alerts.length,
    attended: alerts.filter((a) => a.status === "attended").length,
    dismissed: alerts.filter((a) => a.status === "dismissed").length,
    high: pending.filter((a) => a.priority === "high").length,
    overdue: pending.some((a) => a.overdue === null)
      ? null
      : pending.filter((a) => a.overdue).length,
    responseHours,
  };
  return { ...scoreCounts(counts, round), churn: Math.round(churn) };
}

/** Mean hours until attended, to one decimal; null if no attended alert has them. */
export function meanResponseHours(alerts: Alert[], round: Round): number | null {
  const hours = alerts.flatMap((a) =>
    a.status === "attended" && a.responseHours != null ? [a.responseHours] : [],
  );
  if (!hours.length) return null;
  return round((hours.reduce((sum, h) => sum + h, 0) / hours.length) * 10) / 10;
}
