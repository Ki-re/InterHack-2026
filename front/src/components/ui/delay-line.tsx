import type { CSSProperties, ReactNode } from "react";

import { daysBetween, formatDay } from "@/domain/dates";
import { isLate, lateness, text, type Speaker } from "@/domain/sentences";
import type { Alert } from "@/domain/types";
import { cn } from "@/lib/utils";

export type Segment = { length: number; label: ReactNode; className?: string };
export type Point = { title: ReactNode; text: ReactNode; className?: string };

export type DelayLineProps = {
  segments: Segment[];
  points: Point[]; // one more than `segments`: point i starts segment i, the last ends the line
  className?: string;
  ariaLabel: string;
  wide?: number;
};

/** Timeline of stretches and date points (`ln()` in D419). */
export function DelayLine({ segments, points, className, ariaLabel, wide = 0 }: DelayLineProps) {
  const isHero = className?.split(" ").includes("hero") ?? false;
  const grid = (list: Segment[], mobile: boolean) =>
    list
      .map((s) => `minmax(${mobile && isHero ? "min-content" : "0"},${s.length}fr)`)
      .join(" ");
  const last = segments.length - 1;

  return (
    <div
      className={cn("ln", className)}
      role="img"
      aria-label={ariaLabel}
      style={{ "--g": grid(segments, false), "--gm": grid(segments.slice(wide), true) } as CSSProperties}
    >
      {segments.map((segment, index) => (
        <span
          key={index}
          className={cn("sg", segment.className, index < wide && "w")}
          style={{ "--n": index } as CSSProperties}
        >
          <span className="u">{segment.label}</span>
          <span className="b">
            <i />
            <span className={cn("d", points[index].className)} />
            {index === last && <span className={cn("d", points[last + 1].className, "z")} />}
          </span>
          <span className="p">
            <span className="a">
              <b>{points[index].title}</b>
              <span>{points[index].text}</span>
            </span>
            {index === last && (
              <span className="z">
                <b>{points[last + 1].title}</b>
                <span>{points[last + 1].text}</span>
              </span>
            )}
          </span>
        </span>
      ))}
    </div>
  );
}

/**
 * Delay line data for a late alert (`expected < -10` and both dates known), or null.
 * Keeps the first stretch at least ~38% of the total so its labels do not collide at 360 px
 * when a signed-in delay is hundreds of days.
 */
export function lateLine(
  alert: Alert,
  speaker: Speaker,
  options?: { prev?: number; className?: string; referenceDate?: Date },
): DelayLineProps | null {
  const { lastOrder, expected, cadence, orders } = alert;
  if (lastOrder === null || expected === null || !isLate(alert)) return null;

  const { t, today, language } = speaker;
  const prev = options?.prev ?? 0;
  const extraClass = options?.className;
  const isHero = extraClass === "hero";
  const late = -expected;
  const interval = expected - lastOrder;
  const firstLength = prev > 0 ? (cadence ?? interval) : Math.max(interval, Math.ceil(late * 0.6));
  const totalDays = -lastOrder;
  const ratio = totalDays > 0 ? late / totalDays : 1;

  const fmt = (day: number) => {
    const formatted = formatDay(today, day, language);
    return prev > 0 ? formatted.replace(/ (de |d[’'])(?=\S{3})/i, " ") : formatted;
  };
  const daysText = (days: number) => `${days} ${t(days === 1 ? "ui.unit.day" : "ui.unit.days")}`;

  const history = prev > 0 ? (orders ?? [lastOrder]).slice(0, prev + 1).reverse() : [lastOrder];
  const prevSegments: Segment[] = history.slice(1).map((day, index) => ({
    length: day - history[index],
    label: daysText(day - history[index]),
  }));

  const cadenceLabel =
    cadence !== undefined ? (
      prev > 0 ? (
        daysText(cadence)
      ) : (
        <>
          {daysText(cadence)}
          <span className="rh">{t("ui.line.usual_suffix")}</span>
        </>
      )
    ) : (
      t("ui.real.model_interval_label")
    );

  const lateText = text(lateness(alert)!, speaker);
  const lateWords = lateText.split(" ");
  const lateLabel: ReactNode =
    isHero && lateWords.length > 2 ? (
      <>
        {lateWords.slice(0, 2).join(" ")}
        <br />
        {lateWords.slice(2).join(" ")}
      </>
    ) : (
      lateText
    );

  const staleReference = Boolean(
    options?.referenceDate && daysBetween(options.referenceDate, new Date()) !== 0,
  );
  const endLabel = t(staleReference ? "ui.line.data_date" : "ui.line.today");

  const ariaLabel = text(
    {
      key: staleReference ? "ui.line.aria_data_date" : "ui.line.aria",
      params: {
        lastDate: { day: lastOrder },
        cadence: cadence ?? interval,
        expected: { day: expected },
        today: { day: 0 },
        lateness: lateness(alert)!,
      },
    },
    speaker,
  );

  const prevPoints: Point[] = history
    .slice(0, -1)
    .map((day) => ({ title: t("ui.line.order"), text: fmt(day) }));

  return {
    segments: [
      ...prevSegments,
      { length: firstLength, label: cadenceLabel },
      { length: late, label: lateLabel, className: "r" },
    ],
    points: [
      ...prevPoints,
      { title: t("ui.line.last"), text: fmt(lastOrder) },
      {
        title: (
          <>
            <span className="s-l">{t("ui.line.expected")}</span>
            <span className="s-m">{t("ui.line.expected_short")}</span>
          </>
        ),
        text: fmt(expected),
        className: "x",
      },
      { title: endLabel, text: fmt(0) },
    ],
    wide: prev > 1 ? 1 : 0,
    className: cn(
      extraClass,
      prev > 0 && "multi",
      !isHero && ratio < 0.36 && "tight",
      !isHero && ratio > 0.45 && "room",
    ),
    ariaLabel,
  };
}
