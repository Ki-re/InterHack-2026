import { useRef, useState, type RefObject } from "react";

import { useToast } from "@/components/shell/Toast";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { useTranslation } from "@/contexts/LanguageContext";
import { useWorkspace } from "@/workspace/WorkspaceContext";

import { Recorder, useRecorder } from "./Recorder";

const MAX_QUESTION_LENGTH = 500;

type ComposerProps = {
  prefix: "d" | "a";
  clinicName: string;
  active: boolean;
  inputRef: RefObject<HTMLInputElement | null>;
  onSubmit: (question: string) => void;
  onVoiceQuestion: () => void;
};

/** Assistant question form with 500-character limit, sample voice recorder, and disclaimer (D474, D480-483). */
export function Composer({
  prefix,
  clinicName,
  active,
  inputRef,
  onSubmit,
  onVoiceQuestion,
}: ComposerProps) {
  const { t } = useTranslation();
  const { mode } = useWorkspace();
  const toast = useToast();
  const [value, setValue] = useState("");
  const micRef = useRef<HTMLButtonElement>(null);

  const recorder = useRecorder({
    kind: "question",
    active,
    onFinishTranscribe: onVoiceQuestion,
    onFocusInput: () => inputRef.current?.focus({ preventScroll: true }),
    onRestoreTrigger: () => micRef.current?.focus({ preventScroll: true }),
  });

  function startRecording() {
    if (mode !== "demo") {
      toast(t("demo.stt_disabled"));
      return;
    }
    recorder.start();
  }

  return (
    <div className="cmp">
      {recorder.phase !== "idle" ? (
        <div className="ask">
          <Recorder
            kind="question"
            phase={recorder.phase}
            stopRef={recorder.stopRef}
            sendRef={recorder.sendRef}
            statusRef={recorder.statusRef}
            onStop={recorder.stop}
            onTogglePlay={recorder.togglePlay}
            onCancel={recorder.cancel}
            onSend={recorder.send}
          />
        </div>
      ) : (
        <form
          className="ask"
          data-f="ask"
          onSubmit={(event) => {
            event.preventDefault();
            const trimmed = value.trim().slice(0, MAX_QUESTION_LENGTH);
            if (!trimmed) {
              inputRef.current?.focus();
              return;
            }
            onSubmit(trimmed);
            setValue("");
            inputRef.current?.focus({ preventScroll: true });
          }}
        >
          <Button
            ref={micRef}
            type="button"
            variant="secondary"
            size="icon"
            id={`${prefix}mic`}
            aria-label={t("ui.voice.record_question")}
            onClick={startRecording}
          >
            <Icon name="mic" />
          </Button>
          <input
            ref={inputRef}
            className="fld"
            id={`${prefix}in`}
            maxLength={MAX_QUESTION_LENGTH}
            aria-label={`${t("ui.ask.input_label")} ${clinicName}`}
            placeholder={t("ui.ask.placeholder")}
            autoComplete="off"
            value={value}
            onChange={(event) => setValue(event.target.value)}
          />
          <Button type="submit">{t("ai.send")}</Button>
        </form>
      )}
      <p className="note">{t("ai.demo_response.disclaimer")}</p>
    </div>
  );
}
