import { useEffect, useMemo } from "react";

import { StateBox } from "@/components/shell/StateBox";
import { useTranslation } from "@/contexts/LanguageContext";
import { alertsOf, riskOf, writeLevel } from "@/domain/levels";
import { useRegional, type RiskSortKey } from "@/pages/Regional";
import { RegionalError } from "./RegionalState";
import { useWorkspace } from "@/workspace/WorkspaceContext";

import { ClinicRow } from "./ClinicRow";
import { Breadcrumb } from "./LevelHead";
import { SortHeader } from "./SortHeader";

/** Clinics at risk view: pending, high priority, >10 days late, sortable and opening in delegate table (D621-624, D735-737). */
export function Clinics() {
  const { t, language } = useTranslation();
  const { mode, alerts, org, retry } = useWorkspace();
  const {
    level,
    riskSort,
    riskRev,
    allRisk,
    listRef,
    setClinicsRegion,
    restoreClinicsLevel,
    sortRisk,
    setAllRisk,
    openClinic,
    consumeClinicReturn,
  } = useRegional();

  // Signed-in API deployments without T05 expected/last-order dates must show error instead of an empty list.
  const missingDates =
    mode === "real" &&
    alerts.length > 0 &&
    alerts.every((a) => a.lastOrder === null && a.expected === null);

  const levelKey = writeLevel(level);
  const deep = Boolean(level.manager || level.community || level.delegate);

  const delegateNames = useMemo(
    () => new Map(org.delegates.map((d) => [d.id, d.name])),
    [org.delegates],
  );
  const managerNames = useMemo(() => {
    const byMgr = new Map(org.managers.map((m) => [m.id, m.name]));
    return new Map(org.delegates.map((d) => [d.id, byMgr.get(d.managerId) ?? ""]));
  }, [org.delegates, org.managers]);

  const sorted = useMemo(() => {
    const base = riskOf(alertsOf(level, org, alerts));
    const isText = riskSort === "cli" || riskSort === "del";
    const asc = isText !== riskRev;
    return [...base].sort((a, b) => {
      if (riskSort === "cli") return (asc ? 1 : -1) * a.clinicName.localeCompare(b.clinicName, language);
      if (riskSort === "del") {
        const da = delegateNames.get(a.delegateId) ?? "";
        const db = delegateNames.get(b.delegateId) ?? "";
        return (asc ? 1 : -1) * da.localeCompare(db, language);
      }
      const va = riskSort === "late" ? -(a.expected ?? 0) : a.churn;
      const vb = riskSort === "late" ? -(b.expected ?? 0) : b.churn;
      return (asc ? 1 : -1) * (va - vb);
    });
  }, [alerts, delegateNames, language, level, org, riskRev, riskSort]);

  useEffect(() => {
    if (missingDates) return;
    const ret = consumeClinicReturn(levelKey);
    if (!ret) return;
    if (ret.action === "restore") {
      restoreClinicsLevel(ret.backSearch);
      return;
    }
    document.getElementById(ret.focusId)?.focus();
  }, [consumeClinicReturn, levelKey, missingDates, restoreClinicsLevel]);

  if (missingDates) {
    return <RegionalError onRetry={retry} />;
  }

  const isText = riskSort === "cli" || riskSort === "del";
  const asc = isText !== riskRev;
  const visibleCount = allRisk || sorted.length < 11 ? sorted.length : 8;
  const visible = sorted.slice(0, visibleCount);
  const sortLabel = (key: RiskSortKey) =>
    key === "late" ? (
      <>
        <span className="s-l">{t("ui.reg.days_late")}</span>
        <span className="s-m">{t("ui.reg.delay")}</span>
      </>
    ) : (
      t(
        key === "cli"
          ? "ui.reg.clinic"
          : key === "del"
            ? "regional_dashboard.underperformers.role_agent"
            : "dashboard.table.cols.churn_prob",
      )
    );

  return (
    <section className="tv" id="pn">
      <div>
        {deep && <Breadcrumb />}
        <div className="hh">
          <h1 className="h1" id="ph" tabIndex={-1}>
            {`${sorted.length} ${t(sorted.length === 1 ? "ui.reg.risk_one" : "ui.reg.risk_other")}`}
          </h1>
          <p className="ord">{t("ui.reg.risk_rule")}</p>
        </div>
        {!deep && (
          <div className="lt" role="group" aria-label={t("ui.reg.region")}>
            <button
              type="button"
              id="z-"
              aria-pressed={!level.region}
              onClick={() => setClinicsRegion(undefined)}
            >
              {t("ui.reg.all")}
            </button>
            {org.zones.map((zone) => (
              <button
                key={zone}
                type="button"
                id={`z-${zone}`}
                aria-pressed={level.region === zone}
                onClick={() => setClinicsRegion(zone)}
              >
                {t(`regional_dashboard.regions.${zone}`)}
              </button>
            ))}
          </div>
        )}
      </div>

      <div id="lst" className="lst" ref={listRef}>
        {sorted.length === 0 ? (
          <StateBox title={t("ui.reg.risk_empty")} body={t("ui.reg.risk_empty_body")} />
        ) : (
          <>
            <table className="tbl rk">
              <caption className="sr">{t("ui.reg.sort_hint")}</caption>
              <thead>
                <tr>
                  <SortHeader
                    colKey="late"
                    label={sortLabel("late")}
                    active={riskSort === "late"}
                    asc={asc}
                    onSort={sortRisk}
                  />
                  <SortHeader
                    colKey="cli"
                    label={sortLabel("cli")}
                    active={riskSort === "cli"}
                    asc={asc}
                    className="n"
                    onSort={sortRisk}
                  />
                  <SortHeader
                    colKey="del"
                    label={sortLabel("del")}
                    active={riskSort === "del"}
                    asc={asc}
                    className="lf dg"
                    onSort={sortRisk}
                  />
                  <SortHeader
                    colKey="chu"
                    label={sortLabel("chu")}
                    active={riskSort === "chu"}
                    asc={asc}
                    onSort={sortRisk}
                  />
                  <td className="ch" />
                </tr>
              </thead>
              <tbody>
                {visible.map((alert) => (
                  <ClinicRow
                    key={alert.id}
                    alert={alert}
                    delegateName={delegateNames.get(alert.delegateId) ?? ""}
                    managerName={managerNames.get(alert.delegateId) ?? ""}
                    onOpen={openClinic}
                  />
                ))}
              </tbody>
            </table>
            {sorted.length > visible.length && (
              <div className="rk">
                <button
                  type="button"
                  className="all"
                  onClick={() => {
                    const main = document.getElementById("main");
                    const y = main?.scrollTop ?? 0;
                    setAllRisk(true);
                    requestAnimationFrame(() => {
                      if (main) main.scrollTop = y;
                      document
                        .querySelectorAll<HTMLElement>(".rk .go")[8]
                        ?.focus({ preventScroll: true });
                    });
                  }}
                >
                  {t("ui.reg.see_clinics", { n: sorted.length })}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
