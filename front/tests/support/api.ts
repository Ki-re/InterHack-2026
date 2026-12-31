// Invented API data and the network rules of the browser tests. Nothing here is real.
// Only `import type` from src: unit tests import these rows without a browser or Vite.
import { randomUUID } from "node:crypto";

import type { Page } from "@playwright/test";

import type { Agent } from "@/api/agents";
import type { AuthUser, UserRole } from "@/auth/auth-context";
import type { SalesAlert } from "@/types/alerts";
import type { Notification } from "@/types/notifications";
import type {
  AlertExecution,
  ClientExecution,
  ExecutionKpis,
  RegionalDashboardResponse,
} from "@/types/regional-dashboard";

export const agentRows: Agent[] = [
  { id: 1, name: "Delegat de prova 1", email: "delegat1@example.test", zone: "south", managerId: 11 },
  { id: 2, name: "Delegat de prova 2", email: "delegat2@example.test", zone: "south", managerId: 11 },
  { id: 3, name: "Delegat de prova 3", email: "delegat3@example.test", zone: "east", managerId: 12 },
];

/** The password of every account of the mock. */
export const PASSWORD = `pw-${randomUUID()}`;

export const managerRows = [
  { id: 11, name: "Cap de zona de prova 11", email: "cap11@example.test" },
  { id: 12, name: "Cap de zona de prova 12", email: "cap12@example.test" },
];

/** A bearer the mock knows: it names the role and, for a delegate, who. `tag` tells two apart. */
export const bearer = (role: UserRole, agentId = 1, tag = "seeded") =>
  role === "sales_delegate" ? `test.sales_delegate.${agentId}.${tag}` : `test.regional_manager.${tag}`;

export function account(role: UserRole, agentId = 1): AuthUser {
  const row = role === "sales_delegate" ? agentRows.find((a) => a.id === agentId)! : managerRows[0];
  return { id: row.id, name: row.name, email: row.email, role };
}

/** Every token the mock takes, with its owner's agent id (a manager has none): the seeded ones and those its sign-in gave out. */
const issued = new Map<string, number | null>([
  [bearer("regional_manager"), null],
  ...agentRows.map((a) => [bearer("sales_delegate", a.id), a.id] as const),
]);

/** Who a request comes from: null without a bearer the mock gave out, to the letter. */
function caller(header: string | undefined): { agentId: number | null } | null {
  const agentId = header?.startsWith("Bearer ") ? issued.get(header.slice("Bearer ".length)) : undefined;
  return agentId === undefined ? null : { agentId };
}

function login(body: { email: string; password: string }, tokens: string[]) {
  const email = body.email.toLowerCase();
  const agent = agentRows.find((a) => a.email === email);
  const manager = managerRows.find((m) => m.email === email);
  if (body.password !== PASSWORD || !(agent || manager)) return null;
  const role: UserRole = agent ? "sales_delegate" : "regional_manager";
  const row = (agent ?? manager)!;
  const token = bearer(role, agent?.id, `login-${randomUUID()}`);
  issued.set(token, agent?.id ?? null);
  tokens.push(token);
  return {
    access_token: token,
    token_type: "bearer",
    user: { id: row.id, name: row.name, email: row.email, role, agent_id: agent?.id ?? null },
  };
}

// [predicted next purchase, last order]: 0, 12, 167 and 537 days before the reference date 2025-12-29.
const late = {
  0: ["2025-12-29", "2025-11-14"],
  12: ["2025-12-17", "2025-11-02"],
  167: ["2025-07-15", "2025-05-31"],
  537: ["2024-07-10", "2024-05-26"],
} as const;

function alertRow(id: number, changes: Partial<SalesAlert> = {}, days: keyof typeof late = 12): SalesAlert {
  const [predictedNextPurchase, lastOrderDate] = late[days];
  const number = String(id).padStart(3, "0");
  return {
    id: String(id),
    clientName: `Clínica de prova ${number}`,
    riskLevel: (["high", "medium", "low"] as const)[id % 3],
    churnProbability: 40 + (id % 50),
    purchasePropensity: 30 + (id % 60),
    customerValue: (["high", "medium", "low"] as const)[id % 3],
    explanation: `Senyal inventat ${number}: el ritme de compra ha baixat.`,
    churnType: ["Total", "Combinat", "Producto 4566"][id % 3],
    status: "pending",
    interactions: [],
    events: [],
    alertContextJson: JSON.stringify({ inference_reference_date: "2025-12-29", ctx_dias_desde_compra: 60 }),
    predictedNextPurchase,
    lastOrderDate,
    ...changes,
  };
}

