import { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Outlet, useLocation, useOutletContext } from "react-router-dom";

import { Panel } from "@/components/regional/Panel";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { useTranslation } from "@/contexts/LanguageContext";
import { parseLevel, writeLevel } from "@/domain/levels";
import type { Speaker } from "@/domain/sentences";
import type { Level, Zone } from "@/domain/types";
import { useGo } from "@/lib/navigate";
import { useWorkspace } from "@/workspace/WorkspaceContext";

export type MetricKey = "score" | "pend" | "over" | "churn";
export type SortKey = "name" | MetricKey;
export type CompareBy = "reg" | "man" | "cc" | "ag";

export type RegionalContext = {
  level: Level;
  metric: MetricKey;
  sortKey: SortKey;
  sortRev: boolean;
  focus: boolean;
  byCommunity: boolean;
  by: CompareBy;
  allClients: boolean;
  moreOpen: boolean;
  openClient: string | null;
  hovered: readonly string[] | null;
  listRef: React.RefObject<HTMLDivElement | null>;
  selectLevel: (next: Level) => void;
  selectMetric: (metric: MetricKey) => void;
  sortBy: (key: SortKey) => void;
  setFocus: (focus: boolean) => void;
  setByCommunity: (byCommunity: boolean) => void;
  setBy: (by: CompareBy) => void;
  setAllClients: (allClients: boolean) => void;
  setMoreOpen: (open: boolean) => void;
  setOpenClient: (id: string | null) => void;
  setHovered: (communities: readonly string[] | null) => void;
};

export function useRegional(): RegionalContext {
  return useOutletContext<RegionalContext>();
}

export function regionalRegionName(region: Zone, t: Speaker["t"]): string {
  const short = t(`regional_dashboard.regions.${region}`);
  if (region === "balearic" || region === "canary") return short;
  return `${t("regional_dashboard.region_prefix").trim()} ${short}`;
}

/** Shared regional layout: owns level query, metric/sort state, focus/scroll on level change (D590-653). */
export function Regional() {
  const { pathname, search } = useLocation();
  const { t } = useTranslation();
  const { state, retry, org, alerts } = useWorkspace();
  const go = useGo();
  const isMapView = pathname === "/regional-dashboard";

  const level = useMemo(
    () => (state === "ready" ? parseLevel(search, org, alerts) : {}),
    [state, search, org, alerts],
  );
  const levelKey = writeLevel(level);

  const [metric, setMetric] = useState<MetricKey>("score");
  const [sortKey, setSortKey] = useState<SortKey>("score");
  const [sortRev, setSortRev] = useState(false);
  const [focus, setFocus] = useState(false);
  const [byCommunity, setByCommunity] = useState(false);
  const [by, setBy] = useState<CompareBy>("reg");
  const [allClients, setAllClients] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [openClient, setOpenClient] = useState<string | null>(null);
  const [hovered, setHovered] = useState<readonly string[] | null>(null);

  const listRef = useRef<HTMLDivElement>(null);
  const pendingFocus = useRef(false);
  const lastLevel = useRef(levelKey);

  useEffect(() => {
    setHovered(null);
  }, [levelKey, pathname]);

  useLayoutEffect(() => {
    if (!pendingFocus.current && lastLevel.current === levelKey) return;
    const shouldFocus = pendingFocus.current;
    pendingFocus.current = false;
    lastLevel.current = levelKey;
    if (!shouldFocus) return;

    const main = document.getElementById("main");
    if (main) main.scrollTop = 0;
    if (listRef.current) listRef.current.scrollTop = 0;
    document.getElementById("ph")?.focus({ preventScroll: true });
  }, [levelKey]);

  const selectLevel = useCallback(
    (next: Level) => {
      const nextKey = writeLevel(next);
      if (nextKey === levelKey) return;
      if (next.region && !next.manager && !next.community && next.region !== level.region) {
        setByCommunity(false);
      }
      if (next.delegate !== level.delegate) {
        setAllClients(false);
        setOpenClient(null);
      }
      pendingFocus.current = true;
      go(`${pathname}${nextKey ? `?${nextKey}` : ""}`, { replace: true });
    },
    [go, level.delegate, level.region, levelKey, pathname],
  );

  const selectMetric = useCallback((next: MetricKey) => {
    setMetric(next);
    setSortKey(next);
    setSortRev(false);
  }, []);

  const sortBy = useCallback(
    (key: SortKey) => {
      setSortRev((prev) => (sortKey === key ? !prev : false));
      setSortKey(key);
      if (key !== "name") setMetric(key);
    },
    [sortKey],
  );

  if (state === "error") {
    return (
      <div className="state" role="status">
        <h1 className="h1">{t("regional_dashboard.error")}</h1>
        <p style={{ marginTop: 10 }}>{t("ui.state.check_connection")}</p>
        <Button type="button" onClick={retry}>
          <Icon name="retry" />
          {t("regional_dashboard.actions.retry")}
        </Button>
      </div>
    );
  }

  if (state === "loading") {
    if (!isMapView) {
      return (
        <section className="tv">
          <p role="status">{t("regional_dashboard.loading")}</p>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <i key={i} className="sk" style={{ height: 26, marginTop: 26 }} aria-hidden="true" />
          ))}
        </section>
      );
    }
    return (
      <>
        <div className="mapw" />
        <div className="pn">
          <div>
            <p role="status">{t("regional_dashboard.loading")}</p>
            {[60, 100, 100, 100, 100].map((width, i) => (
              <i
                key={i}
                className="sk"
                style={{ width: `${width}%`, height: 26, marginTop: 26 }}
                aria-hidden="true"
              />
            ))}
          </div>
        </div>
      </>
    );
  }

  const context: RegionalContext = {
    level,
    metric,
    sortKey,
    sortRev,
    focus,
    byCommunity,
    by,
    allClients,
    moreOpen,
    openClient,
    hovered,
    listRef,
    selectLevel,
    selectMetric,
    sortBy,
    setFocus,
    setByCommunity,
    setBy,
    setAllClients,
    setMoreOpen,
    setOpenClient,
    setHovered,
  };

  return <Outlet context={context} />;
}

const LazyRegionalMap = lazy(() =>
  import("@/components/regional/Map").then((mod) => ({ default: mod.RegionalMap })),
);

export function RegionalMapView() {
  return (
    <>
      <Suspense fallback={<div className="mapw" />}>
        <LazyRegionalMap />
      </Suspense>
      <section className="pn" id="pn">
        <Panel />
      </section>
    </>
  );
}

export function RegionalPlaceholder({ titleKey }: { titleKey: string }) {
  const { t } = useTranslation();
  return (
    <section className="tv" id="pn">
      <h1 className="h1" id="ph" tabIndex={-1}>
        {t(titleKey)}
      </h1>
    </section>
  );
}
