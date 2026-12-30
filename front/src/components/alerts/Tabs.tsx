import type { KeyboardEvent } from "react";

import { useTranslation } from "@/contexts/LanguageContext";
import type { Alert } from "@/domain/types";

export const TABS = ["now", "rest", "attended", "dismissed"] as const;
export type TabId = (typeof TABS)[number];

export function inTab({ status, priority }: Alert, tab: TabId) {
  if (tab === "now") return status === "pending" && priority === "high";
  if (tab === "rest") return status === "pending" && priority !== "high";
  return status === tab;
}

type TabsProps = { tab: TabId; alerts: Alert[]; onSelect: (tab: TabId) => void };

/** The counts ignore the filters. Arrows, Home and End select and take the focus along. */
export function Tabs({ tab, alerts, onSelect }: TabsProps) {
  const { t } = useTranslation();

  function onKeyDown(event: KeyboardEvent) {
    const at = TABS.indexOf(tab);
    const to = { ArrowLeft: at + TABS.length - 1, ArrowRight: at + 1, Home: 0, End: TABS.length - 1 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    const next = TABS[to % TABS.length];
    onSelect(next);
    document.getElementById(`t-${next}`)?.focus({ preventScroll: true });
  }

  const label = (id: TabId) => {
    if (id === "now") return t("ui.list.tab_now");
    if (id !== "rest") return t(`dashboard.metrics.${id}`);
    return (
      <>
        {t("ui.list.tab_rest")}
        <span className="s-l">{` ${t("ui.list.tab_rest_suffix")}`}</span>
      </>
    );
  };

  return (
    <div className="tabs" role="tablist" aria-label={t("ui.list.tabs_label")} onKeyDown={onKeyDown}>
      {TABS.map((id) => (
        <button
          key={id}
          type="button"
          role="tab"
          id={`t-${id}`}
          aria-selected={id === tab}
          tabIndex={id === tab ? 0 : -1}
          aria-controls="tb"
          onClick={() => onSelect(id)}
        >
          {label(id)}
          <span className="sr">{" "}</span>
          <span className="n">{alerts.filter((a) => inTab(a, id)).length}</span>
        </button>
      ))}
    </div>
  );
}