function withoutOptional(row: SalesAlert): SalesAlert {
  const { dismissReason, dismissedAt, alertContextJson, predictedNextPurchase, lastOrderDate, ...rest } = row;
  return rest;
}

const attended: Partial<SalesAlert> = {
  status: "attended",
  interactions: [
    {
      id: "int-1",
      handledBy: "phone",
      answered: true,
      result: "positive",
      notes: "Nota inventada",
      keepOpen: false,
      submittedAt: "2025-12-12T09:00:00Z",
    },
  ],
  events: [{ id: "evt-1", type: "closed", timestamp: "2025-12-12T09:00:00Z" }],
};

const dismissed: Partial<SalesAlert> = {
  status: "dismissed",
  dismissReason: "Motiu inventat",
  dismissedAt: "2025-12-11T09:00:00Z",
  events: [{ id: "evt-2", type: "dismissed", reason: "Motiu inventat", timestamp: "2025-12-11T09:00:00Z" }],
};

/** Rows of `/alerts`, keyed by agent id. The route handler sends the missing optional fields as null. */
export const alertRows: Record<number, SalesAlert[]> = {
  1: [
    alertRow(1, { churnType: "Total" }, 167),
    alertRow(2, { churnType: "Combinat" }, 12),
    // Every optional field null.
    withoutOptional(alertRow(3)),
    // 60 characters.
    alertRow(4, { clientName: "Clínica Dental de Prova amb un Nom Molt Llarg de la Plana 04" }, 0),
    alertRow(5, { clientName: "Clínica Dental $& Associats", churnType: "Producto 4566" }, 537),
    alertRow(6, attended),
    alertRow(7, dismissed),
    ...Array.from({ length: 75 }, (_, index) => alertRow(index + 8)),
  ],
  2: [alertRow(201), alertRow(202, attended)],
  3: [],
};

function notice(id: number, agentId: number, alertId: string): Notification {
  return {
    id,
    agent_id: agentId,
    alert_id: alertId,
    title: `🔔 Avís de prova ${id}`,
    body: `Cos inventat de la notificació ${id}.`,
    created_at: "2025-12-28T09:00:00Z",
    read_at: null,
  };
}

const notificationRows: Record<number, Notification[]> = {
  1: [notice(1, 1, "1"), notice(2, 1, "2"), notice(3, 1, "4")],
  2: [notice(4, 2, "201")],
  3: [],
};

function kpis(
  [totalAlerts, pendingAlerts, attendedAlerts, dismissedAlerts]: [number, number, number, number],
  [attendedRate, dismissalRate, highRiskBacklog, overdueFollowups]: [number, number, number, number],
  averageResponseHours: number | null,
  executionScore: number,
  status: ExecutionKpis["status"],
): ExecutionKpis {
  return {
    totalAlerts,
    pendingAlerts,
    attendedAlerts,
    dismissedAlerts,
    attendedRate,
    dismissalRate,
    highRiskBacklog,
    overdueFollowups,
    averageResponseHours,
    executionScore,
    status,
  };
}

// What `_calculate_kpis` (back/app/services/regional_dashboard.py) returns for the alerts below.
const countryKpis = kpis([11, 4, 6, 1], [55, 9, 2, 1], 20.3, 45, "critical");
const southKpis = kpis([8, 3, 4, 1], [50, 12, 1, 1], 20, 40, "critical");
const eastKpis = kpis([3, 1, 2, 0], [67, 0, 1, 0], 21, 59, "warning");
const agent1Kpis = kpis([6, 2, 3, 1], [50, 17, 1, 1], 24.7, 37, "critical");
const agent2Kpis = kpis([2, 1, 1, 0], [50, 0, 0, 0], 6, 50, "critical");
const ccaa01Kpis = kpis([2, 1, 1, 0], [50, 0, 1, 1], 44, 21, "critical");
const ccaa08Kpis = kpis([3, 1, 2, 0], [67, 0, 0, 0], 15, 67, "warning");
const client103Kpis = kpis([1, 0, 0, 1], [0, 100, 0, 0], null, 0, "critical");

const createdAt = "2025-12-10T09:00:00Z";

