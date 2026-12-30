import { useLayoutEffect, useMemo, useRef, useState } from "react";

import { useTranslation } from "@/contexts/LanguageContext";
import { SPAIN_MAP } from "@/data/spain-map";
import {
  COMMUNITIES,
  alertsOf,
  communitiesOf,
  regionOfCommunity,
} from "@/domain/levels";
import type { Kpis, Zone } from "@/domain/types";
import { cn } from "@/lib/utils";
import { type MetricKey, useRegional } from "@/pages/Regional";
import { useWorkspace } from "@/workspace/WorkspaceContext";

import { Legend, MAP_NO_DATA, MAP_STEPS } from "./Legend";
import { formatMetric, metricValue } from "./metrics";

const REGIONS: readonly Zone[] = ["south", "canary", "east", "north", "balearic"];
const SCORE_STOPS = [55, 65, 75, 85] as const;
const REGION_POS: Record<Zone, readonly [number, number]> = {
  north: [330, 196],
  east: [502, 265],
  south: [382, 372],
  balearic: [658, 368],
  canary: [115, 500],
};

const COMM_POS: Partial<Record<string, readonly [number, number]>> = {
  "04": [653, 352],
  "05": [115, 515],
  "15": [476, 154],
  "16": [418, 132],
  "17": [420, 182],
};

function shadeStep(value: number | null, hasAlerts: boolean, metric: MetricKey, max: number, min: number) {
  if (!hasAlerts || value === null) return MAP_NO_DATA;
  if (metric === "score") {
    return MAP_STEPS[SCORE_STOPS.filter((threshold) => value >= threshold).length];
  }
  const index = Math.min(4, Math.max(0, Math.floor(((value - min) / (max - min + 0.001)) * 5)));
  return MAP_STEPS[index];
}

function statsBounds(entries: readonly { value: number | null; hasAlerts: boolean }[], metric: MetricKey) {
  const known = entries.flatMap((e) => (e.hasAlerts && e.value !== null ? [e.value] : []));
  if (known.length === 0) return { min: 0, max: 0 };
  const max = Math.max(...known);
  const min = metric === "churn" ? Math.min(...known) : 0;
  return { min, max };
}

