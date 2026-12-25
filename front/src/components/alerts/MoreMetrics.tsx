import { useState, type ReactNode } from "react";

import { useTranslation } from "@/contexts/LanguageContext";
import type { Kpis } from "@/domain/types";

export type Metric = [label: string, value: ReactNode];

type MoreMetricsProps = {
  kpis: Kpis;
  first?: Metric[]; // rows before the common ones
  open: boolean;
  onToggle: (open: boolean) => void;
};

/** "Més indicadors" (D569-570). A figure that is unknown leaves its row out. */
export function MoreMetrics({ kpis, first = [], open, onToggle }: MoreMetricsProps) {
  const { t } = useTranslation();
  const [initial] = useState(open);
  const { total, attendedRate, responseHours, high, dismissed } = kpis;
  const rows: Metric[] = [
    ...first,
    [t("regional_dashboard.clients.alerts"), total],
    [t("regional_dashboard.kpis.attended_rate"), `${attendedRate}%`],
    ...(responseHours === null
      ? []
      : [[t("regional_dashboard.kpis.response_time"), `${responseHours} h`] as Metric]),
    [t("regional_dashboard.kpis.high_risk"), high],
    [t("dashboard.metrics.dismissed"), dismissed],
  ];

  return (
    <details id="more" open={initial} onToggle={(event) => onToggle(event.currentTarget.open)}>
      <summary>{t("ui.more")}</summary>
      <dl className="mets">
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}
