// What is said about an alert (D388-401), as keys and values.
import type { Language } from "@/contexts/LanguageContext";

import { formatDay, noDoubleStop } from "./dates";
import type { Alert, HistoryEntry, Param, Sentence } from "./types";

export type Speaker = {
  t: (key: string, params?: Record<string, string | number>) => string;
  today: Date;
  language: Language;
};

/** The sentence as text, `*bold*` marks included. */
export function text(sentence: Sentence, speaker: Speaker): string {
  const value = (param: Param): string | number => {
    if (typeof param !== "object") return param;
    if ("key" in param) return text(param, speaker);
    if ("day" in param) return formatDay(speaker.today, param.day, speaker.language);
    return `${param.days} ${speaker.t(param.days === 1 ? "ui.unit.day" : "ui.unit.days")}`;
  };
  const params = Object.entries(sentence.params ?? {}).map(([k, p]) => [k, value(p)] as const);
  return noDoubleStop(speaker.t(sentence.key, Object.fromEntries(params)));
}

export function isLate(alert: Alert): boolean {
  return alert.expected !== null && alert.expected < -10;
}

/** Each order came sooner than the one before (the design names its one such alert by id). */
function isGrowing({ orders = [] }: Alert): boolean {
  const gaps = orders.slice(1).map((day, i) => orders[i] - day);
  return gaps.length >= 3 && gaps.every((gap, i) => i === 0 || gap > gaps[i - 1]);
}

export function why(alert: Alert): Sentence {
  const { family, cadence, lastOrder, expected } = alert;
  if (lastOrder === null && expected === null) return { key: "ui.real.no_dates" };
  if (lastOrder === null) {
    return {
      key: expected! < 0 ? "ui.real.no_last_late" : "ui.real.no_last_due",
      params: { expected: { day: expected! } },
    };
  }
  if (expected === null) {
    return {
      key: "ui.real.no_expected",
      params: { lastDate: { day: lastOrder } },
    };
  }
  if (!family || !cadence) {
    return {
      key: expected < 0 ? "ui.real.say_late" : "ui.real.say_due",
      params: { expected: { day: expected }, lastDate: { day: lastOrder } },
    };
  }
  const ofFamily = { key: `ui.family_of.${family}` };
  if (isLate(alert)) {
    const params = { family: { key: `ui.family.${family}` }, cadence, last: -lastOrder };
    return { key: "ui.why.late", params };
  }
  if (isGrowing(alert)) return { key: "ui.why.growing" };
  if (expected < 0) return { key: "ui.why.slightly_late", params: { ofFamily, late: -expected } };
  return { key: "ui.why.due", params: { ofFamily, expected: { day: expected } } };
}

/** `why`, or for a late clinic with a known rhythm two parts: the rhythm, then the silence. */
export function say(alert: Alert): Sentence[] {
  const { family, cadence, lastOrder } = alert;
  if (!family || !cadence || lastOrder === null || !isLate(alert)) return [why(alert)];
  return [
    {
      key: "ui.say.rhythm",
      params: { family: { key: `ui.family.${family}` }, days: { days: cadence } },
    },
    { key: "ui.say.gone", params: { days: { days: -lastOrder } } },
  ];
}

export function lateness({ expected }: Alert): Sentence | null {
  if (expected === null) return null;
  if (expected < 0) return { key: "ui.lateness.late", params: { days: { days: -expected } } };
  if (expected === 1) return { key: "ui.lateness.due_one" };
  return { key: "ui.lateness.due_other", params: { n: expected } };
}

/**
 * The list column: a large figure (`params.n` or `params.date`, shown apart) over the words of
 * `key`. Days late or to go while pending, else the day it was handled.
 */
export function lead({ status, expected, history }: Alert): Sentence | null {
  if (status !== "pending") {
    const params: Record<string, Param> = history[0] ? { date: { day: history[0].day } } : {};
    return { key: `dashboard.table.row.${status}`, params };
  }
  if (expected === null) return null;
  const n = Math.abs(expected);
  const side = expected < 0 ? "late" : "due";
  return { key: `ui.lateness.col_${side}_${n === 1 ? "one" : "other"}`, params: { n } };
}

/** One entry of an alert's management history, translated and joined into a sentence. */
export function historyText(entry: HistoryEntry, speaker: Speaker): string {
  const parts = entry.parts.map((part) => {
    const line = text(part, speaker);
    return /[.!?]$/.test(line) ? line : `${line}.`;
  });
  if (entry.note) {
    const isDismiss = entry.parts[0]?.key === "changelog.event_dismissed";
    parts.push(isDismiss ? `${speaker.t("ui.action.reason")}: ${entry.note}` : entry.note);
  }
  return parts.join(" ");
}
