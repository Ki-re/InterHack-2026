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

import { Chat } from "@/components/assistant/Chat";
import { MuteButton } from "@/components/assistant/Player";
import { useToast } from "@/components/shell/Toast";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { useTranslation } from "@/contexts/LanguageContext";
import { endEntrance, useGo } from "@/lib/navigate";
import { WorkspaceContext, type ActionInput, type Undo } from "@/workspace/WorkspaceContext";

import { ActionForm, createActionDraft } from "./ActionForm";
import { DataPane } from "./DataPane";
import { DismissForm } from "./DismissForm";

export type DrawerPane = "act" | "data" | "ai";

type DrawerTarget = { alertId: string; pane: DrawerPane };
type DraftState = { alertId: string; input: ActionInput; reason: string; transcribed: boolean; stale?: boolean };

type DrawerContextValue = {
  open: boolean;
  target: DrawerTarget | null;
  draft: DraftState | null;
  dismissing: boolean;
  muted: boolean;
  toggleMute: () => void;
  setDraft: (alertId: string, input: ActionInput) => void;
  setTranscribedNote: (alertId: string, note: string) => void;
  setReason: (alertId: string, reason: string) => void;
  markDraftSaved: (alertId: string, input: ActionInput, reason: string) => void;
  setDismissing: (dismissing: boolean) => void;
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
  if (!match) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return null;
  }
}

