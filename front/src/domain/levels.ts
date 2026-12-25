// Which alerts, delegates and communities belong to a level, for both kinds of session.
// Screens import everything about levels from here.
import { isLate } from "./sentences";
import type { Alert, Delegate, Level, Manager, Org, Zone } from "./types";

/** The communities of each region, by INE code. Fixed: not derived from the delegates. */
export const COMMUNITIES: Record<Zone, readonly string[]> = {
  south: ["01", "08", "11", "13"],
  east: ["02", "09", "10", "14"],
  north: ["03", "06", "07", "12", "15", "16", "17"],
  balearic: ["04"],
  canary: ["05"],
};

export function regionOfCommunity(community: string): Zone | undefined {
  return (Object.keys(COMMUNITIES) as Zone[]).find((z) => COMMUNITIES[z].includes(community));
}

/** The distinct communities of the alerts, in order of appearance. */
export function communitiesOf(alerts: Alert[]): string[] {
  return [...new Set(alerts.flatMap((a) => (a.community === null ? [] : [a.community])))];
}

/** A community lists whoever has an alert in it; a delegate has no community of its own. */
export function delegatesOf(level: Level, org: Org, alerts: Alert[]): Delegate[] {
  const { region, manager, community, delegate } = level;
  if (delegate) return org.delegates.filter((d) => d.id === delegate);
  if (manager) return org.delegates.filter((d) => d.managerId === manager);
  if (community) {
    const ids = new Set(alerts.filter((a) => a.community === community).map((a) => a.delegateId));
    return org.delegates.filter((d) => ids.has(d.id));
  }
  if (region) {
    const ids = new Set(org.managers.filter((m) => m.zone === region).map((m) => m.id));
    return org.delegates.filter((d) => ids.has(d.managerId));
  }
  return org.delegates;
}

/** Only a community in the level filters by the alert's community (null belongs to none). */
export function alertsOf(level: Level, org: Org, alerts: Alert[]): Alert[] {
  const { region, manager, community, delegate } = level;
  const list = community ? alerts.filter((a) => a.community === community) : alerts;
  if (!manager && !delegate && (!region || community)) return list;
  const ids = new Set(delegatesOf(level, org, alerts).map((d) => d.id));
  return list.filter((a) => ids.has(a.delegateId));
}

export type Children = {
  regions?: Zone[];
  managers?: Manager[];
  communities?: string[];
  delegates?: Delegate[];
};

/** What a level can be compared by (D604). A delegate has none: its page lists clients. */
export function childrenOf(level: Level, org: Org, alerts: Alert[]): Children {
  const { region, manager, community, delegate } = level;
  if (delegate) return {};
  const delegates = delegatesOf(level, org, alerts);
  if (manager || community) return { delegates };
  if (!region) return { regions: org.zones, managers: org.managers, delegates };
  return {
    managers: org.managers.filter((m) => m.zone === region),
    // by the table, so that every community listed here is one that `parseLevel` accepts
    communities: communitiesOf(alerts).filter((c) => regionOfCommunity(c) === region),
    delegates,
  };
}

/** The level of a query. Unknown or contradictory values are dropped, with what hangs on them. */
export function parseLevel(query: string | URLSearchParams, org: Org, alerts: Alert[]): Level {
  const params = new URLSearchParams(query);
  const region = org.zones.find((z) => z === params.get("region"));
  if (!region) return {};
  const manager = org.managers.find((m) => m.id === params.get("manager") && m.zone === region);
  const community = COMMUNITIES[region].find((c) => c === params.get("community"));
  if (!manager && !community) return { region };
  const level: Level = manager ? { region, manager: manager.id } : { region, community };
  const delegate = delegatesOf(level, org, alerts).find((d) => d.id === params.get("delegate"));
  return delegate ? { ...level, delegate: delegate.id } : level;
}

/** The query of a level, without "?". */
export function writeLevel({ region, manager, community, delegate }: Level): string {
  const entries = Object.entries({ region, manager, community, delegate });
  return new URLSearchParams(entries.flatMap(([k, v]) => (v ? [[k, v]] : []))).toString();
}

/** The level above; null for the country. */
export function parentLevel({ region, manager, community, delegate }: Level): Level | null {
  if (delegate) return manager ? { region, manager } : { region, community };
  if (manager || community) return { region };
  return region ? {} : null;
}

/** From the country down to the level itself. */
export function breadcrumb(level: Level): Level[] {
  const parent = parentLevel(level);
  return parent ? [...breadcrumb(parent), level] : [level];
}

/**
 * The level a pressed delegate opens: inside the current community if the delegate has alerts
 * there, otherwise under its manager. The clinics view does not use this.
 */
export function delegateLevel(
  current: Level,
  delegateId: string,
  org: Org,
  alerts: Alert[],
): Level {
  const { region, community } = current;
  if (community && alerts.some((a) => a.delegateId === delegateId && a.community === community)) {
    return { region, community, delegate: delegateId };
  }
  const managerId = org.delegates.find((d) => d.id === delegateId)?.managerId;
  const manager = org.managers.find((m) => m.id === managerId);
  return manager ? { region: manager.zone, manager: manager.id, delegate: delegateId } : current;
}

/** One alert per clinic at risk: pending, high and late; the latest of them, latest first (D621). */
export function riskOf(alerts: Alert[]): Alert[] {
  const risky = alerts
    .filter((a) => a.status === "pending" && a.priority === "high" && isLate(a))
    .sort((a, b) => (a.expected ?? 0) - (b.expected ?? 0));
  const byClinic = new Map<string, Alert>();
  for (const a of risky) if (!byClinic.has(a.clinicId)) byClinic.set(a.clinicId, a);
  return [...byClinic.values()];
}
