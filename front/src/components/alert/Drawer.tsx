import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useLocation } from "react-router-dom";

import { useToast } from "@/components/shell/Toast";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { useTranslation } from "@/contexts/LanguageContext";
import { endEntrance, useGo } from "@/lib/navigate";
import { WorkspaceContext, type ActionInput } from "@/workspace/WorkspaceContext";

import { ActionForm, createActionDraft } from "./ActionForm";

export type DrawerPane = "act" | "data";

type DrawerTarget = {
  alertId: string;
  pane: DrawerPane;
};

type DraftState = {
  alertId: string;
  input: ActionInput;
  stale?: boolean;
};

type DrawerContextValue = {
  open: boolean;
  target: DrawerTarget | null;
  draft: DraftState | null;
  setDraft: (alertId: string, input: ActionInput) => void;
  markDraftSaved: (alertId: string, input: ActionInput) => void;
  openPane: (alertId: string, pane: DrawerPane, opener?: HTMLElement | null) => void;
  close: (options?: { returnFocus?: boolean }) => void;
  openerRef: { current: HTMLElement | null };
  restoreFocusRef: { current: boolean };
};

const DrawerContext = createContext<DrawerContextValue | null>(null);

export function useDrawer() {
  const ctx = useContext(DrawerContext);
  if (!ctx) throw new Error("useDrawer must be used inside DrawerProvider");
  return ctx;
}

function alertIdFromPath(pathname: string): string | null {
  const match = pathname.match(/^\/dashboard\/alerts\/([^/]+)$/);
  return match ? decodeURIComponent(match[1]) : null;
}

/** Holds which alert and pane the shell drawer displays, plus the unsaved note per alert. */
export function DrawerProvider({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState<DrawerTarget | null>(null);
  const [draft, setDraftState] = useState<DraftState | null>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const restoreFocusRef = useRef(false);

  const openPane = useCallback(
    (alertId: string, pane: DrawerPane, opener?: HTMLElement | null) => {
      openerRef.current = opener ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
      restoreFocusRef.current = false;
      setDraftState((current) =>
        current && current.alertId === alertId && !current.stale ? current : { alertId, input: createActionDraft() },
      );
      setTarget({ alertId, pane });
      setOpen(true);
    },
    [],
  );

  const close = useCallback((options?: { returnFocus?: boolean }) => {
    restoreFocusRef.current = options?.returnFocus ?? true;
    setOpen(false);
  }, []);

  const setDraft = useCallback((alertId: string, input: ActionInput) => {
    setDraftState({ alertId, input });
  }, []);

  const markDraftSaved = useCallback((alertId: string, input: ActionInput) => {
    setDraftState({ alertId, input, stale: true });
  }, []);

  // Close without focus return when navigating away, and drop any draft from a different alert.
  useLayoutEffect(() => {
    const routeAlertId = alertIdFromPath(pathname);
    if (routeAlertId && draft && draft.alertId !== routeAlertId) {
      setDraftState(null);
    }
    if (open && (!routeAlertId || target?.alertId !== routeAlertId)) {
      restoreFocusRef.current = false;
      setOpen(false);
    }
  }, [pathname, open, target, draft]);

  // Esc closes the drawer and returns focus to its opener.
  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      close();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, close]);

  return (
    <DrawerContext.Provider
      value={{
        open,
        target,
        draft,
        setDraft,
        markDraftSaved,
        openPane,
        close,
        openerRef,
        restoreFocusRef,
      }}
    >
      {children}
    </DrawerContext.Provider>
  );
}

/** One slide-over drawer mounted in AppShell; only `.open` changes so open/close transitions play. */
export function Drawer() {
  const { t } = useTranslation();
  const toast = useToast();
  const go = useGo();
  const workspace = useContext(WorkspaceContext);
  const { open, target, draft, setDraft, markDraftSaved, close, openerRef, restoreFocusRef } = useDrawer();
  const drawerRef = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(false);

  const alert = target && workspace ? workspace.alerts.find((a) => a.id === target.alertId) : undefined;
  const activeDraft =
    target && draft && draft.alertId === target.alertId ? draft.input : createActionDraft();

  // Focus the right control on open (D588), and restore focus to the opener on close after `inert` clears.
  useLayoutEffect(() => {
    if (open && !wasOpen.current) {
      const root = drawerRef.current;
      const selector = target?.pane === "act" ? `#ch-${activeDraft.channel}` : "#px";
      const first = (root?.querySelector<HTMLElement>(selector) ?? root?.querySelector<HTMLElement>("#px")) || null;
      first?.focus({ preventScroll: true });
    } else if (!open && wasOpen.current && restoreFocusRef.current) {
      restoreFocusRef.current = false;
      if (openerRef.current?.isConnected) {
        openerRef.current.focus({ preventScroll: true });
      }
    }
    wasOpen.current = open;
  }, [open, target, activeDraft.channel, openerRef, restoreFocusRef]);

  function handleSave() {
    if (!workspace || !alert) return;
    if (document.activeElement instanceof HTMLElement && drawerRef.current?.contains(document.activeElement)) {
      document.activeElement.blur();
    }
    const input = activeDraft;
    const undo = workspace.record(alert.id, input);
    const statusKey = input.keepOpen ? "kept_open" : "closed";
    const message = `${t("ui.action.saved")}. ${alert.clinicName}: ${t(`changelog.${statusKey}`).toLowerCase()}.`;
    markDraftSaved(alert.id, input);
    close({ returnFocus: false });
    go("/dashboard");
    toast(message, () => {
      endEntrance();
      undo();
    });
  }

  const title = target?.pane === "data" ? t("ui.alert.data") : t("form.title");

  return (
    <>
      <div className={open ? "scrim open" : "scrim"} id="scrim" onClick={() => close()} />
      <div
        ref={drawerRef}
        className={open ? "dr open" : "dr"}
        id="dr"
        role="dialog"
        aria-modal="true"
        aria-labelledby="dt"
      >
        <header>
          <h2 id="dt">{title}</h2>
          <div style={{ display: "flex" }}>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              id="px"
              aria-label={t("modal.close")}
              onClick={() => close()}
            >
              <Icon name="x" />
            </Button>
          </div>
        </header>
        <div className="bd">
          {target?.pane === "act" && alert && (
            <ActionForm
              draft={activeDraft}
              onChange={(next) => setDraft(alert.id, next)}
              onSave={handleSave}
            />
          )}
        </div>
      </div>
    </>
  );
}
