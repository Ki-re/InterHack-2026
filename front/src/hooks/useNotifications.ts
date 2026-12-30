import { useEffect, useState } from "react";

import { apiRequest } from "@/api/client";
import type { Notification } from "@/types/notifications";

async function fetchNotifications(agentId: number): Promise<Notification[]> {
  return apiRequest<Notification[]>(`/notifications?agent_id=${agentId}`);
}

/** One delegate's notices, polled. Marking as read changes memory only: nothing is sent. */
export function useNotifications(agentId: number | null) {
  const [loaded, setLoaded] = useState<{ agentId: number; rows: Notification[] }>();
  const [failedAgentId, setFailedAgentId] = useState<number | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  // kept apart from the rows, so that the next poll does not undo it
  const [read, setRead] = useState<ReadonlyMap<number, string>>(new Map());

  useEffect(() => {
    if (agentId === null) return;

    let cancelled = false;

    async function load() {
      try {
        const rows = await fetchNotifications(agentId!);
        if (!cancelled) {
          setLoaded({ agentId: agentId!, rows });
          setFailedAgentId((prev) => (prev === agentId ? null : prev));
        }
      } catch {
        if (!cancelled) setFailedAgentId(agentId);
      }
    }

    void load();
    const interval = setInterval(load, 60_000);
    return () => { cancelled = true; clearInterval(interval); };
  }, [agentId, reloadToken]);

  // never the previous delegate's rows
  const rows = loaded && loaded.agentId === agentId ? loaded.rows : [];
  const notifications = rows.map((n) => ({ ...n, read_at: n.read_at ?? read.get(n.id) ?? null }));
  const unreadCount = notifications.filter((n) => n.read_at === null).length;

  const mark = (ids: number[]) => {
    const now = new Date().toISOString();
    setRead((all) => new Map([...all, ...ids.map((id) => [id, now] as const)]));
  };
  const markRead = (id: number) => mark([id]);
  const markAllRead = () => mark(rows.map((n) => n.id));
  const hasLoaded = agentId !== null && loaded?.agentId === agentId;
  const error = agentId !== null && failedAgentId === agentId && !hasLoaded;
  const retry = () => {
    if (agentId !== null) setFailedAgentId((prev) => (prev === agentId ? null : prev));
    setReloadToken((count) => count + 1);
  };

  return { notifications, unreadCount, loaded: hasLoaded, error, retry, markRead, markAllRead };
}