/** Holds which alert and pane the shell drawer displays, plus the unsaved note per alert. */
export function DrawerProvider({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState<DrawerTarget | null>(null);
  const [draft, setDraftState] = useState<DraftState | null>(null);
  const [dismissing, setDismissing] = useState(false);
  const [muted, setMuted] = useState(false);
  const openerRef = useRef<HTMLElement | null>(null);
  const restoreFocusRef = useRef(false);

  const toggleMute = useCallback(() => setMuted((current) => !current), []);

  const openPane = useCallback((alertId: string, pane: DrawerPane, opener?: HTMLElement | null) => {
    openerRef.current = opener ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    restoreFocusRef.current = false;
    setDismissing(false);
    setDraftState((current) =>
      current && current.alertId === alertId && !current.stale
        ? current
        : { alertId, input: createActionDraft(), reason: "", transcribed: false },
    );
    setTarget({ alertId, pane });
    setOpen(true);
  }, []);

  const close = useCallback((options?: { returnFocus?: boolean }) => {
    restoreFocusRef.current = options?.returnFocus ?? true;
    setOpen(false);
  }, []);

  const setDraft = useCallback((alertId: string, input: ActionInput) => {
    setDraftState((current) => ({
      alertId,
      input,
      reason: current?.alertId === alertId ? current.reason : "",
      transcribed: current?.alertId === alertId ? current.transcribed : false,
    }));
  }, []);

  const setTranscribedNote = useCallback((alertId: string, note: string) => {
    setDraftState((current) => {
      const base = current?.alertId === alertId ? current.input : createActionDraft();
      return {
        alertId,
        input: { ...base, note },
        reason: current?.alertId === alertId ? current.reason : "",
        transcribed: true,
      };
    });
  }, []);

  const setReason = useCallback((alertId: string, reason: string) => {
    setDraftState((current) => ({
      alertId,
      input: current?.alertId === alertId ? current.input : createActionDraft(),
      reason,
      transcribed: current?.alertId === alertId ? current.transcribed : false,
    }));
  }, []);

  const markDraftSaved = useCallback((alertId: string, input: ActionInput, reason: string) => {
    setDraftState((current) => ({
      alertId,
      input,
      reason,
      transcribed: current?.alertId === alertId ? current.transcribed : false,
      stale: true,
    }));
  }, []);

  // Close without focus return when navigating away, and drop drafts/reasons from a different alert.
  useLayoutEffect(() => {
    const routeAlertId = alertIdFromPath(pathname);
    if (routeAlertId && draft && draft.alertId !== routeAlertId) {
      setDraftState(null);
      setDismissing(false);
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
        dismissing,
        muted,
        toggleMute,
        setDraft,
        setTranscribedNote,
        setReason,
        markDraftSaved,
        setDismissing,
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
  const {
    open,
    target,
    draft,
    dismissing,
    muted,
    setDraft,
    setTranscribedNote,
    setReason,
    markDraftSaved,
    setDismissing,
    close,
    openerRef,
    restoreFocusRef,
  } = useDrawer();
  const drawerRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(false);
  const wasDismissing = useRef(false);
  const submittedRef = useRef(false);

  const alert = target && workspace ? workspace.alerts.find((a) => a.id === target.alertId) : undefined;
  const activeDraft =
    target && draft && draft.alertId === target.alertId ? draft.input : createActionDraft();
  const activeReason = target && draft && draft.alertId === target.alertId ? draft.reason : "";
  const activeTranscribed = target && draft && draft.alertId === target.alertId ? draft.transcribed : false;

  useLayoutEffect(() => {
    const root = drawerRef.current;
    if (open && !wasOpen.current) {
      submittedRef.current = false;
      if (bodyRef.current) bodyRef.current.scrollTop = 0;
      const selector =
        target?.pane === "ai" ? "#din" : target?.pane === "act" ? `#ch-${activeDraft.channel}` : "#px";
      const first = (root?.querySelector<HTMLElement>(selector) ?? root?.querySelector<HTMLElement>("#px")) || null;
      first?.focus({ preventScroll: true });
    } else if (open && wasOpen.current && dismissing !== wasDismissing.current) {
      root?.querySelector<HTMLElement>(dismissing ? "#discancel" : "#disopen")?.focus({ preventScroll: true });
    } else if (!open && wasOpen.current && restoreFocusRef.current) {
      restoreFocusRef.current = false;
      if (openerRef.current?.isConnected) openerRef.current.focus({ preventScroll: true });
    }
    wasOpen.current = open;
    wasDismissing.current = dismissing;
  }, [open, dismissing, target, activeDraft.channel, openerRef, restoreFocusRef]);

  function finishToList(alertId: string, input: ActionInput, reason: string, message: string, undo: Undo) {
    if (document.activeElement instanceof HTMLElement && drawerRef.current?.contains(document.activeElement)) {
      document.activeElement.blur();
    }
    markDraftSaved(alertId, input, reason);
    close({ returnFocus: false });
    go("/dashboard");
    toast(message, () => {
      endEntrance();
      undo();
    });
  }

  function handleSave() {
    if (!workspace || !alert || !open || submittedRef.current) return;
    submittedRef.current = true;
    const statusKey = activeDraft.keepOpen ? "kept_open" : "closed";
    const message = `${t("ui.action.saved")}. ${alert.clinicName}: ${t(`changelog.${statusKey}`).toLowerCase()}.`;
    finishToList(alert.id, activeDraft, activeReason, message, workspace.record(alert.id, activeDraft));
  }

  function handleDismiss() {
    if (!workspace || !alert || !open || submittedRef.current) return;
    submittedRef.current = true;
    const undo = workspace.dismiss(alert.id, activeReason);
    finishToList(
      alert.id,
      activeDraft,
      activeReason,
      `${alert.clinicName}: ${t("changelog.event_dismissed").toLowerCase()}.`,
      undo,
    );
  }

  const isData = target?.pane === "data";
  const isAi = target?.pane === "ai";
  const title = isData
    ? t("ui.alert.data")
    : isAi
      ? t("ai.title")
      : dismissing
        ? t("dismiss.title")
        : t("form.title");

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
            {isAi && <MuteButton id="dmute" />}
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
        <div
          ref={bodyRef}
          className={isAi ? "bd ch" : "bd"}
          tabIndex={isData ? 0 : undefined}
          role={isData ? "region" : undefined}
          aria-labelledby={isData ? "dt" : undefined}
        >
          {target?.pane === "act" &&
            alert &&
            (dismissing ? (
              <DismissForm
                reason={activeReason}
                onReasonChange={(next) => setReason(alert.id, next)}
                onCancel={() => setDismissing(false)}
                onDismiss={handleDismiss}
              />
            ) : (
              <ActionForm
                draft={activeDraft}
                transcribed={activeTranscribed}
                active={open && !dismissing && target?.pane === "act"}
                onChange={(next) => setDraft(alert.id, next)}
                onTranscribed={(note) => setTranscribedNote(alert.id, note)}
                onSave={handleSave}
                onOpenDismiss={() => setDismissing(true)}
              />
            ))}
          {isData && alert && workspace && <DataPane alert={alert} today={workspace.today} />}
          {isAi && alert && <Chat key={alert.id} alert={alert} prefix="d" active={open} />}
        </div>
      </div>
    </>
  );
}