// [predicted next purchase, last order] of the regional alerts; the others have `otherDates`.
const executionDates: Partial<Record<number, readonly [string, string]>> = {
  1001: late[167],
  1005: late[12],
  1008: late[0],
  1009: late[537],
};
const otherDates = ["2025-12-01", "2025-10-17"] as const;

// Client 103 has no community.
const clientCcaa: Partial<Record<number, string>> = { 101: "01", 102: "08", 104: "11", 105: "09" };

function execution(
  id: number,
  status: AlertExecution["status"],
  riskLevel: AlertExecution["riskLevel"],
  churnProbability: number,
  attendedAfterHours?: number,
): AlertExecution {
  const [predictedNextPurchase, lastOrderDate] = executionDates[id] ?? otherDates;
  return {
    id,
    status,
    riskLevel,
    churnProbability,
    purchasePropensity: 50,
    estimatedValue: 100,
    createdAt,
    // 1001 is the only overdue alert, relative to generatedAt or any later date.
    dueAt: id === 1001 ? "2025-12-20T09:00:00Z" : "2099-12-31T09:00:00Z",
    attendedAt:
      attendedAfterHours === undefined
        ? null
        : new Date(Date.parse(createdAt) + attendedAfterHours * 3_600_000).toISOString(),
    dismissedAt: status === "dismissed" ? "2025-12-11T09:00:00Z" : null,
    predictedNextPurchase,
    lastOrderDate,
  };
}

function client(id: number, blocks: ExecutionKpis, alerts: AlertExecution[]): ClientExecution {
  return { id, name: `Clínica de prova ${id}`, customerValue: "medium", segment: "standard", codCcaa: clientCcaa[id] ?? null, kpis: blocks, alerts };
}

export const regionalResponse: RegionalDashboardResponse = {
  generatedAt: "2025-12-29T09:00:00Z",
  referenceDate: "2025-12-29",
  kpis: countryKpis,
  regions: [
    {
      id: 1,
      slug: "south",
      name: "Sud",
      kpis: southKpis,
      managers: [
        {
          id: 11,
          name: "Cap de zona de prova 11",
          email: "cap11@example.test",
          kpis: southKpis,
          agents: [
            {
              id: 1,
              name: "Delegat de prova 1",
              email: "delegat1@example.test",
              codCcaa: "01",
              kpis: agent1Kpis,
              clients: [
                // community 01
                client(101, ccaa01Kpis, [
                  execution(1001, "pending", "high", 80),
                  execution(1002, "attended", "medium", 40, 44),
                ]),
                // community 08
                client(102, ccaa08Kpis, [
                  execution(1003, "attended", "low", 20, 10),
                  execution(1004, "attended", "medium", 50, 20),
                  execution(1005, "pending", "medium", 60),
                ]),
                // no community: outside the 17
                client(103, client103Kpis, [execution(1006, "dismissed", "medium", 30)]),
              ],
            },
            {
              id: 2,
              name: "Delegat de prova 2",
              email: "delegat2@example.test",
              codCcaa: "11",
              kpis: agent2Kpis,
              clients: [
                // community 11
                client(104, agent2Kpis, [
                  execution(1007, "attended", "low", 10, 6),
                  execution(1008, "pending", "low", 20),
                ]),
              ],
            },
          ],
        },
      ],
      ccaaKpis: [
        { codCcaa: "01", kpis: ccaa01Kpis },
        { codCcaa: "08", kpis: ccaa08Kpis },
        { codCcaa: "11", kpis: agent2Kpis },
      ],
    },
    {
      id: 2,
      slug: "east",
      name: "Est",
      kpis: eastKpis,
      managers: [
        {
          id: 12,
          name: "Cap de zona de prova 12",
          email: "cap12@example.test",
          kpis: eastKpis,
          agents: [
            {
              id: 3,
              name: "Delegat de prova 3",
              email: "delegat3@example.test",
              codCcaa: "09",
              kpis: eastKpis,
              clients: [
                // community 09
                client(105, eastKpis, [
                  execution(1009, "pending", "high", 90),
                  execution(1010, "attended", "medium", 40, 12),
                  execution(1011, "attended", "low", 20, 30),
                ]),
              ],
            },
          ],
        },
      ],
      ccaaKpis: [{ codCcaa: "09", kpis: eastKpis }],
    },
  ],
  underperformers: (
    [
      ["agent", 1, "Delegat de prova 1", "Cap de zona de prova 11", "south", agent1Kpis],
      ["manager", 11, "Cap de zona de prova 11", null, "south", southKpis],
      ["agent", 2, "Delegat de prova 2", "Cap de zona de prova 11", "south", agent2Kpis],
      ["agent", 3, "Delegat de prova 3", "Cap de zona de prova 12", "east", eastKpis],
      ["manager", 12, "Cap de zona de prova 12", null, "east", eastKpis],
    ] as const
  ).map(([level, id, name, parentName, regionSlug, blocks]) => ({
    level,
    id,
    name,
    parentName,
    regionSlug,
    executionScore: blocks.executionScore,
    pendingAlerts: blocks.pendingAlerts,
    highRiskBacklog: blocks.highRiskBacklog,
    overdueFollowups: blocks.overdueFollowups,
  })),
};

