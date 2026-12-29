import type { Kpis } from "@/domain/types";
import type { MetricKey } from "@/pages/Regional";

const METRIC_FIELD: Record<MetricKey, "score" | "pending" | "overdue" | "churn"> = {
  score: "score",
  pend: "pending",
  over: "overdue",
  churn: "churn",
};

/** Numeric value of the chosen metric, or null when unknown (e.g. overdue without due dates). */
export function metricValue(kpis: Kpis, metric: MetricKey): number | null {
  return kpis[METRIC_FIELD[metric]];
}

/** Shared metric display for panel, list, and map so unknown figures never turn into 0. */
export function formatMetric(kpis: Kpis, metric: MetricKey): string {
  const value = metricValue(kpis, metric);
  if (value === null) return "—";
  return metric === "churn" ? `${value}%` : String(value);
}
