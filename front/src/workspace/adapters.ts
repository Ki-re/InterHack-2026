// The signed-in responses in the shape of the demo's data, with the API's own figures.
// Pure: the current time is an argument. Day offsets count from `today` (the date the data stops
// at); overdue and "a week ago" go by `now`, as the server does.
import type { Agent } from "@/api/agents";
import { daysBetween } from "@/domain/dates";
import { halfEven, kpisOf, meanResponseHours } from "@/domain/kpis";
import type { Alert, HistoryEntry, Kpis, Org, Zone } from "@/domain/types";
import type { CustomerValue, SalesAlert } from "@/types/alerts";
import type {
  AlertExecution,
  ClientExecution,
  RegionalDashboardResponse,
} from "@/types/regional-dashboard";

export type RealData = { alerts: Alert[]; org: Org; today: Date; referenceDate?: Date };

const ZONES: Zone[] = ["south", "canary", "east", "north", "balearic"]; // the design's order (D590)

/** The calendar day written in an ISO date or date-time, at local noon; else null. */
function calendarDay(value: unknown): Date | null {
  const match =
    typeof value === "string" &&
    /^(\d{4})-(\d{2})-(\d{2})(?:[T ][\d:.]+(?:Z|[+-]\d{2}:?\d{2})?)?$/.exec(value);
  if (!match) return null;
  const [year, month, day] = match.slice(1, 4).map(Number);
  const date = new Date(year, month - 1, day, 12);
  return date.getMonth() === month - 1 && date.getDate() === day ? date : null;
}

/** A timestamp in ms. The server's database drops the zone, and those times are UTC. */
export function instant(value: string | null | undefined): number | null {
  if (!value) return null;
  const ms = Date.parse(/[T ][\d:.]+$/.test(value) ? `${value}Z` : value);
  return Number.isNaN(ms) ? null : ms;
}

function offset(today: Date, value: string | null | undefined): number | null {
  const date = calendarDay(value);
  return date ? daysBetween(today, date) : null;
}

/** A history entry for something that happened at `at`; none if that time is unknown. */
function entry(today: Date, at: string | null | undefined, keys: string[], note?: string) {
  const ms = instant(at);
  if (ms === null) return [];
  const day = daysBetween(today, new Date(ms));
  const item: HistoryEntry = { day, parts: keys.map((key) => ({ key })), ...(note && { note }) };
  return [{ ms, item }];
}

const OUTCOMES = {
  phone: ["answered", "answered", "not_answered"],
  visit: ["visitSuccessful", "visit_ok", "visit_fail"],
  email: ["emailResponseReceived", "email_received", "email_no_response"],
} as const;

/** Interactions and events, newest first. */
function history(row: SalesAlert, today: Date): HistoryEntry[] {
  const calls = row.interactions.flatMap((i) => {
    const outcome = i.handledBy === "other" ? null : OUTCOMES[i.handledBy];
    const keys = [
      i.handledBy,
      ...(outcome ? [i[outcome[0]] ? outcome[1] : outcome[2]] : []),
      ...(i.result ? [`result_${i.result}`] : []),
    ];
    return entry(today, i.submittedAt, keys.map((key) => `changelog.${key}`), i.notes);
  });
  const events = row.events.flatMap((e) =>
    entry(today, e.timestamp, [`changelog.event_${e.type}`], e.reason),
  );
  // a dismissal may be recorded only on the alert itself
  const dismissal =
    row.status === "dismissed" && !row.events.some((e) => e.type === "dismissed")
      ? entry(today, row.dismissedAt, ["changelog.event_dismissed"], row.dismissReason)
      : [];
  return [...calls, ...events, ...dismissal].sort((a, b) => b.ms - a.ms).map((x) => x.item);
}

/** `Total`, `Combinat` or `Producto N`. */
function churnType(value: string): Alert["type"] {
  if (/^total$/i.test(value)) return { kind: "total" };
  if (/^combinat$/i.test(value)) return { kind: "combined" };
  return { kind: "product", label: value.replace(/^producto\s+/i, "") };
}

/** The latest `inference_reference_date` in the alerts' context. */
function inferenceDate(rows: SalesAlert[]): Date | undefined {
  const dates = rows.flatMap((row) => {
    try {
      const date = calendarDay(JSON.parse(row.alertContextJson ?? "").inference_reference_date);
      return date ? [date] : [];
    } catch {
      return [];
    }
  });
  return dates.sort((a, b) => b.getTime() - a.getTime())[0];
}

function orgOf(managers: Org["managers"], delegates: Org["delegates"]): Org {
  const zones = ZONES.filter((zone) => managers.some((m) => m.zone === zone));
  return { zones, managers, delegates };
}

