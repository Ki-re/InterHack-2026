import { flushSync } from "react-dom";

import { MoreMetrics } from "@/components/alerts/MoreMetrics";
import { Icon } from "@/components/ui/icon";
import { useTranslation } from "@/contexts/LanguageContext";
import {
  COMMUNITIES,
  alertsOf,
  childrenOf,
  communitiesOf,
  delegateLevel,
  delegatesOf,
} from "@/domain/levels";
import type { Alert, Kpis } from "@/domain/types";
import { type MetricKey, useRegional } from "@/pages/Regional";
import { useWorkspace } from "@/workspace/WorkspaceContext";

import { compareMetricValues, formatMetric, metricStatus, metricValue } from "./metrics";

function metricLabel(metric: MetricKey, t: (key: string) => string): string {
  if (metric === "score") return t("ui.reg.index100");
  if (metric === "pend") return t("regional_dashboard.kpis.pending");
  if (metric === "over") return t("regional_dashboard.kpis.overdue");
  return t("dashboard.metrics.avg_churn");
}

function sortByMetric<T>(items: readonly T[], kpisOfItem: (item: T) => Kpis, metric: MetricKey) {
  return items
    .map((item) => ({ item, kpis: kpisOfItem(item) }))
    .sort((a, b) =>
      compareMetricValues(
        metricValue(a.kpis, metric),
        metricValue(b.kpis, metric),
        metric === "score",
      ),
    );
}

type ListRowProps = {
  title: string;
  subtitle?: string;
  value: string | number;
  communities: readonly string[];
  onClick: () => void;
};

function ListRow({ title, subtitle, value, communities, onClick }: ListRowProps) {
  const { setHovered } = useRegional();
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        onPointerEnter={(event) => {
          if (event.pointerType === "mouse") setHovered(communities);
        }}
        onPointerLeave={(event) => {
          if (event.pointerType === "mouse") setHovered(null);
        }}
      >
        <span>
          <b>{title}</b>
          {subtitle && <small>{subtitle}</small>}
        </span>
        <span className="v">{value}</span>
        <Icon name="chev" />
      </button>
    </li>
  );
}

function worstNonGood<T>(items: readonly T[], kpisOfItem: (item: T) => Kpis, limit: number): T[] {
  return items
    .map((item) => ({ item, kpis: kpisOfItem(item) }))
    .filter((x) => {
      const status = metricStatus(x.kpis);
      return status !== null && status !== "good";
    })
    .sort((a, b) => a.kpis.score - b.kpis.score)
    .slice(0, limit)
    .map((x) => x.item);
}

