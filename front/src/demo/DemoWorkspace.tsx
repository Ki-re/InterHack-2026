// The demo's workspace: generated data, memory only.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { matchPath, useLocation } from "react-router-dom";

import { useTranslation } from "@/contexts/LanguageContext";
import type { Alert, Notice } from "@/domain/types";
import { useGo } from "@/lib/navigate";
import { useMemoryActions, WorkspaceContext, type Workspace } from "@/workspace/WorkspaceContext";

import { demoAlerts } from "./alerts";
import { demoKpis, demoWeekAgo } from "./kpis";
import { demoNotices } from "./notices";
import { demoOrg, demoToday } from "./org";
import { endDemo } from "./session";

const TODAY = demoToday();

/** The generator's rule: overdue is more than 30 days past the expected date. */
const overdue = (alert: Alert) => alert.expected! < -30;

export function DemoWorkspace({ area, children }: { area: Workspace["role"]; children: ReactNode }) {
  const { t, language } = useTranslation();
  // `t` is new on every render; the names change with the language only.
  const org = useMemo(() => demoOrg(t), [language]);
  const base = useMemo(() => demoAlerts(t), [language]);
  const { alerts, ...actions } = useMemoryActions(base, overdue, () => 0);
  const { pathname } = useLocation();
  const [delegateId, chooseDelegate] = useState(() => {
    const match =
      matchPath("/dashboard/alerts/:alertId", pathname) ??
      matchPath("/assistant/:alertId", pathname);
    const alertId = match?.params.alertId;
    return (alertId && base.find((a) => a.id === alertId)?.delegateId) ?? "0";
  });
  const [read, setRead] = useState<ReadonlySet<string>>(new Set());

  // Notice ids repeat from one delegate to the next.
  const key = (noticeId: string) => `${delegateId}:${noticeId}`;
  // from `base`: handling an alert does not take its notice away
  const sent = useMemo(
    () => demoNotices(base, delegateId, { t, today: TODAY, language }),
    [base, delegateId],
  );
  const notices: Notice[] = sent.map((n) => ({ ...n, unread: n.unread && !read.has(key(n.id)) }));
  const markRead = (...ids: string[]) => setRead((all) => new Set([...all, ...ids.map(key)]));

  // The demo ends once its screens are gone: ending it first would send the visitor to the
  // guard of the screen still shown, not to the landing page.
  const leaving = useRef(false);
  const go = useGo();
  useEffect(
    () => () => {
      if (leaving.current) endDemo();
    },
    [],
  );

  const workspace: Workspace = {
    ...actions,
    mode: "demo",
    role: area,
    today: TODAY,
    state: "ready",
    retry: () => {},
    org,
    alerts: area === "regional" ? alerts : alerts.filter((a) => a.delegateId === delegateId),
    delegateId,
    chooseDelegate,
    newDelegate: { id: "new", name: t("ui.list.new_delegate") },
    notices,
    noticesLoaded: true,
    markRead: (id) => markRead(id),
    markAllRead: () => markRead(...sent.map((n) => n.id)),
    kpis: demoKpis,
    weekAgo: demoWeekAgo,
    leave: () => {
      leaving.current = true;
      go("/");
    },
  };

  return <WorkspaceContext.Provider value={workspace}>{children}</WorkspaceContext.Provider>;
}
