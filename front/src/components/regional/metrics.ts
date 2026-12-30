import type { Kpis } from "@/domain/types";
import type { MetricKey, SortKey } from "@/pages/Regional";

const METRIC_FIELD: Record<MetricKey, "score" | "pending" | "overdue" | "churn"> = {
  score: "score",
  pend: "pending",
  over: "overdue",
  churn: "churn",
};

/** Numeric value of the chosen metric, or null when empty (score/churn) or unknown (overdue). */
export function metricValue(kpis: Kpis, metric: MetricKey): number | null {
  if (kpis.total === 0 && (metric === "score" || metric === "churn")) return null;
  return kpis[METRIC_FIELD[metric]];
}

/** Status for a populated group, or null when `total === 0`. */
export function metricStatus(kpis: Kpis): Kpis["status"] | null {
  return kpis.total > 0 ? kpis.status : null;
}

/** Shared metric display for panel, list, map, and table so unknown figures never turn into 0. */
export function formatMetric(kpis: Kpis, metric: MetricKey): string {
  const value = metricValue(kpis, metric);
  if (value === null) return "—";
  return metric === "churn" ? `${value}%` : String(value);
}

/** Compare two possibly unknown metric numbers: unknown (`null`) rows always go last. */
export function compareMetricValues(a: number | null, b: number | null, asc: boolean): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return asc ? a - b : b - a;
}

/** Shared sorter for panel lists and regional tables (`name` or any metric column). */
export function sortRegionalRows<T extends { name: string; kpis: Kpis }>(
  rows: readonly T[],
  key: SortKey,
  asc: boolean,
  locale: string,
): T[] {
  return [...rows].sort((a, b) => {
    if (key === "name") {
      return (asc ? 1 : -1) * a.name.localeCompare(b.name, locale);
    }
    return compareMetricValues(metricValue(a.kpis, key), metricValue(b.kpis, key), asc);
  });
}
