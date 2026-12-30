import { useEffect, useMemo, useRef } from "react";

import { MoreMetrics } from "@/components/alerts/MoreMetrics";
import { useTranslation } from "@/contexts/LanguageContext";
import { alertsOf } from "@/domain/levels";
import { regionalRegionName, useRegional, type CompareBy } from "@/pages/Regional";
import { useWorkspace } from "@/workspace/WorkspaceContext";

import { LevelHead } from "./LevelHead";
import { SortHeader } from "./SortHeader";
import { TABLE_METRICS, TableRow } from "./TableRow";
import { WeekChange, WeekChangeLegend } from "./WeekChange";
import { formatMetric, sortRegionalRows } from "./metrics";
import { buildTableRows } from "./tableRows";

const BY_LABELS: Record<CompareBy, string> = {
  reg: "ui.reg.regions",
  man: "ui.reg.managers",
  cc: "ui.reg.communities",
  ag: "ui.reg.delegates",
};

const NAME_HEADER: Record<CompareBy, string> = {
  reg: "ui.reg.region",
  man: "regional_dashboard.underperformers.role_manager",
  cc: "ui.reg.community",
  ag: "regional_dashboard.underperformers.role_agent",
};

/** Sortable comparison table for regions, managers, communities, delegates, and clients (D602-619). */
export function RegionalTable() {
  const { t, language } = useTranslation();
  const { org, alerts, kpis: computeKpis, weekAgo } = useWorkspace();
  const {
    level,
    sortKey,
    sortRev,
    by,
    openClient,
    allClients,
    moreOpen,
    listRef,
    selectLevel,
    sortBy,
    setBy,
    setOpenClient,
    setAllClients,
    setMoreOpen,
    consumeClientFocus,
  } = useRegional();

  useEffect(() => {
    const id = consumeClientFocus();
    if (!id) return;
    const target = document.getElementById(id) ?? document.querySelectorAll<HTMLElement>(".tbl .go")[7];
    target?.focus();
  }, [consumeClientFocus, openClient]);

  const { region, manager, community, delegate } = level;
  const levelAlerts = useMemo(() => alertsOf(level, org, alerts), [level, org, alerts]);
  const totalKpis = useMemo(() => computeKpis(levelAlerts), [computeKpis, levelAlerts]);
  const totalPrev = useMemo(() => weekAgo(levelAlerts), [weekAgo, levelAlerts]);

  const byOptions: CompareBy[] = delegate
    ? []
    : manager || community
      ? ["ag"]
      : region
        ? ["man", "cc", "ag"]
        : ["reg", "man", "ag"];
  const activeBy = byOptions.includes(by) ? by : byOptions[0];

  const openIndexRef = useRef(-1);
  const handleOpenClient = useMemo(
    () => (id: string | null) => {
      if (id === null && openIndexRef.current > 7) setAllClients(true);
      setOpenClient(id);
    },
    [setAllClients, setOpenClient],
  );

  const rawRows = useMemo(
    () =>
      buildTableRows({
        level,
        activeBy,
        org,
        alerts,
        levelAlerts,
        openClient,
        computeKpis,
        weekAgo,
        selectLevel,
        setOpenClient: handleOpenClient,
        t,
      }),
    [
      activeBy,
      alerts,
      computeKpis,
      handleOpenClient,
      level,
      levelAlerts,
      openClient,
      org,
      selectLevel,
      t,
      weekAgo,
    ],
  );

  const asc = sortKey === "name" ? !sortRev : (sortKey === "score") !== sortRev;
  const sortedRows = useMemo(
    () => sortRegionalRows(rawRows, sortKey, asc, language),
    [rawRows, sortKey, asc, language],
  );

  const openIndex = openClient ? sortedRows.findIndex((r) => r.id === openClient) : -1;
  openIndexRef.current = openIndex;

  const visibleCount =
    !delegate || allClients || sortedRows.length < 11 || openIndex > 7 ? sortedRows.length : 8;
  const visibleRows = sortedRows.slice(0, visibleCount);

  const headingName = delegate
    ? org.delegates.find((d) => d.id === delegate)?.name ?? ""
    : manager
      ? org.managers.find((m) => m.id === manager)?.name ?? ""
      : community
        ? t(`ccaa.${community}`)
        : region
          ? regionalRegionName(region, t)
          : t("regional_dashboard.all_regions");

  return (
    <section className="tv" id="pn">
      <div>
        <LevelHead kpis={totalKpis} headingClass="h1" extra={<WeekChangeLegend />} />
        {byOptions.length > 1 && (
          <div className="lt" role="group" aria-label={t("ui.reg.compare")}>
            {byOptions.map((opt) => (
              <button
                key={opt}
                type="button"
                id={`by-${opt}`}
                aria-pressed={opt === activeBy}
                onClick={() => setBy(opt)}
              >
                {t(BY_LABELS[opt])}
              </button>
            ))}
          </div>
        )}
      </div>

      <div id="lst" className="lst" ref={listRef}>
        <table className="tbl">
          <caption className="sr">
            {`${headingName}. ${t("ui.reg.sort_hint")} ${t("ui.reg.week_hint")}`}
          </caption>
          <thead>
            <tr>
              <SortHeader
                colKey="name"
                label={t(delegate ? "dashboard.table.cols.client" : NAME_HEADER[activeBy])}
                active={sortKey === "name"}
                asc={asc}
                className="n"
                onSort={sortBy}
              />
              {TABLE_METRICS.map(({ key, labelKey }) => (
                <SortHeader
                  key={key}
                  colKey={key}
                  label={t(labelKey)}
                  active={sortKey === key}
                  asc={asc}
                  onSort={sortBy}
                />
              ))}
              <td className="ch" />
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((entry) => (
              <TableRow
                key={entry.id}
                entry={entry}
                sortKey={sortKey}
                isOpen={Boolean(delegate && openClient === entry.id)}
              />
            ))}
          </tbody>
          {sortedRows.length > 1 && (
            <tfoot>
              <tr>
                <th scope="row" className="n">
                  <b>{t("ui.reg.total")}</b>
                </th>
                {TABLE_METRICS.map(({ key }) => (
                  <td key={key} className={sortKey === key ? "key" : undefined}>
                    <span className="v">
                      <span>{formatMetric(totalKpis, key)}</span>
                      {totalPrev && <WeekChange now={totalKpis} prev={totalPrev} metric={key} />}
                    </span>
                  </td>
                ))}
                <td className="ch" />
              </tr>
            </tfoot>
          )}
        </table>

        {sortedRows.length > visibleRows.length && (
          <button
            type="button"
            className="all"
            id="allc"
            onClick={() => {
              const main = document.getElementById("main");
              const y = main?.scrollTop ?? 0;
              setAllClients(true);
              requestAnimationFrame(() => {
                if (main) main.scrollTop = y;
                document.querySelectorAll<HTMLElement>(".tbl .go")[8]?.focus({ preventScroll: true });
              });
            }}
          >
            {t("ui.reg.see_clients", { n: sortedRows.length })}
          </button>
        )}

        <p className="lgd">
          {`${t("ui.reg.index_note")} ${t("regional_dashboard.kpis.overdue")}: ${t("regional_dashboard.kpis.overdue_desc").toLowerCase()}.`}
        </p>

        <MoreMetrics kpis={totalKpis} open={moreOpen} onToggle={setMoreOpen} />
      </div>
    </section>
  );
}