/** The rows of `/alerts?agent_id=` for one delegate. They have no created, due or attended date. */
export function delegateData(
  rows: SalesAlert[],
  agents: Agent[],
  delegateId: string,
  now: Date,
): RealData {
  const referenceDate = inferenceDate(rows);
  const today = referenceDate ?? now;
  const managers = new Map(
    agents.map((a) => [a.managerId, { id: String(a.managerId), name: "", zone: a.zone }]),
  );
  const delegates = agents.map((a) => ({
    id: String(a.id),
    name: a.name,
    managerId: String(a.managerId),
  }));
  const alerts = rows.map(
    (row): Alert => ({
      id: row.id,
      clinicId: row.clientName, // the rows carry no client id
      clinicName: row.clientName,
      delegateId,
      community: null,
      priority: row.riskLevel,
      churn: row.churnProbability,
      propensity: row.purchasePropensity,
      value: row.customerValue,
      type: churnType(row.churnType),
      status: row.status,
      explanation: row.explanation,
      lastOrder: offset(today, row.lastOrderDate),
      expected: offset(today, row.predictedNextPurchase),
      overdue: row.status === "pending" ? null : false,
      responseHours: null,
      isNew: false,
      history: history(row, today),
    }),
  );
  return { alerts, org: orgOf([...managers.values()], delegates), today, referenceDate };
}

type Owner = { delegateId: string; client: ClientExecution };

function customerValue(value: string): CustomerValue {
  return value === "low" || value === "high" ? value : "medium";
}

function regionalAlert(row: AlertExecution, owner: Owner, today: Date, now: Date): Alert {
  const { delegateId, client } = owner;
  const created = instant(row.createdAt);
  const attended = instant(row.attendedAt);
  const due = instant(row.dueAt);
  const handled =
    row.status === "attended"
      ? entry(today, row.attendedAt, ["changelog.event_closed"])
      : row.status === "dismissed"
        ? entry(today, row.dismissedAt, ["changelog.event_dismissed"])
        : [];
  return {
    id: String(row.id),
    clinicId: String(client.id),
    clinicName: client.name,
    delegateId,
    community: client.codCcaa ?? null,
    priority: row.riskLevel,
    churn: row.churnProbability,
    propensity: row.purchasePropensity,
    value: customerValue(client.customerValue),
    type: { kind: "total" }, // the response has no churn type, and no regional screen shows one
    status: row.status,
    lastOrder: offset(today, row.lastOrderDate),
    expected: offset(today, row.predictedNextPurchase),
    overdue: row.status !== "pending" ? false : due === null ? null : due < now.getTime(),
    // the server's two divisions, in its order
    responseHours:
      attended === null || created === null ? null : (attended - created) / 1000 / 3600,
    isNew: false,
    history: handled.map((x) => x.item),
  };
}

function regionalRows(response: RegionalDashboardResponse) {
  return response.regions.flatMap((region) =>
    region.managers.flatMap((manager) =>
      manager.agents.flatMap((agent) =>
        agent.clients.flatMap((client) =>
          client.alerts.map((row) => ({ row, delegateId: String(agent.id), client })),
        ),
      ),
    ),
  );
}

function snapshotClock(response: RegionalDashboardResponse, fallback: Date): Date {
  const generated = instant(response.generatedAt);
  return generated === null ? fallback : new Date(generated);
}

export function regionalData(response: RegionalDashboardResponse, now: Date): RealData {
  const clock = snapshotClock(response, now);
  const referenceDate = calendarDay(response.referenceDate) ?? undefined;
  const today = referenceDate ?? clock;
  const managers = response.regions.flatMap((region) =>
    region.managers.map((m) => ({ id: String(m.id), name: m.name, zone: region.slug })),
  );
  const delegates = response.regions.flatMap((region) =>
    region.managers.flatMap((m) =>
      m.agents.map((a) => ({ id: String(a.id), name: a.name, managerId: String(m.id) })),
    ),
  );
  const clients = response.regions.flatMap((region) =>
    region.managers.flatMap((m) =>
      m.agents.flatMap((a) =>
        a.clients.map((c) => ({
          id: String(c.id),
          name: c.name,
          delegateId: String(a.id),
          value: customerValue(c.customerValue),
          community: c.codCcaa ?? null,
        })),
      ),
    ),
  );
  const alerts = regionalRows(response).map((x) => regionalAlert(x.row, x, today, clock));
  return { alerts, org: { ...orgOf(managers, delegates), clients }, today, referenceDate };
}

/** The regional list as it was seven days before `now`. */
export function alertsWeekAgo(response: RegionalDashboardResponse, now: Date): Alert[] {
  const clock = snapshotClock(response, now);
  const cut = new Date(clock.getTime() - 7 * 86_400_000);
  const today = calendarDay(response.referenceDate) ?? clock;
  const after = (at: string | null) => (instant(at) ?? -Infinity) > cut.getTime();
  return regionalRows(response)
    .filter((x) => !after(x.row.createdAt))
    .map((x) => {
      const { row } = x;
      const reopened =
        (row.status === "attended" && after(row.attendedAt)) ||
        (row.status === "dismissed" && after(row.dismissedAt));
      const then: AlertExecution = {
        ...row,
        status: reopened ? "pending" : row.status,
        attendedAt: after(row.attendedAt) ? null : row.attendedAt,
      };
      return regionalAlert(then, x, today, cut);
    });
}

export function realKpis(alerts: Alert[]): Kpis {
  return kpisOf(alerts, halfEven, meanResponseHours(alerts));
}
