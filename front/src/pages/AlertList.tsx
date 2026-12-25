// The delegate's list (D562-575): whom to call first. It is unmounted while another screen is open,
// so what it has to remember lives with the shell (`ListMemory`).
import { useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useOutletContext } from "react-router-dom";

import { AlertItem } from "@/components/alerts/AlertItem";
import { MoreMetrics } from "@/components/alerts/MoreMetrics";
import { inTab, Tabs, type TabId } from "@/components/alerts/Tabs";
import { StateBox } from "@/components/shell/StateBox";
import { useToast } from "@/components/shell/Toast";
import { Button } from "@/components/ui/button";
import { useTranslation } from "@/contexts/LanguageContext";
import { isLate } from "@/domain/sentences";
import type { Alert } from "@/domain/types";
import { endEntrance, entrance } from "@/lib/navigate";
import { useWorkspace } from "@/workspace/WorkspaceContext";

export type ListMemory = {
  tab: TabId;
  more: boolean;
  cur?: string; // the last opened alert
  from?: string; // the path of the screen before
  place?: number[]; // scroll of the window, `#main` and the list
};

const ORDER = { now: "order_now", rest: "order_rest", attended: "order_done", dismissed: "order_done" };

/** Pending by days late, handled by the day they were handled, newest first. Those without a date go last. */
function byTab(tab: TabId) {
  const key =
    tab === "now" || tab === "rest"
      ? (a: Alert) => a.expected ?? Number.MAX_SAFE_INTEGER
      : (a: Alert) => -(a.history[0]?.day ?? -Number.MAX_SAFE_INTEGER);
  return (a: Alert, b: Alert) => key(a) - key(b);
}

export function AlertList() {
  const { t } = useTranslation();
  const { alerts, today, recover, kpis } = useWorkspace();
  const toast = useToast();
  const memory = useOutletContext<ListMemory>();
  const [tab, setTab] = useState(memory.tab);
  const [cur, setCur] = useState(memory.cur);
  const scr = useRef<HTMLDivElement>(null);

  // Back from an alert the list returns to its place (D698 puts every other screen at the top, in Stage).
  useLayoutEffect(() => {
    const main = document.getElementById("main")!;
    if (entrance(memory.from, "/dashboard") === "back") {
      const [inWindow = 0, inMain = 0, inList = 0] = memory.place ?? [];
      window.scrollTo({ top: inWindow, behavior: "instant" });
      main.scrollTop = inMain;
      scr.current!.scrollTop = inList;
      document.getElementById(`c${memory.cur}`)?.focus({ preventScroll: true });
    }
    const list = scr.current!;
    return () => {
      memory.place = [window.scrollY, main.scrollTop, list.scrollTop];
    };
  }, [memory]);

  const rows = alerts.filter((a) => inTab(a, tab)).sort(byTab(tab));
  const figures = kpis(alerts);
  const count = rows.length === 1 ? "one" : "other";

  function select(next: TabId) {
    endEntrance();
    memory.tab = next;
    setTab(next);
    // a tab starts at the top of its rows
    if (scr.current) scr.current.scrollTop = 0;
  }

  // `cur` is on the row before the screen changes: it names the number that moves (3.7).
  function open(alert: Alert) {
    memory.cur = alert.id;
    flushSync(() => setCur(alert.id));
  }

  function recoverRow(alert: Alert) {
    endEntrance();
    const undo = recover(alert.id);
    toast(`${alert.clinicName}: ${t("changelog.event_reopened").toLowerCase()}.`, () => {
      endEntrance();
      undo();
    });
  }

  return (
    <>
      <div className="dh">
        <div>
          <h1 className="h1">
            {rows.length ? (
              <>
                <span id="hn">{rows.length}</span>
                {` ${t(`ui.list.${tab}_${count}`)}`}
              </>
            ) : (
              t(`ui.list.${tab}_zero`)
            )}
          </h1>
          <p className="ord" id="ord">
            {t(`ui.list.${ORDER[tab]}`)}
          </p>
        </div>
        {/* T15a adds the popover */}
        <Button type="button" variant="secondary" id="flt" aria-expanded={false} aria-controls="pop">
          {t("ui.list.filters")}
        </Button>
      </div>
      <Tabs tab={tab} alerts={alerts} onSelect={select} />
      <div className="scr" id="tb" role="tabpanel" aria-labelledby={`t-${tab}`} ref={scr}>
        {rows.length ? (
          <ul>
            {rows.map((alert, index) => (
              <AlertItem
                key={alert.id}
                alert={alert}
                today={today}
                index={index}
                first={tab === "now" && index === 0 && isLate(alert)}
                current={alert.id === cur}
                onOpen={open}
                onRecover={recoverRow}
              />
            ))}
          </ul>
        ) : (
          <StateBox title={t("ui.list.tab_empty")} body={t("ui.list.tab_empty_body")} />
        )}
        <div className="lst">
          <MoreMetrics
            kpis={figures}
            first={[[t("dashboard.metrics.avg_churn"), `${figures.churn}%`]]}
            open={memory.more}
            onToggle={(open) => (memory.more = open)}
          />
        </div>
      </div>
    </>
  );
}