const emptyRegional: RegionalDashboardResponse = {
  generatedAt: regionalResponse.generatedAt,
  kpis: kpis([0, 0, 0, 0], [0, 0, 0, 0], null, 0, "critical"),
  regions: [],
  underperformers: [],
};

/**
 * Tests never leave this machine: requests to any origin but the app's are aborted.
 * Returns the list of their URLs, filled as the page runs.
 */
export async function blockOutside(page: Page, baseURL: string): Promise<string[]> {
  const origin = new URL(baseURL).origin;
  const outside: string[] = [];
  await page.context().route(
    (url) => url.origin !== origin,
    (route) => {
      outside.push(route.request().url());
      return route.abort();
    },
  );
  return outside;
}

export type ApiRequest = { method: string; path: string; headers: Record<string, string> };

export type ApiMock = {
  /**
   * May be changed at any time. "error": every request answers 500. "empty": no alerts, notices or
   * regions (the agents stay). "hang": no request is ever answered.
   */
  mode: "ok" | "error" | "empty" | "hang";
  /** Every request under /api. `path` is what follows /api, with the query. */
  requests: ApiRequest[];
  /** The token of every sign-in, as it was given out. */
  tokens: string[];
  outside: string[];
};

export async function mockApi(page: Page, baseURL: string): Promise<ApiMock> {
  const api: ApiMock = { mode: "ok", requests: [], tokens: [], outside: await blockOutside(page, baseURL) };
  const origin = new URL(baseURL).origin;

  await page.context().route(
    (url) => url.origin === origin && url.pathname.startsWith("/api/"),
    async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const path = url.pathname.slice("/api".length);
      api.requests.push({ method: request.method(), path: path + url.search, headers: request.headers() });

      if (api.mode === "hang") return;
      if (api.mode === "error") return route.fulfill({ status: 500, json: { detail: "Error inventat" } });

      if (request.method() === "POST" && path === "/auth/login") {
        const session = login(request.postDataJSON(), api.tokens);
        return session
          ? route.fulfill({ json: session })
          : route.fulfill({ status: 401, json: { detail: "Invalid email or password." } });
      }

      // as the server: no sign-in, no data; a delegate only their own, and no regional figures
      const who = caller(request.headers().authorization);
      if (!who) return route.fulfill({ status: 401, json: { detail: "Could not validate credentials." } });
      const asked = url.searchParams.get("agent_id");
      const own = who.agentId;
      if (own !== null && ((asked !== null && Number(asked) !== own) || path === "/regional-dashboard")) {
        return route.fulfill({ status: 403, json: { detail: "Not allowed." } });
      }

      const empty = api.mode === "empty";
      const agentId = asked ?? (own === null ? null : String(own));
      const rows = <T>(byAgent: Record<number, T[]>): T[] =>
        empty ? [] : agentId === null ? Object.values(byAgent).flat() : (byAgent[Number(agentId)] ?? []);

      let body: unknown;
      if (request.method() === "GET") {
        if (path === "/agents") body = agentRows.filter((a) => own === null || a.id === own);
        if (path === "/notifications") body = rows(notificationRows);
        if (path === "/regional-dashboard") body = empty ? emptyRegional : regionalResponse;
        if (path === "/alerts") {
          body = rows(alertRows).map((row) => ({
            ...row,
            dismissReason: row.dismissReason ?? null,
            dismissedAt: row.dismissedAt ?? null,
            alertContextJson: row.alertContextJson ?? null,
            predictedNextPurchase: row.predictedNextPurchase ?? null,
            lastOrderDate: row.lastOrderDate ?? null,
          }));
        }
      }
      return body === undefined
        ? route.fulfill({ status: 404, json: { detail: "Not Found" } })
        : route.fulfill({ json: body });
    },
  );
  return api;
}
