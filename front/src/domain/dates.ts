import type { Language } from "@/contexts/LanguageContext";

const LOCALES: Record<Language, string> = { ca: "ca-ES", es: "es-ES", en: "en-GB" };

/** Noon, so that a daylight-saving change never moves the day. */
export function toDate(today: Date, offset: number): Date {
  return new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset, 12);
}

export function formatDay(
  today: Date,
  offset: number,
  language: Language,
  options: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" },
): string {
  return new Intl.DateTimeFormat(LOCALES[language], options).format(toDate(today, offset));
}

/** Calendar days from `from` to `to`, whatever the time of day or the clock changes between. */
export function daysBetween(from: Date, to: Date): number {
  const utc = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  return (utc(to) - utc(from)) / 86_400_000;
}

/** "19 de febr." at the end of a sentence, bold or not, keeps one full stop. "..." stays. */
export function noDoubleStop(text: string): string {
  return text.replace(/(?<!\.)\.(\*?)\.(?!\.)/g, ".$1");
}
