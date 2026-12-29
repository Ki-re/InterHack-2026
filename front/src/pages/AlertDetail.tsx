import type { MouseEvent } from "react";
import { Link, useParams } from "react-router-dom";

import { Headline } from "@/components/alert/Headline";
import { NextStep } from "@/components/alert/NextStep";
import { ListSkeleton } from "@/components/alerts/ListSkeleton";
import { StateBox } from "@/components/shell/StateBox";
import { DelayLine, lateLine } from "@/components/ui/delay-line";
import { Icon } from "@/components/ui/icon";
import { useTranslation } from "@/contexts/LanguageContext";
import { formatDay } from "@/domain/dates";
import { isLate } from "@/domain/sentences";
import { useGo } from "@/lib/navigate";
import { useWorkspace } from "@/workspace/WorkspaceContext";

/** One alert: how late, why, what to do now, and either the delay line or the three facts (D577-579). */
export function AlertDetail() {
  const { alertId } = useParams();
  const { alerts, today, state, retry } = useWorkspace();
  const { t, language } = useTranslation();
  const go = useGo();
  const speaker = { t, today, language };

  function goList(event: MouseEvent) {
    if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    go("/dashboard");
  }

  if (state === "loading") {
    return (
      <div className="det">
        <h1 className="h1">{t("ui.list.loading")}</h1>
        <ListSkeleton />
      </div>
    );
  }

  if (state === "error") {
    return (
      <div className="det">
        <StateBox
          title={t("ui.list.error")}
          body={`${t("ui.state.check_connection")} ${t("ui.list.error_safe")}`}
          onRetry={retry}
        />
      </div>
    );
  }

  const alert = alerts.find((item) => item.id === alertId);
  if (!alert) {
    return (
      <div className="det">
        <StateBox title={t("ui.state.alert_missing")} body={t("ui.state.alert_missing_body")}>
          <Link className="btn pri" to="/dashboard" onClick={goList}>
            <Icon name="back" />
            {t("app.alerts")}
          </Link>
        </StateBox>
      </div>
    );
  }

  const line = alert.status === "pending" && isLate(alert) ? lateLine(alert, speaker) : null;
  const orders = alert.orders ?? [];
  const gaps = orders.slice(1).map((day, index) => orders[index] - day);
  const { lastOrder, expected, cadence } = alert;
  const hasFacts = !line && (lastOrder !== null || cadence !== undefined || expected !== null);

  return (
    <div className="det">
      <Link className="btn quiet back" to="/dashboard" onClick={goList}>
        <Icon name="back" />
        {t("app.alerts")}
      </Link>
      <Headline alert={alert} today={today} />
      <NextStep alert={alert} today={today} />
      {line ? (
        <>
          <DelayLine {...line} />
          {gaps.length > 0 && (
            <p className="past">
              {t("ui.alert.past", {
                min: Math.min(...gaps),
                max: Math.max(...gaps),
                n: orders.length,
              })}
            </p>
          )}
        </>
      ) : (
        hasFacts && (
          <dl className="fct">
            {lastOrder !== null && (
              <div>
                <dt>{t("ui.line.last")}</dt>
                <dd>{formatDay(today, lastOrder, language)}</dd>
              </div>
            )}
            {cadence !== undefined && (
              <div>
                <dt>{t("ui.alert.usual_rhythm")}</dt>
                <dd>{`${cadence} ${t(cadence === 1 ? "ui.unit.day" : "ui.unit.days")}`}</dd>
              </div>
            )}
            {expected !== null && (
              <div>
                <dt>{t("ui.line.expected")}</dt>
                <dd>{formatDay(today, expected, language)}</dd>
              </div>
            )}
          </dl>
        )
      )}
    </div>
  );
}
