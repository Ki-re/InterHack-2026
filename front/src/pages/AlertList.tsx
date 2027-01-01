// The delegate's list (D562-575): whom to call first. It is unmounted while another screen is open,
// so what it has to remember lives with the shell (`ListMemory`).
import { useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useOutletContext } from "react-router-dom";

import { AlertItem } from "@/components/alerts/AlertItem";
import { filterCount, Filters, NO_FILTER, type Filter } from "@/components/alerts/Filters";
import { ListSkeleton } from "@/components/alerts/ListSkeleton";
import { MoreMetrics } from "@/components/alerts/MoreMetrics";
import { inTab, Tabs, type TabId } from "@/components/alerts/Tabs";
import { StateBox } from "@/components/shell/StateBox";
import { useToast } from "@/components/shell/Toast";
import { Button } from "@/components/ui/button";
import { useTranslation } from "@/contexts/LanguageContext";
import { formatDay } from "@/domain/dates";
import { isLate } from "@/domain/sentences";
import type { Alert } from "@/domain/types";
import { endEntrance, entrance } from "@/lib/navigate";
import { useWorkspace } from "@/workspace/WorkspaceContext";

export type ListMemory = {
  tab: TabId;
  more: boolean;
  filter: Filter;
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
  const { t, language } = useTranslation();
  const {
    alerts,
    today,
    referenceDate,
    state,
    retry,
    recover,
    kpis,
    org,
    delegateId,
    chooseDelegate,
    newDelegate,
  } = useWorkspace();
  const toast = useToast();
  const memory = useOutletContext<ListMemory>();
  const [tab, setTab] = useState(memory.tab);
  const [cur, setCur] = useState(memory.cur);
  const [filter, setFilter] = useState(memory.filter);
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

  const inThisTab = alerts.filter((a) => inTab(a, tab)).sort(byTab(tab));
  const query = filter.q.trim();
  const rows = inThisTab.filter(
    (a) => (filter.type === "all" || a.type.kind === filter.type) && a.clinicName.toLowerCase().includes(query.toLowerCase()),
  );
  const filtered = filterCount(filter) > 0;
  const figures = kpis(alerts);
  const total = inThisTab.length; // the title ignores the filters (7.2)
  const count = total === 1 ? "one" : "other";
  const loading = state === "loading";
  const errored = state === "error";
  // "Delegat nou, sense cartera" in the demo, or an API delegate with no alerts
  const empty = state === "ready" && (delegateId === newDelegate?.id || alerts.length === 0);
  const bad = loading || errored || empty;
  const otherDelegate = org.delegates.find((d) => d.id !== delegateId);
  const seeOtherButton = otherDelegate && (
    <Button type="button" variant="secondary" onClick={() => seeDelegate(otherDelegate.id)}>
      {`${t("ui.list.see")} ${otherDelegate.name}`}
    </Button>
  );

  function narrow(next: Filter) {
    endEntrance();
    memory.filter = next;
    setFilter(next);
  }

  function clearFilters() {
    narrow(NO_FILTER);
    document.getElementById("flt")!.focus();
  }

  // The click also closes the popover; the button goes away, so the focus goes to the screen.
  function seeDelegate(id: string) {
    endEntrance();
    chooseDelegate(id);
    document.getElementById("main")!.focus({ preventScroll: true });
  }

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
    document.getElementById("main")?.focus({ preventScroll: true });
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
            {loading ? (
              t("ui.list.loading")
            ) : bad ? (
              t("dashboard.table.title")
            ) : total ? (
              <>
                <span id="hn">{total}</span>
                {` ${t(`ui.list.${tab}_${count}`)}`}
              </>
            ) : (
              t(`ui.list.${tab}_zero`)
            )}
          </h1>
          {!bad && (
            <>
              <p className="ord" id="ord">
                {t(`ui.list.${ORDER[tab]}`)}
              </p>
              {referenceDate && (
                <p className="note" id="ref">
                  {t("ui.real.reference", {
                    date: formatDay(referenceDate, 0, language, {
                      day: "numeric",
                      month: "long",
                      year: "numeric",
                    }),
                  })}
                </p>
              )}
            </>
          )}
        </div>
        {!loading && !errored && <Filters filter={filter} onChange={narrow} />}
      </div>
      {bad ? <div /> : <Tabs tab={tab} alerts={alerts} onSelect={select} />}
      <div
        className="scr"
        id="tb"
        role={bad ? undefined : "tabpanel"}
        aria-labelledby={bad ? undefined : `t-${tab}`}
        ref={scr}
      >
        {loading ? (
          <ListSkeleton />
        ) : errored ? (
          <StateBox
            title={t("ui.list.error")}
            body={`${t("ui.state.check_connection")} ${t("ui.list.error_safe")}`}
            onRetry={retry}
          >
            {seeOtherButton}
          </StateBox>
        ) : empty ? (
          <StateBox title={t("ui.list.empty_title")} body={t("ui.list.empty_body")}>
            {seeOtherButton}
          </StateBox>
        ) : (
          <>
            {rows.length ? (
              <ul>
                {rows.map((alert, index) => (
                  <AlertItem
                    key={alert.id}
                    alert={alert}
                    today={today}
                    index={index}
                    first={tab === "now" && !filtered && index === 0 && isLate(alert)}
                    current={alert.id === cur}
                    onOpen={open}
                    onRecover={recoverRow}
                  />
                ))}
              </ul>
            ) : filtered ? (
              <StateBox
                title={query ? t("ui.list.nomatch_query", { query }) : t("ui.list.nomatch")}
                body={t("ui.list.nomatch_body")}
              >
                <Button type="button" variant="secondary" onClick={clearFilters}>
                  {t("ui.list.clear")}
                </Button>
              </StateBox>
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
          </>
        )}
      </div>
    </>
  );
}
