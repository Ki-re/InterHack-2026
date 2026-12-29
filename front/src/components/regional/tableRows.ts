import {
  alertsOf,
  childrenOf,
  delegateLevel,
  regionOfCommunity,
} from "@/domain/levels";
import type { Alert, Kpis, Level, Org, Zone } from "@/domain/types";
import type { CompareBy } from "@/pages/Regional";

import type { TableEntry } from "./TableRow";

type BuildArgs = {
  level: Level;
  activeBy: CompareBy;
  org: Org;
  alerts: Alert[];
  levelAlerts: Alert[];
  openClient: string | null;
  computeKpis: (list: Alert[], scope?: "client") => Kpis;
  weekAgo: (list: Alert[], scope?: "client") => Kpis | null;
  selectLevel: (next: Level) => void;
  setOpenClient: (id: string | null) => void;
  t: (key: string, params?: Record<string, string | number>) => string;
};

/** Builds rows for the current regional drill level and compare dimension (D602-615). */
export function buildTableRows({
  level,
  activeBy,
  org,
  alerts,
  levelAlerts,
  openClient,
  computeKpis,
  weekAgo,
  selectLevel,
  setOpenClient,
  t,
}: BuildArgs): TableEntry[] {
  const { region, manager, delegate } = level;

  if (delegate) {
    const byClinic = new Map<string, Alert[]>();
    for (const alert of levelAlerts) {
      const group = byClinic.get(alert.clinicId);
      if (group) group.push(alert);
      else byClinic.set(alert.clinicId, [alert]);
    }
    return [...byClinic.values()].map((list) => ({
      id: list[0].clinicId,
      act: "cl",
      name: list[0].clinicName,
      kpis: computeKpis(list, "client"),
      prev: weekAgo(list, "client"),
      clientAlerts: list,
      clientValue: list[0].value,
      onOpen: () => setOpenClient(openClient === list[0].clinicId ? null : list[0].clinicId),
    }));
  }

  const children = childrenOf(level, org, alerts);
  if (activeBy === "reg") {
    return (children.regions ?? []).map((zone: Zone) => {
      const list = alertsOf({ region: zone }, org, alerts);
      return {
        id: zone,
        act: "reg",
        name: t(`regional_dashboard.regions.${zone}`),
        kpis: computeKpis(list),
        prev: weekAgo(list),
        onOpen: () => selectLevel({ region: zone }),
      };
    });
  }
  if (activeBy === "man") {
    return (children.managers ?? []).map((m) => {
      const list = alertsOf({ region: m.zone, manager: m.id }, org, alerts);
      return {
        id: m.id,
        act: "man",
        name: m.name,
        sublabel: region ? undefined : t(`regional_dashboard.regions.${m.zone}`),
        kpis: computeKpis(list),
        prev: weekAgo(list),
        onOpen: () => selectLevel({ region: m.zone, manager: m.id }),
      };
    });
  }
  if (activeBy === "cc") {
    return (children.communities ?? []).map((code) => {
      const zone = regionOfCommunity(code);
      const list = zone ? alertsOf({ region: zone, community: code }, org, alerts) : [];
      return {
        id: code,
        act: "cc",
        name: t(`ccaa.${code}`),
        kpis: computeKpis(list),
        prev: weekAgo(list),
        onOpen: () => zone && selectLevel({ region: zone, community: code }),
      };
    });
  }

  return (children.delegates ?? []).map((d) => {
    const list = alertsOf({ ...level, delegate: d.id }, org, alerts);
    const mgr = org.managers.find((m) => m.id === d.managerId);
    return {
      id: d.id,
      act: "ag",
      name: d.name,
      sublabel: manager ? undefined : mgr?.name,
      kpis: computeKpis(list),
      prev: weekAgo(list),
      onOpen: () => selectLevel(delegateLevel(level, d.id, org, alerts)),
    };
  });
}
