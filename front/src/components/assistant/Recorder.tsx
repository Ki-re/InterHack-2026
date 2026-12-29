import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { useTranslation } from "@/contexts/LanguageContext";

import { Wave } from "./Wave";

export type RecorderKind = "note" | "question";
export type RecorderPhase = "idle" | "rec" | "pre" | "pp" | "tr";

type UseRecorderOptions = {
  kind: RecorderKind;
  active: boolean;
  onFinishTranscribe: () => void;
  onFocusInput?: () => void;
  onRestoreTrigger?: () => void;
};

/** State, timers (4 s playback, 900 ms transcription) and focus transitions for both voice flows. */
export function useRecorder({
  kind,
  active,
  onFinishTranscribe,
  onFocusInput,
  onRestoreTrigger,
}: UseRecorderOptions) {
  const [phase, setPhase] = useState<RecorderPhase>("idle");
  const prevPhase = useRef<RecorderPhase>("idle");
  const transitionKind = useRef<"cancel" | "finish" | null>(null);
  const activeRef = useRef(active);
  activeRef.current = active;
  const stopRef = useRef<HTMLButtonElement>(null);
  const sendRef = useRef<HTMLButtonElement>(null);
  const statusRef = useRef<HTMLDivElement>(null);

  const finishRef = useRef(onFinishTranscribe);
  finishRef.current = onFinishTranscribe;
  const focusInputRef = useRef(onFocusInput);
  focusInputRef.current = onFocusInput;
  const restoreRef = useRef(onRestoreTrigger);
  restoreRef.current = onRestoreTrigger;

  useEffect(() => {
    if (!active && phase !== "idle") {
      transitionKind.current = null;
      setPhase("idle");
    }
  }, [active, phase]);

  // 4 s sample playback inside question preview, and 900 ms sample transcription; cleared on leave/unmount.
  // Keeping language out of dependencies prevents a language switch from resetting or stranding `"tr"`.
  useEffect(() => {
    if (phase === "pp") {
      const id = window.setTimeout(() => setPhase((p) => (p === "pp" ? "pre" : p)), 4000);
      return () => window.clearTimeout(id);
    }
    if (phase === "tr") {
      const id = window.setTimeout(() => {
        if (!activeRef.current) return;
        transitionKind.current = "finish";
        finishRef.current();
        setPhase("idle");
      }, 900);
      return () => window.clearTimeout(id);
    }
  }, [phase]);

  useLayoutEffect(() => {
    const prev = prevPhase.current;
    prevPhase.current = phase;
    if (prev === phase) return;

    if (phase === "rec") {
      stopRef.current?.focus({ preventScroll: true });
    } else if (phase === "pre" && prev === "rec") {
      sendRef.current?.focus({ preventScroll: true });
    } else if (phase === "tr") {
      statusRef.current?.focus({ preventScroll: true });
    } else if (phase === "idle" && transitionKind.current === "cancel") {
      restoreRef.current?.();
    } else if (phase === "idle" && transitionKind.current === "finish") {
      focusInputRef.current?.();
    }
    if (phase === "idle") transitionKind.current = null;
  }, [phase]);

  const start = useCallback(() => {
    transitionKind.current = null;
    setPhase("rec");
  }, []);

  const stop = useCallback(() => {
    setPhase(kind === "note" ? "tr" : "pre");
  }, [kind]);

  const togglePlay = useCallback(() => {
    setPhase((p) => (p === "pp" ? "pre" : "pp"));
  }, []);

  const cancel = useCallback(() => {
    transitionKind.current = "cancel";
    setPhase("idle");
  }, []);

  const send = useCallback(() => {
    setPhase("tr");
  }, []);

  return { phase, start, stop, togglePlay, cancel, send, stopRef, sendRef, statusRef };
}

type RecorderProps = {
  kind: RecorderKind;
  phase: Exclude<RecorderPhase, "idle">;
  stopRef: { current: HTMLButtonElement | null };
  sendRef: { current: HTMLButtonElement | null };
  statusRef: { current: HTMLDivElement | null };
  onStop: () => void;
  onTogglePlay: () => void;
  onCancel: () => void;
  onSend: () => void;
};

/** Shared sample voice recorder bar for note and question flows (D480-D483). */
export function Recorder({
  kind,
  phase,
  stopRef,
  sendRef,
  statusRef,
  onStop,
  onTogglePlay,
  onCancel,
  onSend,
}: RecorderProps) {
  const { t } = useTranslation();

  if (phase === "tr") {
    return (
      <div ref={statusRef} className="rec pre" role="status" tabIndex={-1}>
        {t("audio.transcribing")}
      </div>
    );
  }

  const trash = (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-label={t("audio.cancel")}
      onClick={onCancel}
    >
      <Icon name="trash" />
    </Button>
  );

  if (phase === "rec") {
    return (
      <div className="rec" role="group" aria-label={t("audio.record")}>
        {kind === "question" && trash}
        <span className="t">0:04</span>
        <Wave mode="live" />
        <Button ref={stopRef} type="button" variant="destructive" id="recstop" onClick={onStop}>
          <Icon name="stop" />
          {t("ui.voice.stop")}
        </Button>
      </div>
    );
  }

  return (
    <div className="rec pre" role="group" aria-label={t("audio.record")}>
      {trash}
      <Button
        type="button"
        variant="secondary"
        size="icon"
        id="recplay"
        aria-label={t(phase === "pp" ? "audio.pause" : "audio.play")}
        onClick={onTogglePlay}
      >
        <Icon name={phase === "pp" ? "pause" : "play"} />
      </Button>
      <Wave mode={phase} />
      <span className="num">0:04</span>
      <Button ref={sendRef} type="button" id="recsend" onClick={onSend}>
        <Icon name="send" />
        {t("audio.send")}
      </Button>
    </div>
  );
}
