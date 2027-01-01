// The demo's sample assistant (D464-471). No model is called: every answer is built from the alert.
import { formatDay } from "@/domain/dates";
import { isLate, why, type Speaker } from "@/domain/sentences";
import type { Alert, Sentence } from "@/domain/types";

/** The suggested questions; a chat stores the place of the one that was asked. */
export const QUESTIONS: readonly Sentence[] = [0, 1, 2].map((i) => ({ key: `ui.ask.q${i}` }));

/** What the sample recorder "hears" in a note (D725). */
export const TRANSCRIPT: Sentence = { key: "ui.demo.transcript" };

/**
 * The answer to a suggested question (its place in `QUESTIONS`) or to a typed one, as paragraphs
 * of sentences that are joined by a space. Some values are finished text (lower-case words, long
 * dates), so call again when the language changes. The typed question is inside the first
 * sentence: show the answer as plain text, not through `Rich`.
 */
export function demoAnswer(
  alert: Alert,
  question: number | string,
  { t, today, language }: Speaker,
): Sentence[][] {
  const low = (key: string) => t(key).toLowerCase();
  const long = (day: number) =>
    formatDay(today, day, language, { day: "numeric", month: "long" });
  const priority = low(`risk.${alert.priority}`);
  const value = low(`customer_value.${alert.value}`);
  const { churn, propensity } = alert;

  if (typeof question === "string") {
    const churnType = low(`churn_type.${alert.type.kind}`);
    const signal = { risk: priority, churn, propensity, value, churnType };
    return [
      [{ key: "ai.demo_response.intro", params: { question, client: alert.clinicName } }],
      [{ key: "ai.demo_response.signal", params: signal }],
      [{ key: "ai.demo_response.reason", params: { explanation: why(alert) } }],
    ];
  }

  // every demo alert has these
  const [expected, lastOrder] = [alert.expected!, alert.lastOrder!];
  const late = isLate(alert);
  if (question === 0) {
    const lateness: Sentence = late
      ? { key: "ui.answer.why_late", params: { late: -expected } }
      : { key: "ui.answer.why_not_late" };
    return [
      [why(alert), lateness],
      [{ key: "ui.answer.why_mix", params: { churn, value, priority } }],
    ];
  }
  if (question === 1) {
    const ofFamily = { key: `ui.family_of.${alert.family}` };
    const open = { ofFamily, lastDate: long(lastOrder) };
    return [
      [{ key: "ui.answer.call_open", params: open }],
      [{ key: late ? "ui.answer.call_late" : "ui.answer.call_due" }],
    ];
  }
  const when: Sentence =
    expected < 0
      ? { key: "ui.answer.when_past", params: { expected: long(expected) } }
      : { key: "ui.answer.when_due", params: { expected: long(expected), due: expected } };
  const basis = { orders: alert.orders!.length, cadence: alert.cadence! };
  return [[when], [{ key: "ui.answer.when_basis", params: basis }]];
}
