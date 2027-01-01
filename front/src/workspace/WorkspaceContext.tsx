// What the screens read, for both kinds of session. The demo provides it (demo/DemoWorkspace.tsx);
// actions change memory only, so both providers share `useMemoryActions`.
import { createContext, useContext, useState } from "react";

import type { Alert, Delegate, HistoryEntry, Kpis, Notice, Org } from "@/domain/types";
import type { HandlingChannel, InteractionResult } from "@/types/alerts";

/** The action form. `contacted` is not asked for the channel "other". */
export type ActionInput = {
  channel: HandlingChannel;
  contacted: boolean;
  result: InteractionResult;
  keepOpen: boolean;
  note: string;
};

export type Undo = () => void;

/** A question: the place of a suggested one (0 to 2), or the typed text. */
export type Question = number | string;

/** A chat that nothing was asked in yet has this. */
export const FIRST_CHAT: readonly Question[] = [0];

export type Actions = {
  record: (alertId: string, input: ActionInput) => Undo;
  dismiss: (alertId: string, reason: string) => Undo;
  recover: (alertId: string) => Undo;
  chats: Readonly<Record<string, readonly Question[]>>; // by alert id
  ask: (alertId: string, question: Question) => void;
};

export type Workspace = Actions & {
  mode: "demo" | "real";
  role: "delegate" | "regional";
  today: Date; // day 0 of every offset
  referenceDate?: Date; // signed-in data stops here
  state: "ready" | "loading" | "error";
  retry: () => void;
  org: Org;
  alerts: Alert[]; // delegate: the chosen delegate's; regional: all
  delegateId: string;
  chooseDelegate: (id: string) => void;
  newDelegate?: Pick<Delegate, "name"> & { id: "new" }; // demo only, not in `org`
  notices: Notice[];
  noticesLoaded: boolean;
  noticesError?: boolean;
  markRead: (noticeId: string) => void;
  markAllRead: () => void;
  kpis: (alerts: Alert[], of?: "client") => Kpis;
  weekAgo: (alerts: Alert[], of?: "client") => Kpis | null;
  leave: () => void;
};

export const WorkspaceContext = createContext<Workspace | null>(null);

export function useWorkspace(): Workspace {
  const workspace = useContext(WorkspaceContext);
  if (!workspace) throw new Error("useWorkspace needs a workspace around it");
  return workspace;
}

/** Appends `demo=delegate|regional` to link hrefs inside demo mode while keeping normal clicks clean. */
export function demoHref(to: string, mode: Workspace["mode"], role: Workspace["role"]): string {
  if (mode !== "demo") return to;
  const [base, hash = ""] = to.split("#");
  const [path, query = ""] = base.split("?");
  const params = new URLSearchParams(query);
  params.set("demo", role);
  const next = `${path}?${params.toString()}`;
  return hash ? `${next}#${hash}` : next;
}

export function useDemoHref(): (to: string) => string {
  const workspace = useContext(WorkspaceContext);
  return (to: string) => (workspace ? demoHref(to, workspace.mode, workspace.role) : to);
}

export type Change = Pick<Alert, "status" | "history">;

/** `reopenedOverdue`: whether a handled alert that is pending again is overdue. */
export function applyChanges(
  base: Alert[],
  changes: Readonly<Record<string, Change>>,
  reopenedOverdue: (alert: Alert) => boolean | null,
): Alert[] {
  return base.map((alert) => {
    const change = changes[alert.id];
    if (!change) return alert;
    const overdue =
      change.status !== "pending" ? false : alert.status === "pending" ? alert.overdue : reopenedOverdue(alert);
    return { ...alert, ...change, overdue };
  });
}

/** The history line of an action (D755). `day` counts from the workspace's today. */
export function actionEntry({ channel, contacted, result, note }: ActionInput, day: number): HistoryEntry {
  const answer = { phone: "answered", visit: "visit_ok", email: "email_response", other: null }[channel];
  const reached = !answer || contacted;
  const keys = [
    `changelog.${channel}`,
    ...(answer ? [`form.${answer}.${contacted ? "yes" : "no"}`] : []),
    ...(reached ? [`changelog.result_${result}`] : []),
  ];
  const typed = reached ? note.trim() : "";
  return { day, parts: keys.map((key) => ({ key })), ...(typed && { note: typed }) };
}

export function useMemoryActions(
  base: Alert[],
  reopenedOverdue: (alert: Alert) => boolean | null,
  actionDay: () => number, // the day of an action taken now, counted from the workspace's today
): Actions & { alerts: Alert[] } {
  const [changes, setChanges] = useState<Readonly<Record<string, Change>>>({});
  const [chats, setChats] = useState<Actions["chats"]>({});

  /** Undo puts this one alert back as it was; other alerts keep what was done since. */
  function change(id: string, status: Alert["status"], entry: HistoryEntry): Undo {
    const alert = base.find((a) => a.id === id);
    if (!alert) return () => {};
    const previous = changes[id];
    const history = [entry, ...(previous ?? alert).history];
    setChanges((all) => ({ ...all, [id]: { status, history } }));
    return () =>
      setChanges((all) => {
        const next = { ...all };
        if (previous) next[id] = previous;
        else delete next[id];
        return next;
      });
  }

  const event = (key: string, note?: string): HistoryEntry => ({
    day: actionDay(),
    parts: [{ key }],
    ...(note && { note }),
  });

  return {
    alerts: applyChanges(base, changes, reopenedOverdue),
    record: (id, input) => change(id, input.keepOpen ? "pending" : "attended", actionEntry(input, actionDay())),
    dismiss: (id, reason) => change(id, "dismissed", event("changelog.event_dismissed", reason.trim())),
    recover: (id) => change(id, "pending", event("changelog.event_reopened")),
    chats,
    ask: (id, question) =>
      setChats((all) => ({ ...all, [id]: [...(all[id] ?? FIRST_CHAT), question] })),
  };
}
