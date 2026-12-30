import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { Button } from "@/components/ui/button";
import { useTranslation } from "@/contexts/LanguageContext";
import type { Alert } from "@/domain/types";
import { endEntrance } from "@/lib/navigate";
import { useWorkspace } from "@/workspace/WorkspaceContext";

export type Filter = { q: string; type: "all" | Alert["type"]["kind"] };

export const NO_FILTER: Filter = { q: "", type: "all" };

/** How many filters narrow the list. The delegate is not one. */
export const filterCount = ({ q, type }: Filter) => Number(type !== "all") + Number(q.trim() !== "");

const DEMO_TYPES = ["total", "product", "segment"] as const;
const REAL_TYPES = ["total", "product", "segment", "combined"] as const;

type FiltersProps = { filter: Filter; onChange: (filter: Filter) => void };

/** `#flt` and its popover (D567). Both sit in `.dh`, which the popover is placed against. */
export function Filters({ filter, onChange }: FiltersProps) {
  const { t } = useTranslation();
  const { mode, org, delegateId, chooseDelegate, newDelegate } = useWorkspace();
  const types = mode === "real" ? REAL_TYPES : DEMO_TYPES;
  const [open, setOpen] = useState(false);
  const pointerOnToggle = useRef(false);
  const count = filterCount(filter);

  useEffect(() => {
    if (!open) return;
    document.getElementById("q")!.focus();
    // `click`, not `mousedown`: a press on `#flt` would close it and the click open it again
    function outside(event: MouseEvent) {
      if (!(event.target as Element).closest("#pop, #flt")) setOpen(false);
    }
    function focusLeave(event: FocusEvent) {
      if (pointerOnToggle.current) return;
      const target = event.target as Element | null;
      if (!target?.closest("#pop")) setOpen(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault(); // or Chromium also empties the search box
      setOpen(false);
      document.getElementById("flt")?.focus();
    }
    document.addEventListener("click", outside);
    document.addEventListener("focusin", focusLeave);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("click", outside);
      document.removeEventListener("focusin", focusLeave);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  return (
    <>
      <Button
        type="button"
        variant="secondary"
        id="flt"
        aria-expanded={open}
        aria-controls="pop"
        onMouseDown={() => {
          pointerOnToggle.current = true;
        }}
        onMouseLeave={() => {
          pointerOnToggle.current = false;
        }}
        onClick={() => {
          pointerOnToggle.current = false;
          setOpen(!open);
        }}
      >
        {count ? `${t("ui.list.filters")} (${count})` : t("ui.list.filters")}
      </Button>
      <div className={open ? "pop open" : "pop"} id="pop" tabIndex={-1}>
        <label>
          {t("ui.list.client")}
          <input
            className="fld"
            type="search"
            id="q"
            placeholder="Demo 007"
            value={filter.q}
            onChange={(event) => onChange({ ...filter, q: event.target.value })}
          />
        </label>
        <label>
          {t("dashboard.table.cols.churn_type")}
          <select
            className="fld"
            id="type"
            value={filter.type}
            onChange={(event) => onChange({ ...filter, type: event.target.value as Filter["type"] })}
          >
            <option value="all">{t("ui.list.all")}</option>
            {types.map((type) => (
              <option key={type} value={type}>
                {type === "combined" ? t("ui.real.combined") : t(`churn_type.${type}`)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("dashboard.delegate_label")}
          <select
            className="fld"
            id="del"
            value={delegateId}
            onChange={(event) => {
              endEntrance();
              const select = event.target;
              flushSync(() => chooseDelegate(select.value));
              if (select.isConnected) select.focus();
              else document.getElementById("main")?.focus({ preventScroll: true });
            }}
          >
            {[...org.delegates, ...(newDelegate ? [newDelegate] : [])].map((delegate) => (
              <option key={delegate.id} value={delegate.id}>
                {delegate.name}
              </option>
            ))}
          </select>
        </label>
      </div>
    </>
  );
}
