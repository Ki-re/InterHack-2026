import { Fragment } from "react";

import { Icon } from "@/components/ui/icon";
import { Rich } from "@/components/ui/rich";
import { useTranslation } from "@/contexts/LanguageContext";
import { isLate, lateness, say, text } from "@/domain/sentences";
import type { Alert, Kpis } from "@/domain/types";
import type { MetricKey, SortKey } from "@/pages/Regional";
import { useWorkspace } from "@/workspace/WorkspaceContext";

import { WeekChange } from "./WeekChange";
import { formatMetric, metricStatus } from "./metrics";

export type TableEntry = {
  id: string;
  act: "reg" | "man" | "cc" | "ag" | "cl";
  name: string;
  sublabel?: string;
  kpis: Kpis;
  prev: Kpis | null;
  clientAlerts?: Alert[];
  clientValue?: Alert["value"];
  onOpen: () => void;
};

export const TABLE_METRICS: readonly { key: MetricKey; labelKey: string }[] = [
  { key: "score", labelKey: "ui.metric.index" },
  { key: "pend", labelKey: "regional_dashboard.kpis.pending" },
  { key: "over", labelKey: "regional_dashboard.kpis.overdue" },
  { key: "churn", labelKey: "ui.reg.avg_churn" },
];

function ClientName({ name }: { name: string }) {
  const clean = name.replace("Demo ", "Demo\u00a0");
  const idx = clean.indexOf(" - ");
  if (idx === -1) return <>{clean}</>;
  return (
    <>
      {clean.slice(0, idx)}
      <span className="sfx">{clean.slice(idx)}</span>
    </>
  );
}

/** One row in the sortable regional table, with optional expandable pending alerts for clients (D615). */
export function TableRow({
  entry,
  sortKey,
  isOpen,
}: {
  entry: TableEntry;
  sortKey: SortKey;
  isOpen: boolean;
}) {
  const { t, language } = useTranslation();
  const { today } = useWorkspace();
  const isClient = entry.act === "cl";
  const critical = !isClient && metricStatus(entry.kpis) === "critical";
  const speaker = { t, today, language };

  const pendingAlerts = isClient
    ? (entry.clientAlerts ?? [])
        .filter((a) => a.status === "pending")
        .sort((a, b) => (a.expected ?? Number.MAX_SAFE_INTEGER) - (b.expected ?? Number.MAX_SAFE_INTEGER))
    : [];

  return (
    <Fragment>
      <tr className={isOpen ? "op" : undefined} data-act={entry.act} onClick={entry.onOpen}>
        <th scope="row" className="n">
          <button
            type="button"
            className="go"
            id={isClient ? `cl-${entry.id}` : undefined}
            aria-expanded={isClient ? isOpen : undefined}
            onClick={(event) => {
              event.stopPropagation();
              entry.onOpen();
            }}
          >
            <span>
              <b>{isClient ? <ClientName name={entry.name} /> : entry.name}</b>
              {(entry.sublabel || critical) && (
                <small>
                  {entry.sublabel}
                  {entry.sublabel && critical ? ", " : ""}
                  {critical && <span className="rd">{t("regional_dashboard.status.critical")}</span>}
                </small>
              )}
            </span>
          </button>
        </th>
        {TABLE_METRICS.map(({ key }) => (
          <td key={key} className={sortKey === key ? "key" : undefined}>
            <span className="v">
              <span>{formatMetric(entry.kpis, key)}</span>
              {entry.prev && <WeekChange now={entry.kpis} prev={entry.prev} metric={key} />}
            </span>
          </td>
        ))}
        <td className="ch">
          <Icon name="chev" />
        </td>
      </tr>
      {isOpen && (
        <tr className="xt">
          <td colSpan={6}>
            <ul>
              {pendingAlerts.length > 0 ? (
                pendingAlerts.map((alert) => {
                  const main = say(alert).map((s) => text(s, speaker)).join(" ");
                  const late = lateness(alert);
                  const lateText = late ? text(late, speaker) : null;
                  return (
                    <li key={alert.id}>
                      <Rich text={main} />{" "}
                      {lateText && <span className={isLate(alert) ? "rd" : "muted"}>{lateText}</span>}
                    </li>
                  );
                })
              ) : (
                <li>{t("ui.reg.no_pending")}</li>
              )}
            </ul>
            <dl className="mini">
              <div>
                <dt>{t("regional_dashboard.kpis.high_risk")}</dt>
                <dd>{entry.kpis.high}</dd>
              </div>
              <div>
                <dt>{t("regional_dashboard.clients.alerts")}</dt>
                <dd>{entry.kpis.total}</dd>
              </div>
              <div>
                <dt>{t("dashboard.table.cols.value")}</dt>
                <dd>{t(`customer_value.${entry.clientValue ?? "medium"}`)}</dd>
              </div>
            </dl>
          </td>
        </tr>
      )}
    </Fragment>
  );
}
