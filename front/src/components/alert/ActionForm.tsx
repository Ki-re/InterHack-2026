import { useRef } from "react";

import { Recorder, useRecorder } from "@/components/assistant/Recorder";
import { useToast } from "@/components/shell/Toast";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Segmented, type SegmentedOption } from "@/components/ui/segmented";
import { useTranslation } from "@/contexts/LanguageContext";
import { TRANSCRIPT } from "@/demo/assistant";
import type { HandlingChannel, InteractionResult } from "@/types/alerts";
import { useWorkspace, type ActionInput } from "@/workspace/WorkspaceContext";

const CHANNELS: readonly { id: HandlingChannel; key: string }[] = [
  { id: "phone", key: "form.handling.phone" },
  { id: "visit", key: "changelog.visit" },
  { id: "email", key: "changelog.email" },
  { id: "other", key: "form.handling.other" },
];

const OK_QUESTION: Record<HandlingChannel, "answered" | "visit_ok" | "email_response" | null> = {
  phone: "answered",
  visit: "visit_ok",
  email: "email_response",
  other: null,
};

const RESULTS: readonly InteractionResult[] = ["positive", "neutral", "negative"];

export function createActionDraft(): ActionInput {
  return { channel: "phone", contacted: true, result: "positive", keepOpen: false, note: "" };
}

type ActionFormProps = {
  draft: ActionInput;
  transcribed: boolean;
  active: boolean;
  onChange: (next: ActionInput) => void;
  onTranscribed: (note: string) => void;
  onSave: () => void;
  onOpenDismiss: () => void;
};

/** Record a commercial follow-up inside the detail drawer (D484-D489). */
export function ActionForm({
  draft,
  transcribed,
  active,
  onChange,
  onTranscribed,
  onSave,
  onOpenDismiss,
}: ActionFormProps) {
  const { t } = useTranslation();
  const { mode } = useWorkspace();
  const toast = useToast();
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const okKey = OK_QUESTION[draft.channel];
  const reached = !okKey || draft.contacted;

  const recorder = useRecorder({
    kind: "note",
    active,
    onFinishTranscribe: () => {
      const sample = t(TRANSCRIPT.key);
      const next = draft.note ? `${draft.note} ${sample}` : sample;
      onTranscribed(next);
    },
    onFocusInput: () => noteRef.current?.focus({ preventScroll: true }),
  });

  function startNoteRecording() {
    if (mode !== "demo") {
      toast(t("demo.stt_disabled"));
      return;
    }
    recorder.start();
  }

  const channelOptions: SegmentedOption<HandlingChannel>[] = CHANNELS.map(({ id, key }) => [id, t(key)]);
  const okOptions: SegmentedOption<"yes" | "no">[] = okKey
    ? [
        ["yes", t(`form.${okKey}.yes`)],
        ["no", t(`form.${okKey}.no`)],
      ]
    : [];
  const resultOptions: SegmentedOption<InteractionResult>[] = RESULTS.map((k) => [k, t(`form.results.${k}`)]);
  const keepOptions: SegmentedOption<"no" | "yes">[] = [
    ["no", t("form.keep_open.close")],
    ["yes", t("form.keep_open.keep")],
  ];

  return (
    <form
      className="form"
      data-f="save"
      onSubmit={(event) => {
        event.preventDefault();
        onSave();
      }}
    >
      <fieldset>
        <legend>{t("form.handled_label")}</legend>
        <Segmented
          className="channel"
          name="ch"
          label={t("form.handled_label")}
          options={channelOptions}
          value={draft.channel}
          onChange={(channel) => onChange({ ...draft, channel, contacted: true })}
        />
      </fieldset>

      {okKey && (
        <fieldset>
          <legend>{t(`form.${okKey}.label`)}</legend>
          <Segmented
            name="ok"
            label={t(`form.${okKey}.label`)}
            options={okOptions}
            value={draft.contacted ? "yes" : "no"}
            onChange={(answer) => onChange({ ...draft, contacted: answer === "yes" })}
          />
        </fieldset>
      )}

      {reached && (
        <>
          <fieldset>
            <legend>{t("form.result_label")}</legend>
            <Segmented
              name="res"
              label={t("form.result_label")}
              options={resultOptions}
              value={draft.result}
              onChange={(result) => onChange({ ...draft, result })}
            />
          </fieldset>

          <div>
            <div className="nt">
              <label className="l" htmlFor="note">
                {t("form.reminder_label")}
              </label>
              {recorder.phase === "idle" && (
                <Button type="button" variant="ghost" data-rec="note" onClick={startNoteRecording}>
                  <Icon name="mic" />
                  {t("audio.record_note")}
                </Button>
              )}
            </div>
            {recorder.phase !== "idle" ? (
              <Recorder
                kind="note"
                phase={recorder.phase}
                stopRef={recorder.stopRef}
                sendRef={recorder.sendRef}
                statusRef={recorder.statusRef}
                onStop={recorder.stop}
                onTogglePlay={recorder.togglePlay}
                onCancel={recorder.cancel}
                onSend={recorder.send}
              />
            ) : (
              <>
                <textarea
                  ref={noteRef}
                  id="note"
                  placeholder={t("ui.action.note_placeholder")}
                  aria-describedby={transcribed ? "trn" : undefined}
                  value={draft.note}
                  onChange={(event) => onChange({ ...draft, note: event.target.value })}
                />
                {transcribed && (
                  <p className="note" id="trn" style={{ marginTop: 6 }}>
                    {t("ui.action.sample_transcript")}
                  </p>
                )}
              </>
            )}
          </div>
        </>
      )}

      <fieldset>
        <legend>{t("form.keep_open.label")}</legend>
        <Segmented
          name="keep"
          label={t("form.keep_open.label")}
          options={keepOptions}
          value={draft.keepOpen ? "yes" : "no"}
          onChange={(keep) => onChange({ ...draft, keepOpen: keep === "yes" })}
        />
      </fieldset>

      <div className="acts">
        <Button type="submit">{t("form.submit")}</Button>
        <Button type="button" variant="secondary" id="disopen" onClick={onOpenDismiss}>
          {t("ui.action.dismiss")}
        </Button>
      </div>
    </form>
  );
}
