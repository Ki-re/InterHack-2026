import type { CSSProperties, ReactNode } from "react";

import { formatDay } from "@/domain/dates";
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
  const grid = (list: Segment[]) => list.map((s) => `minmax(0,${s.length}fr)`).join(" ");
  const last = segments.length - 1;

  return (
    <div
      className={cn("ln", className)}
      role="img"
      aria-label={ariaLabel}
      style={{ "--g": grid(segments), "--gm": grid(segments.slice(wide)) } as CSSProperties}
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
export function lateLine(alert: Alert, speaker: Speaker): DelayLineProps | null {
  const { lastOrder, expected, cadence } = alert;
  if (lastOrder === null || expected === null || !isLate(alert)) return null;

  const { t, today, language } = speaker;
  const late = -expected;
  const interval = expected - lastOrder;
  const firstLength = Math.max(interval, Math.ceil(late * 0.6));
  const totalDays = -lastOrder;
  const ratio = totalDays > 0 ? late / totalDays : 1;

  const firstLabel =
    cadence !== undefined ? (
      <>
        {`${cadence} ${t(cadence === 1 ? "ui.unit.day" : "ui.unit.days")}`}
        <span className="rh">{t("ui.line.usual_suffix")}</span>
      </>
    ) : (
      t("ui.real.model_interval_label")
    );

  const lateText = text(lateness(alert)!, speaker);
  const ariaLabel = text(
    {
      key: "ui.line.aria",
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

  return {
    segments: [
      { length: firstLength, label: firstLabel },
      { length: late, label: lateText, className: "r" },
    ],
    points: [
      { title: t("ui.line.last"), text: formatDay(today, lastOrder, language) },
      {
        title: (
          <>
            <span className="s-l">{t("ui.line.expected")}</span>
            <span className="s-m">{t("ui.line.expected_short")}</span>
          </>
        ),
        text: formatDay(today, expected, language),
        className: "x",
      },
      { title: t("ui.line.today"), text: formatDay(today, 0, language) },
    ],
    className: cn(ratio < 0.36 && "tight", ratio > 0.45 && "room"),
    ariaLabel,
  };
}
