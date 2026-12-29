import { useTranslation } from "@/contexts/LanguageContext";
import { alertsOf } from "@/domain/levels";
import { type MetricKey, useRegional } from "@/pages/Regional";
import { useWorkspace } from "@/workspace/WorkspaceContext";

import { LevelHead } from "./LevelHead";
import { PanelList } from "./PanelList";
import { formatMetric } from "./metrics";

/** Side panel with level heading, four metric radios, drill-down list, and summary metrics (D640-648). */
export function Panel() {
  const { t } = useTranslation();
  const { org, alerts, kpis: computeKpis } = useWorkspace();
  const { level, metric, listRef, selectMetric } = useRegional();

  const levelAlerts = alertsOf(level, org, alerts);
  const k = computeKpis(levelAlerts);

  const metrics: readonly [MetricKey, string][] = [
    ["score", t("ui.reg.index100")],
    ["pend", t("regional_dashboard.kpis.pending")],
    ["over", t("regional_dashboard.kpis.overdue")],
    ["churn", t("ui.reg.avg_churn")],
  ];

  return (
    <>
      <div>
        <LevelHead kpis={k} />
        <div className="mt" role="radiogroup" aria-label={t("ui.reg.metric")}>
          {metrics.map(([id, label]) => (
            <label key={id}>
              <input
                type="radio"
                name="metric"
                value={id}
                id={`m-${id}`}
                checked={metric === id}
                onChange={() => selectMetric(id)}
              />
              <span>
                <b>{formatMetric(k, id)}</b>
                {label}
              </span>
            </label>
          ))}
        </div>
      </div>
      <div className="scr lst" id="lst" ref={listRef}>
        <PanelList kpis={k} levelAlerts={levelAlerts} />
      </div>
    </>
  );
}
