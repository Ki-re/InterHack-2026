import { Fragment, useLayoutEffect, useRef } from "react";

import { useTranslation } from "@/contexts/LanguageContext";
import { QUESTIONS, demoAnswer } from "@/demo/assistant";
import { formatDay } from "@/domain/dates";
import { text, type Speaker } from "@/domain/sentences";
import type { Alert, Sentence } from "@/domain/types";
import { cn } from "@/lib/utils";
import { FIRST_CHAT, useWorkspace, type Question } from "@/workspace/WorkspaceContext";

import { Composer } from "./Composer";
import { Player } from "./Player";
import { useRecorder } from "./Recorder";
import { Suggestions } from "./Suggestions";

function churnTypeText(type: Alert["type"], t: (key: string) => string): string {
  if (type.kind === "combined") return t("ui.real.combined");
  const base = t(`churn_type.${type.kind}`);
  return type.label ? `${base} ${type.label}` : base;
}

function answerParagraphs(
  alert: Alert,
  question: Question,
  mode: "demo" | "real",
  speaker: Speaker,
): string[] {
  if (mode === "demo") {
    return demoAnswer(alert, question, speaker).map((group) =>
      group.map((sentence) => text(sentence, speaker)).join(" "),
    );
  }
  const { t, today, language } = speaker;
  const low = (key: string) => t(key).toLowerCase();
  const questionText = typeof question === "number" ? t(QUESTIONS[question].key) : question;
  const paragraphs: Sentence[][] = [
    [{ key: "ai.demo_response.intro", params: { question: questionText, client: alert.clinicName } }],
    [
      {
        key: "ai.demo_response.signal",
        params: {
          risk: low(`risk.${alert.priority}`),
          churn: alert.churn,
          propensity: alert.propensity,
          value: low(`customer_value.${alert.value}`),
          churnType: churnTypeText(alert.type, t).toLowerCase(),
        },
      },
    ],
  ];
  if (alert.explanation) {
    paragraphs.push([{ key: "ai.demo_response.reason", params: { explanation: alert.explanation } }]);
  }
  paragraphs.push([
    alert.expected !== null
      ? {
          key: "ai.demo_response.next_purchase",
          params: { date: formatDay(today, alert.expected, language) },
        }
      : { key: "ai.demo_response.action" },
  ]);
  return paragraphs.map((group) => group.map((sentence) => text(sentence, speaker)).join(" "));
}

type ChatProps = {
  alert: Alert;
  prefix: "d" | "a";
  active?: boolean;
};

/** Sample assistant conversation: messages, suggestions, player and composer (D470-D477). */
export function Chat({ alert, prefix, active = true }: ChatProps) {
  const { t, language } = useTranslation();
  const { mode, today, chats, ask } = useWorkspace();
  const speaker: Speaker = { t, today, language };
  const chatRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const micRef = useRef<HTMLButtonElement>(null);
  const prevCount = useRef<number | null>(null);
  const prevAlert = useRef(alert.id);

  const thread = chats[alert.id] ?? FIRST_CHAT;
  const justAsked =
    prevAlert.current === alert.id && prevCount.current !== null && thread.length > prevCount.current;

  useLayoutEffect(() => {
    if (chatRef.current && justAsked) {
      chatRef.current.scrollTop = chatRef.current.scrollHeight;
    }
    prevCount.current = thread.length;
    prevAlert.current = alert.id;
  }, [alert.id, thread.length, justAsked]);

  const remaining = QUESTIONS.map((q, index) => ({ index, label: t(q.key) })).filter(
    ({ index }) => !thread.includes(index),
  );

  function submitQuestion(question: Question) {
    ask(alert.id, question);
  }

  const recorder = useRecorder({
    kind: "question",
    active,
    onFinishTranscribe: () => submitQuestion(1),
    onFocusInput: () => inputRef.current?.focus({ preventScroll: true }),
    onRestoreTrigger: () => micRef.current?.focus({ preventScroll: true }),
  });

  return (
    <>
      <div ref={chatRef} className="chat" aria-live="polite">
        {thread.map((item, idx) => {
          const isLast = idx === thread.length - 1;
          const isNew = justAsked && isLast;
          const questionText = typeof item === "number" ? t(QUESTIONS[item].key) : item;
          const paragraphs = answerParagraphs(alert, item, mode, speaker);

          return (
            <Fragment key={`${alert.id}-${idx}`}>
              <div className={cn("msg u", isNew && "new")}>{questionText}</div>
              <div className={cn("msg", isNew && "new")}>
                <div className="who">
                  {t("ai.mock_ai")}
                  {isLast && (
                    <Player
                      id={`${prefix}play`}
                      labelKey="ui.voice.listen_answer"
                      resetKey={`${alert.id}-${thread.length}-${active}`}
                    />
                  )}
                </div>
                {paragraphs.map((paragraph, pIdx) => (
                  <p key={pIdx}>{paragraph}</p>
                ))}
              </div>
            </Fragment>
          );
        })}
        {recorder.phase === "idle" && (
          <Suggestions
            items={remaining}
            onPick={(index) => {
              submitQuestion(index);
              inputRef.current?.focus({ preventScroll: true });
            }}
          />
        )}
      </div>
      <Composer
        prefix={prefix}
        clinicName={alert.clinicName}
        inputRef={inputRef}
        micRef={micRef}
        recorder={recorder}
        onSubmit={submitQuestion}
      />
    </>
  );
}
