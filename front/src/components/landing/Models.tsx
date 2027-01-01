import { useState, type ReactNode } from "react";

import { DelayLine, lateLine } from "@/components/ui/delay-line";
import { Icon } from "@/components/ui/icon";
import { useTranslation } from "@/contexts/LanguageContext";
import { formatDay } from "@/domain/dates";
import { say, text, type Speaker } from "@/domain/sentences";
import type { Alert } from "@/domain/types";
import { cn } from "@/lib/utils";

import { NextLink } from "./NextLink";

const QUESTIONS = [
  { key: "repurchase", labelKey: "ui.land.q_repurchase" },
  { key: "days", labelKey: "ui.land.q_days" },
  { key: "potential", labelKey: "ui.land.q_potential" },
] as const;

function splitDayUnit(label: string): ReactNode {
  const space = label.indexOf(" ");
  if (space === -1) return label;
  return (
    <>
      {label.slice(0, space)}
      <span className="s-l">{label.slice(space)}</span>
    </>
  );
}

/** Section 3 Models: three mutually exclusive accordion questions paired with clinic examples (D516, D540). */
export function Models({
  alerts,
  today,
  onNext,
}: {
  alerts: Alert[];
  today: Date;
  onNext: (targetIndex: number) => void;
}) {
  const { t, language } = useTranslation();
  const [active, setActive] = useState(0);
  const speaker: Speaker = { t, today, language };

  const a1 = alerts[0];
  const a5 = alerts.find((a) => a.id === "5") ?? a1;
  const a8 = alerts.find((a) => a.id === "8") ?? a1;

  const line1 = a1 ? lateLine(a1, speaker) : null;

  const cadence5 = a5.cadence ?? 0;
  const last5 = a5.lastOrder ?? 0;
  const exp5 = a5.expected ?? 0;
  const aria5 = say(a5)
    .map((sentence) => text(sentence, speaker))
    .join(" ");

  const orders8 = [...(a8.orders ?? [])].reverse();
  const gaps8 = orders8.slice(1).map((day, index) => day - orders8[index]);
  const dayLabel = (days: number) => `${days} ${t(days === 1 ? "ui.unit.day" : "ui.unit.days")}`;

  const examples: readonly { key: string; clinic: string; captionKey: string; line: ReactNode }[] = [
    {
      key: "repurchase",
      clinic: a1.clinicName,
      captionKey: "ui.land.ex_late",
      line: line1 && <DelayLine {...line1} />,
    },
    {
      key: "days",
      clinic: a5.clinicName,
      captionKey: "ui.land.ex_due",
      line: (
        <DelayLine
          className="nx"
          ariaLabel={aria5}
          segments={[{ length: cadence5, label: t("ui.line.usual_rhythm", { cadence: cadence5 }) }]}
          points={[
            { title: t("ui.line.last"), text: formatDay(today, last5, language) },
            { title: t("ui.line.next"), text: formatDay(today, exp5, language), className: "x" },
          ]}
        />
      ),
    },
    {
      key: "potential",
      clinic: a8.clinicName,
      captionKey: "ui.land.ex_growing",
      line: (
        <DelayLine
          className="nx"
          ariaLabel={`${t("ui.land.ex_gaps_aria")}${gaps8.join(", ")}`}
          segments={gaps8.map((gap, index) => ({
            length: gap,
            label: index > 0 && index < gaps8.length - 1 ? splitDayUnit(dayLabel(gap)) : dayLabel(gap),
          }))}
          points={orders8.map((day, index) =>
            index === 0
              ? { title: t("ui.line.order"), text: formatDay(today, day, language) }
              : index === orders8.length - 1
                ? { title: t("ui.line.last"), text: formatDay(today, day, language) }
                : { title: "", text: "" },
          )}
        />
      ),
    },
  ];

  const fictional = t("ui.land.fictional");

  return (
    <section className="sec s3" id="s3">
      <div>
        <h2>{t("ui.land.models_h2")}</h2>
        <ul className="qs">
          {QUESTIONS.map(({ key, labelKey }, index) => {
            const expanded = index === active;
            return (
              <li key={key}>
                <h3 style={{ fontWeight: "inherit", letterSpacing: 0 }}>
                  <button
                    type="button"
                    id={`md${index}`}
                    aria-expanded={expanded}
                    aria-controls={`mp${index}`}
                    onClick={() => setActive(index)}
                  >
                    {t(labelKey)}
                    <Icon name="chev" />
                  </button>
                </h3>
                <div className={cn("acc", expanded && "on")} id={`mp${index}`}>
                  <div>
                    <p>
                      <b>{t(`landing.models.${key}.title`)}</b>
                      {t(`landing.models.${key}.description`)}
                    </p>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
      <div className="st" id="st3">
        {examples.map((ex, index) => (
          <div key={ex.key} className={cn("lay", index !== active && "off")} data-m={index}>
            {ex.line}
            <p className="cap">
              <b>{ex.clinic}</b>
              {` (${fictional}). ${t(ex.captionKey)}`}
            </p>
          </div>
        ))}
      </div>
      <NextLink index={2} label={t("ui.land.s4")} onSelect={onNext} />
    </section>
  );
}