/** Interactive Spain regional map synced with the panel's level, metric, and hover state (D590-594, D628-637). */
export function RegionalMap() {
  const { t } = useTranslation();
  const { org, alerts, kpis: computeKpis } = useWorkspace();
  const { level, metric, hovered, selectLevel, setByCommunity } = useRegional();

  const svgRef = useRef<SVGSVGElement>(null);
  const pathRefs = useRef<Partial<Record<string, SVGPathElement | null>>>({});
  const [box, setBox] = useState({
    tx: 0,
    ty: 0,
    camK: 1,
    px: 1,
    compact: false,
    regSize: 19,
    commSize: 18,
  });

  const codes = useMemo(() => Object.keys(SPAIN_MAP).sort(), []);
  const { region, manager, community, delegate } = level;
  const activeAlerts = useMemo(() => alertsOf(level, org, alerts), [level, org, alerts]);

  const picked = useMemo(() => {
    if (!manager && !community && !delegate) return [];
    const found = communitiesOf(activeAlerts);
    return found.length === 0 && community ? [community] : found;
  }, [manager, community, delegate, activeAlerts]);

  const camCodes = useMemo(() => {
    if (!region) return null;
    if (manager) {
      const found = communitiesOf(alertsOf({ region, manager }, org, alerts));
      return found.length > 0 ? found : COMMUNITIES[region];
    }
    return COMMUNITIES[region];
  }, [region, manager, org, alerts]);

  useLayoutEffect(() => {
    const measure = () => {
      const svg = svgRef.current;
      if (!svg) return;
      const rect = svg.getBoundingClientRect();
      const px = Math.min(rect.width / 680, rect.height / 505) || 1;
      const phone = window.innerWidth < 641;
      const landscapePhone = window.innerWidth >= 641 && rect.height < 260;
      const compact = phone || landscapePhone;
      const regSize = landscapePhone ? Math.max(12.5, Math.min(14, rect.height / 13)) : phone ? 14 : 19;
      const commSize = landscapePhone ? Math.max(10, Math.min(12, rect.height / 18)) : phone ? 12 : 18;
      let camK = 1;
      let tx = 0;
      let ty = 0;
      if (camCodes && camCodes.length > 0) {
        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;
        for (const code of camCodes) {
          const b = pathRefs.current[code]?.getBBox();
          if (!b) continue;
          minX = Math.min(minX, b.x);
          minY = Math.min(minY, b.y);
          maxX = Math.max(maxX, b.x + b.width);
          maxY = Math.max(maxY, b.y + b.height);
        }
        if (Number.isFinite(minX)) {
          camK = Math.min((680 / (maxX - minX)) * 0.92, (505 / (maxY - minY)) * 0.86, 2.2);
          tx = 380 - (camK * (minX + maxX)) / 2;
          ty = 332 - (camK * (minY + maxY)) / 2;
        }
      }
      setBox({ tx, ty, camK, px, compact, regSize, commSize });
    };

    measure();
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    if (observer && svgRef.current) observer.observe(svgRef.current);
    window.addEventListener("resize", measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [camCodes]);

  const regionStats = useMemo(() => {
    const map = new Map<Zone, { kpis: Kpis; value: number | null; hasAlerts: boolean }>();
    for (const r of REGIONS) {
      const rAlerts = alertsOf({ region: r }, org, alerts);
      const rk = computeKpis(rAlerts);
      map.set(r, { kpis: rk, value: metricValue(rk, metric), hasAlerts: rAlerts.length > 0 });
    }
    return map;
  }, [org, alerts, computeKpis, metric]);

  const communityStats = useMemo(() => {
    const map = new Map<string, { kpis: Kpis; value: number | null; hasAlerts: boolean; zone?: Zone }>();
    for (const c of codes) {
      const z = regionOfCommunity(c);
      const cAlerts = z ? alertsOf({ region: z, community: c }, org, alerts) : [];
      const ck = computeKpis(cAlerts);
      map.set(c, { kpis: ck, value: metricValue(ck, metric), hasAlerts: cAlerts.length > 0, zone: z });
    }
    return map;
  }, [codes, org, alerts, computeKpis, metric]);

  const regionBounds = useMemo(() => statsBounds([...regionStats.values()], metric), [regionStats, metric]);
  const communityBounds = useMemo(
    () => statsBounds([...communityStats.values()], metric),
    [communityStats, metric],
  );

  function pickCommunity(code: string) {
    const zone = regionOfCommunity(code);
    if (!zone) return;
    if (zone !== region) {
      setByCommunity(false);
      selectLevel({ region: zone });
      return;
    }
    if (community === code && !delegate) return;
    selectLevel({ region: zone, community: code });
  }

  const pickedSet = new Set(picked);
  const hoveredSet = new Set(hovered ?? []);
  const orderedCodes = [
    ...codes.filter((c) => !pickedSet.has(c)),
    ...codes.filter((c) => pickedSet.has(c)),
  ];
  const regLabelSize = box.regSize / box.px;

  return (
    <div className="mapw">
      <svg
        ref={svgRef}
        className="mp"
        viewBox="40 80 680 505"
        role="img"
        aria-label={t("regional_dashboard.map.aria")}
      >
        <g
          className="cam"
          id="cam"
          style={{ transform: `translate(${box.tx}px,${box.ty}px) scale(${box.camK})` }}
        >
          {orderedCodes.map((code) => {
            const entry = communityStats.get(code)!;
            const zone = entry.zone;
            const outOfRegion = Boolean(region && zone !== region);
            const shadeSource = region
              ? shadeStep(entry.value, entry.hasAlerts, metric, communityBounds.max, communityBounds.min)
              : zone
                ? (() => {
                    const rs = regionStats.get(zone)!;
                    return shadeStep(rs.value, rs.hasAlerts, metric, regionBounds.max, regionBounds.min);
                  })()
                : MAP_NO_DATA;

            return (
              <g
                key={code}
                data-c={code}
                className={cn(
                  outOfRegion && "dim",
                  !region && "z0",
                  pickedSet.has(code) && "pick",
                  hoveredSet.has(code) && "hot",
                )}
                onClick={() => pickCommunity(code)}
              >
                <title>{t(`ccaa.${code}`)}</title>
                <path
                  ref={(el) => {
                    pathRefs.current[code] = el;
                  }}
                  d={SPAIN_MAP[code].d}
                  style={{ fill: shadeSource.fill }}
                />
              </g>
            );
          })}

          {codes.map((code) => {
            const entry = communityStats.get(code)!;
            const outOfRegion = Boolean(region && entry.zone !== region);
            const step = shadeStep(
              entry.value,
              entry.hasAlerts,
              metric,
              communityBounds.max,
              communityBounds.min,
            );
            const [cx, cy] = COMM_POS[code] ?? SPAIN_MAP[code].c;
            const fontSize =
              (box.compact ? box.commSize : pickedSet.has(code) ? 24 : box.commSize) / box.camK / box.px;

            return (
              <text
                key={`t-${code}`}
                data-t={code}
                x={cx}
                y={cy}
                fontSize={fontSize}
                className={cn(
                  (!region || outOfRegion) && "no",
                  step.ink === "#fff" && code !== "04" && code !== "05" && "wh",
                )}
              >
                {entry.hasAlerts ? formatMetric(entry.kpis, metric) : "—"}
              </text>
            );
          })}

          {REGIONS.map((r) => {
            const entry = regionStats.get(r)!;
            const step = shadeStep(
              entry.value,
              entry.hasAlerts,
              metric,
              regionBounds.max,
              regionBounds.min,
            );
            const [rx, ry] = REGION_POS[r];
            const yOffset = r === "balearic" || r === "canary" ? Math.max(0, regLabelSize - 19) * 0.7 : 0;

            return (
              <text
                key={`r-${r}`}
                data-r={r}
                x={rx}
                y={ry + yOffset}
                fontSize={regLabelSize}
                className={cn(
                  Boolean(region) && "no",
                  step.ink === "#fff" && r !== "balearic" && r !== "canary" && "wh",
                )}
              >
                <tspan fontSize={regLabelSize * 0.8} fontWeight={500}>
                  {t(`regional_dashboard.regions.${r}`)}
                </tspan>
                <tspan x={rx} dy={regLabelSize * 1.1} className="rv">
                  {entry.hasAlerts ? formatMetric(entry.kpis, metric) : "—"}
                </tspan>
              </text>
            );
          })}
        </g>
      </svg>
      <Legend metric={metric} />
    </div>
  );
}