/** Regional panel list across country, region, manager/community, and delegate client levels (D641-647). */
export function PanelList({ kpis, levelAlerts }: { kpis: Kpis; levelAlerts: Alert[] }) {
  const { t } = useTranslation();
  const { org, alerts, kpis: computeKpis } = useWorkspace();
  const {
    level,
    metric,
    focus,
    byCommunity,
    allClients,
    moreOpen,
    selectLevel,
    setFocus,
    setByCommunity,
    setAllClients,
    setMoreOpen,
  } = useRegional();

  const formatVal = (k: Kpis) => formatMetric(k, metric);
  const summaryText = (k: Kpis) =>
    `${k.pending} ${k.pending === 1 ? t("ui.reg.pending_one") : t("regional_dashboard.kpis.pending").toLowerCase()}, ${k.high} ${t("ui.reg.high_risk")}`;

  const children = childrenOf(level, org, alerts);
  const { region, manager, community, delegate } = level;

  function renderDelegateRows(list: typeof org.delegates) {
    return sortByMetric(
      list,
      (d) => computeKpis(alertsOf({ ...level, delegate: d.id }, org, alerts)),
      metric,
    ).map(({ item: d, kpis: dk }) => (
      <ListRow
        key={d.id}
        title={d.name}
        subtitle={summaryText(dk)}
        value={formatVal(dk)}
        communities={communitiesOf(alerts.filter((a) => a.delegateId === d.id))}
        onClick={() => selectLevel(delegateLevel(level, d.id, org, alerts))}
      />
    ));
  }

  let header: React.ReactNode = null;
  let body: React.ReactNode = null;

  if (delegate) {
    const byClinic = new Map<string, Alert[]>();
    for (const alert of levelAlerts) {
      const group = byClinic.get(alert.clinicId);
      if (group) group.push(alert);
      else byClinic.set(alert.clinicId, [alert]);
    }
    const clients = sortByMetric(
      [...byClinic.values()].map((list) => ({
        id: list[0].clinicId,
        name: list[0].clinicName,
        value: list[0].value,
        alerts: list,
      })),
      (c) => computeKpis(c.alerts, "client"),
      metric,
    );
    const visible = allClients ? clients : clients.slice(0, 8);
    header = (
      <h2 className="lh">
        {t("regional_dashboard.clients.title")}
        <span>{metricLabel(metric, t)}</span>
      </h2>
    );
    body = (
      <ul key={delegate} className="rl">
        {visible.map(({ item: c, kpis: ck }) => (
          <li key={c.id}>
            <details name="cl">
              <summary className="c">
                <span>
                  <b>{c.name}</b>
                  <small>{summaryText(ck)}</small>
                </span>
                <span className="v">{formatVal(ck)}</span>
                <Icon name="chev" />
              </summary>
              <dl className="mini">
                {[
                  [t("ui.metric.index"), ck.score],
                  [t("regional_dashboard.kpis.pending"), ck.pending],
                  [t("regional_dashboard.kpis.high_risk"), ck.high],
                  [t("regional_dashboard.clients.alerts"), ck.total],
                  [t("ui.reg.avg_churn"), `${ck.churn}%`],
                  [t("dashboard.table.cols.value"), t(`customer_value.${c.value}`)],
                ].map(([dt, dd]) => (
                  <div key={String(dt)}>
                    <dt>{dt}</dt>
                    <dd>{dd}</dd>
                  </div>
                ))}
              </dl>
            </details>
          </li>
        ))}
        {clients.length > visible.length && (
          <li>
            <button
              type="button"
              className="all"
              onClick={() => {
                flushSync(() => setAllClients(true));
                document.querySelectorAll<HTMLElement>(".rl summary.c")[8]?.focus({ preventScroll: true });
              }}
            >
              {t("ui.reg.see_clients", { n: clients.length })}
            </button>
          </li>
        )}
      </ul>
    );
  } else if (manager || community) {
    const list = children.delegates ?? delegatesOf(level, org, alerts);
    header = (
      <h2 className="lh">
        {manager ? t("regional_dashboard.agents.title") : t("ui.reg.community_delegates")}
      </h2>
    );
    body =
      community && list.length === 0 ? (
        <div className="state" role="status">
          <p>{t("ui.state.region_empty")}</p>
        </div>
      ) : (
        <ul className="rl">{renderDelegateRows(list)}</ul>
      );
  } else if (region) {
    header = (
      <div className="lt">
        <button type="button" id="f0" aria-pressed={!byCommunity} onClick={() => setByCommunity(false)}>
          {t("ui.reg.managers")}
        </button>
        <button type="button" id="f1" aria-pressed={byCommunity} onClick={() => setByCommunity(true)}>
          {t("ui.reg.communities")}
        </button>
      </div>
    );
    body = (
      <ul className="rl">
        {byCommunity
          ? sortByMetric(
              children.communities ?? [],
              (code) => computeKpis(alertsOf({ region, community: code }, org, alerts)),
              metric,
            ).map(({ item: code, kpis: ck }) => (
              <ListRow
                key={code}
                title={t(`ccaa.${code}`)}
                subtitle={summaryText(ck)}
                value={formatVal(ck)}
                communities={[code]}
                onClick={() => selectLevel({ region, community: code })}
              />
            ))
          : sortByMetric(
              children.managers ?? [],
              (m) => computeKpis(alertsOf({ region, manager: m.id }, org, alerts)),
              metric,
            ).map(({ item: m, kpis: mk }) => (
              <ListRow
                key={m.id}
                title={m.name}
                subtitle={summaryText(mk)}
                value={formatVal(mk)}
                communities={communitiesOf(alertsOf({ region, manager: m.id }, org, alerts))}
                onClick={() => selectLevel({ region, manager: m.id })}
              />
            ))}
      </ul>
    );
  } else {
    header = (
      <div className="lt">
        <button type="button" id="f0" aria-pressed={!focus} onClick={() => setFocus(false)}>
          {t("ui.reg.regions")}
        </button>
        <button type="button" id="f1" aria-pressed={focus} onClick={() => setFocus(true)}>
          {t("regional_dashboard.underperformers.title")}
        </button>
      </div>
    );
    if (focus) {
      const worstManagers = worstNonGood(
        org.managers,
        (m) => computeKpis(alertsOf({ region: m.zone, manager: m.id }, org, alerts)),
        3,
      );
      const worstDelegates = worstNonGood(
        org.delegates,
        (d) => computeKpis(alertsOf({ delegate: d.id }, org, alerts)),
        5,
      );

      body = (
        <ul className="rl">
          {worstManagers.length > 0 && (
            <>
              <li className="g">{t("ui.reg.managers")}</li>
              {sortByMetric(
                worstManagers,
                (m) => computeKpis(alertsOf({ region: m.zone, manager: m.id }, org, alerts)),
                metric,
              ).map(({ item: m, kpis: mk }) => (
                <ListRow
                  key={m.id}
                  title={m.name}
                  subtitle={summaryText(mk)}
                  value={formatVal(mk)}
                  communities={communitiesOf(alertsOf({ region: m.zone, manager: m.id }, org, alerts))}
                  onClick={() => selectLevel({ region: m.zone, manager: m.id })}
                />
              ))}
            </>
          )}
          {worstDelegates.length > 0 && (
            <>
              <li className="g">{t("ui.reg.delegates")}</li>
              {renderDelegateRows(worstDelegates)}
            </>
          )}
        </ul>
      );
    } else {
      body = (
        <ul className="rl">
          {sortByMetric(
            children.regions ?? [],
            (r) => computeKpis(alertsOf({ region: r }, org, alerts)),
            metric,
          ).map(({ item: r, kpis: rk }) => (
            <ListRow
              key={r}
              title={t(`regional_dashboard.regions.${r}`)}
              value={formatVal(rk)}
              communities={COMMUNITIES[r]}
              onClick={() => selectLevel({ region: r })}
            />
          ))}
        </ul>
      );
    }
  }

  return (
    <>
      {header}
      {body}
      <MoreMetrics kpis={kpis} open={moreOpen} onToggle={setMoreOpen} />
    </>
  );
}
