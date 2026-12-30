// The signed-in workspace: the API's data in the shared model. Actions and read marks change
// memory only. The route says which data is loaded (`area`), not the user's role.
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { getRegionalDashboard } from "@/api/regional-dashboard";
import { useAuth } from "@/auth/auth-context";
import { daysBetween } from "@/domain/dates";
import type { Alert, Notice } from "@/domain/types";
import { useAgents } from "@/hooks/useAgents";
import { useAlerts } from "@/hooks/useAlerts";
import { useNotifications } from "@/hooks/useNotifications";
import { useGo } from "@/lib/navigate";
import { withStorage } from "@/lib/storage";
import type { Notification } from "@/types/notifications";

import { alertsWeekAgo, delegateData, instant, realKpis, regionalData, type RealData } from "./adapters";
import { useMemoryActions, WorkspaceContext, type Workspace } from "./WorkspaceContext";

const DELEGATE_KEY = "keepinibsa.delegate";

function storedDelegate() {
  try {
    return sessionStorage.getItem(DELEGATE_KEY);
  } catch {
    return null;
  }
}

function storeDelegate(id: string) {
  try {
    sessionStorage.setItem(DELEGATE_KEY, id);
  } catch {
    // blocked: the choice lasts while the screens are open
  }
}

/** Nothing to show yet: loading or failed. */
function noData(now: Date): RealData {
  return { alerts: [], org: { zones: [], managers: [], delegates: [] }, today: now };
}

/** The server's title and body start with an emoji, which the design does not show. */
const plain = (text: string) => text.replace(/^[\p{Extended_Pictographic}\uFE0F\s]+/u, "");

/** The newest row of each alert, in the server's order and language. */
function toNotices(rows: Notification[], now: Date): Notice[] {
  const newest = new Map<string, Notification>();
  for (const row of rows) {
    const other = newest.get(row.alert_id);
    if (!other || (instant(row.created_at) ?? 0) > (instant(other.created_at) ?? 0)) {
      newest.set(row.alert_id, row);
    }
  }
  return rows
    .filter((row) => newest.get(row.alert_id) === row)
    .map((row) => {
      const ms = now.getTime() - (instant(row.created_at) ?? now.getTime());
      const minutes = Math.max(0, Math.floor(ms / 60_000));
      const ago: Notice["ago"] =
        minutes < 60
          ? { unit: "minutes", n: minutes }
          : minutes < 24 * 60
            ? { unit: "hours", n: Math.floor(minutes / 60) }
            : { unit: "days", n: Math.floor(minutes / (24 * 60)) };
      return {
        id: String(row.id),
        alertId: row.alert_id,
        title: plain(row.title),
        body: plain(row.body),
        ago,
        unread: row.read_at === null,
      };
    });
}

type AreaProps = { leave: () => void; children: ReactNode };

export function RealWorkspace({ area, children }: { area: Workspace["role"]; children: ReactNode }) {
  const { logout } = useAuth();
  const go = useGo();
  // As in the demo: sign out once these screens are gone. Signing out first would let their guard
  // send the visitor to /demo, not to the landing page.
  const leaving = useRef(false);
  const signOut = useRef(logout);
  signOut.current = logout;
  useEffect(
    () => () => {
      if (!leaving.current) return;
      signOut.current();
      withStorage(() => sessionStorage.removeItem(DELEGATE_KEY));
    },
    [],
  );
  const leave = () => {
    leaving.current = true;
    go("/");
  };

  const Area = area === "regional" ? Regional : Delegate;
  return <Area leave={leave}>{children}</Area>;
}

/** What both areas share. `reopenedOverdue` is unknown: the model keeps no due date. */
function useShared(data: RealData) {
  // an action is dated by the real clock, on the scale of the server's entries
  const actionDay = () => daysBetween(data.today, new Date());
  const { alerts, ...actions } = useMemoryActions(data.alerts, () => null, actionDay);
  return {
    ...actions,
    alerts,
    mode: "real" as const,
    today: data.today,
    referenceDate: data.referenceDate,
    org: data.org,
    kpis: (list: Alert[]) => realKpis(list),
  };
}

function Delegate({ leave, children }: AreaProps) {
  const [fallbackNow] = useState(() => new Date());
  const [choice, setChoice] = useState(storedDelegate);
  const agents = useAgents();
  const agent = agents.data?.find((a) => String(a.id) === choice) ?? agents.data?.[0];
  const rows = useAlerts(agent?.id);
  const delegateId = agent ? String(agent.id) : "";
  const updatedAt = rows.dataUpdatedAt || agents.dataUpdatedAt;
  const arrived = useMemo(
    () => (updatedAt ? new Date(updatedAt) : fallbackNow),
    [updatedAt, fallbackNow],
  );
  // only the chosen delegate's rows, never the previous one's
  const data = useMemo(
    () => (agents.data ? delegateData(rows.data ?? [], agents.data, delegateId, arrived) : noData(arrived)),
    [agents.data, rows.data, delegateId, arrived],
  );
  const {
    notifications,
    loaded: noticesLoaded,
    error: noticesError,
    retry: retryNotices,
    markRead,
    markAllRead,
  } = useNotifications(agent?.id ?? null);

  const workspace: Workspace = {
    ...useShared(data),
    role: "delegate",
    state:
      agents.isLoadingError || rows.isLoadingError
        ? "error"
        : agents.isPending || (agent && rows.isPending)
          ? "loading"
          : "ready",
    retry: () => {
      if (agents.isError) void agents.refetch();
      // without an agent, a refetch would ask for every delegate's alerts
      if (agent && rows.isError) void rows.refetch();
      if (agent && noticesError) retryNotices();
    },
    delegateId,
    chooseDelegate: (id) => {
      storeDelegate(id);
      setChoice(id);
    },
    notices: toNotices(notifications, new Date()),
    noticesLoaded,
    noticesError,
    markRead: (id) => markRead(Number(id)),
    markAllRead,
    weekAgo: () => null, // `/alerts` has no dates to go back by
    leave,
  };

  return <WorkspaceContext.Provider value={workspace}>{children}</WorkspaceContext.Provider>;
}

function Regional({ leave, children }: AreaProps) {
  const [fallbackNow] = useState(() => new Date());
  const dashboard = useQuery({
    queryKey: ["regional-dashboard", null],
    queryFn: () => getRegionalDashboard(),
  });
  const arrived = useMemo(
    () => (dashboard.dataUpdatedAt ? new Date(dashboard.dataUpdatedAt) : fallbackNow),
    [dashboard.dataUpdatedAt, fallbackNow],
  );
  const data = useMemo(
    () => (dashboard.data ? regionalData(dashboard.data, arrived) : noData(arrived)),
    [dashboard.data, arrived],
  );
  const before = useMemo(
    () => dashboard.data && alertsWeekAgo(dashboard.data, arrived),
    [dashboard.data, arrived],
  );

  const workspace: Workspace = {
    ...useShared(data),
    role: "regional",
    state: dashboard.isLoadingError ? "error" : dashboard.isPending ? "loading" : "ready",
    retry: () => void dashboard.refetch(),
    delegateId: "",
    chooseDelegate: () => {},
    notices: [],
    noticesLoaded: true,
    markRead: () => {},
    markAllRead: () => {},
    weekAgo: (list) => {
      if (!before) return null;
      const ids = new Set(list.map((a) => a.id));
      const matched = before.filter((a) => ids.has(a.id));
      return matched.length ? realKpis(matched) : null;
    },
    leave,
  };

  return <WorkspaceContext.Provider value={workspace}>{children}</WorkspaceContext.Provider>;
}
