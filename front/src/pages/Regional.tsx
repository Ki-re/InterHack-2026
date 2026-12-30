import { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Outlet, useLocation, useOutletContext } from "react-router-dom";

import { Panel } from "@/components/regional/Panel";
import {
  RegionalError,
  RegionalLoading,
  type ClinicReturn,
  type CompareBy,
  type MetricKey,
  type RegionalContext,
  type RiskSortKey,
  type SortKey,
} from "@/components/regional/RegionalState";
import { parseLevel, writeLevel } from "@/domain/levels";
import type { Speaker } from "@/domain/sentences";
import type { Alert, Level, Zone } from "@/domain/types";
import { useGo } from "@/lib/navigate";
import { useWorkspace } from "@/workspace/WorkspaceContext";

export type { CompareBy, MetricKey, RegionalContext, RiskSortKey, SortKey };

export function useRegional(): RegionalContext {
  return useOutletContext<RegionalContext>();
}

export function regionalRegionName(region: Zone, t: Speaker["t"]): string {
  const short = t(`regional_dashboard.regions.${region}`);
  if (region === "balearic" || region === "canary") return short;
  return `${t("regional_dashboard.region_prefix").trim()} ${short}`;
}

function levelDepth(level: Level): number {
  if (level.delegate) return 3;
  if (level.manager || level.community) return 2;
  return level.region ? 1 : 0;
}

/** Shared regional layout: owns level query, metric/sort state, focus/scroll on level change (D590-653). */
export function Regional() {
  const { pathname, search } = useLocation();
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
  const [riskSort, setRiskSort] = useState<RiskSortKey>("late");
  const [riskRev, setRiskRev] = useState(false);
  const [focus, setFocus] = useState(false);
  const [byCommunity, setByCommunity] = useState(false);
  const [by, setBy] = useState<CompareBy>("reg");
  const [allClients, setAllClients] = useState(false);
  const [allRisk, setAllRisk] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [openClient, setOpenClient] = useState<string | null>(null);
  const [hovered, setHovered] = useState<readonly string[] | null>(null);

  const listRef = useRef<HTMLDivElement>(null);
  const pendingFocus = useRef(false);
  const lastLevel = useRef(levelKey);
  const prevDepth = useRef(levelDepth(level));
  const prevPath = useRef(pathname);
  const wasReady = useRef(state === "ready");
  const pendingClientFocus = useRef<string | null>(null);
  const clinicReturn = useRef<ClinicReturn | null>(null);

  useEffect(() => {
    setHovered(null);
  }, [levelKey, pathname]);

  useLayoutEffect(() => {
    const readyNow = state === "ready";
    const wasReadyBefore = wasReady.current;
    wasReady.current = readyNow;

    const levelChanged = lastLevel.current !== levelKey;
    const sameView = prevPath.current === pathname;
    const nextDepth = levelDepth(level);
    const slideDir = nextDepth < prevDepth.current ? -1 : 1;
    prevDepth.current = nextDepth;
    prevPath.current = pathname;

    if (!pendingFocus.current && !levelChanged) return;
    const shouldFocus = pendingFocus.current;
    pendingFocus.current = false;
    lastLevel.current = levelKey;

    if (
      wasReadyBefore &&
      readyNow &&
      levelChanged &&
      sameView &&
      document.documentElement.classList.contains("motion")
    ) {
      const head = document.querySelector<HTMLElement>("#pn .hh");
      for (const el of [head, listRef.current]) {
        el?.animate([{ transform: `translateX(${slideDir * 28}px)` }, { transform: "none" }], {
          duration: 360,
          easing: "cubic-bezier(.23,1,.32,1)",
        });
      }
    }

    if (!shouldFocus) return;

    const main = document.getElementById("main");
    if (main) main.scrollTop = 0;
    if (listRef.current) listRef.current.scrollTop = 0;
    document.getElementById("ph")?.focus({ preventScroll: true });
  }, [level, levelKey, pathname, state]);

  const selectLevel = useCallback(
    (next: Level) => {
      clinicReturn.current = null;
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

  const setClinicsRegion = useCallback(
    (region?: Zone) => {
      clinicReturn.current = null;
      setAllRisk(false);
      const nextKey = writeLevel(region ? { region } : {});
      if (nextKey !== levelKey) go(`${pathname}${nextKey ? `?${nextKey}` : ""}`, { replace: true });
    },
    [go, levelKey, pathname],
  );

  const restoreClinicsLevel = useCallback(
    (searchKey: string) => go(`${pathname}${searchKey ? `?${searchKey}` : ""}`, { replace: true }),
    [go, pathname],
  );

  const sortRisk = useCallback(
    (key: RiskSortKey) => {
      setRiskRev((prev) => (riskSort === key ? !prev : false));
      setRiskSort(key);
    },
    [riskSort],
  );

  const openClinic = useCallback(
    (alert: Alert) => {
      const del = org.delegates.find((d) => d.id === alert.delegateId);
      const mgr = org.managers.find((m) => m.id === del?.managerId);
      const next: Level = mgr
        ? { region: mgr.zone, manager: mgr.id, delegate: alert.delegateId }
        : { delegate: alert.delegateId };
      const targetSearch = writeLevel(next);
      clinicReturn.current = { backSearch: levelKey, targetSearch, focusId: `k-${alert.id}` };
      pendingClientFocus.current = `cl-${alert.clinicId}`;
      setAllClients(false);
      setOpenClient(alert.clinicId);
      go(`/regional-dashboard/table${targetSearch ? `?${targetSearch}` : ""}`);
    },
    [go, levelKey, org],
  );

  const consumeClientFocus = useCallback(() => {
    const id = pendingClientFocus.current;
    pendingClientFocus.current = null;
    return id;
  }, []);

  const consumeClinicReturn = useCallback((searchKey: string) => {
    const saved = clinicReturn.current;
    if (!saved) return null;
    if (saved.targetSearch === searchKey && saved.backSearch !== searchKey) {
      return { action: "restore" as const, backSearch: saved.backSearch };
    }
    clinicReturn.current = null;
    return saved.backSearch === searchKey ? { action: "focus" as const, focusId: saved.focusId } : null;
  }, []);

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
    return <RegionalError onRetry={retry} />;
  }

  if (state === "loading") {
    return <RegionalLoading isMapView={isMapView} />;
  }

  const context: RegionalContext = {
    level,
    metric,
    sortKey,
    sortRev,
    riskSort,
    riskRev,
    focus,
    byCommunity,
    by,
    allClients,
    allRisk,
    moreOpen,
    openClient,
    hovered,
    listRef,
    selectLevel,
    setClinicsRegion,
    restoreClinicsLevel,
    selectMetric,
    sortBy,
    sortRisk,
    setFocus,
    setByCommunity,
    setBy,
    setAllClients,
    setAllRisk,
    setMoreOpen,
    setOpenClient,
    openClinic,
    consumeClientFocus,
    consumeClinicReturn,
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
