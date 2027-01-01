import type { CSSProperties } from "react";

import { Icon } from "@/components/ui/icon";
import { Priority } from "@/components/ui/priority";
import { Rich } from "@/components/ui/rich";
import { useTranslation } from "@/contexts/LanguageContext";
import { formatDay } from "@/domain/dates";
import { lateness, say, text } from "@/domain/sentences";
import type { Alert } from "@/domain/types";
import { cn } from "@/lib/utils";

const COLS = Array.from({ length: 20 }, (_, col) => col);
const ROWS = Array.from({ length: 13 }, (_, row) => row);

function ClinicField() {
  return (
    <svg className="fd" viewBox="0 0 400 260" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      {COLS.map((c) => (
        <g key={c} style={{ "--n": c } as CSSProperties}>
          {ROWS.map((r) => {
            const isHero = c === 12 && r === 6;
            return (
              <circle
                key={r}
                cx={10 + c * 20}
                cy={10 + r * 20}
                r={isHero ? 9 : 4.5}
                className={isHero ? "me" : undefined}
              />
            );
          })}
        </g>
      ))}
    </svg>
  );
}

/** Visual figure inside each "How it works" step; all steps stay mounted and toggle `.off` (D508-510). */
export function StepFigures({
  index,
  step,
  heroAlert,
  today,
}: {
  index: 0 | 1 | 2;
  step: number;
  heroAlert: Alert;
  today: Date;
}) {
  const { t, language } = useTranslation();
  const speaker = { t, today, language };

  return (
    <>
      <div className="vz">
        {index === 0 && (
          <>
            <p className="k">{t("ui.land.field")}</p>
            <ClinicField />
            <p className="vl">
              <b className="me">{`${heroAlert.clinicName}, ${t("ui.land.fictional")}`}</b>{" "}
              <span>
                {`${t("ui.line.last")}: ${t(`ui.family.${heroAlert.family ?? "anaesthesia"}`)}, ${formatDay(today, heroAlert.lastOrder!, language)}`}
              </span>
            </p>
          </>
        )}
        {index === 1 && (
          <>
            <p className={cn("k me", step < 1 && "off")} data-from="1">
              {heroAlert.clinicName}
            </p>
            <dl className="an">
              {[
                [t("ui.land.q_repurchase"), `${heroAlert.propensity}%`],
                [
                  t("ui.land.q_days"),
                  `${t("ui.line.expected_on")} ${formatDay(today, heroAlert.expected!, language)}`,
                ],
                [t("ui.land.q_potential"), t(`customer_value.${heroAlert.value}`)],
              ].map(([question, answer], i) => (
                <div
                  key={question}
                  data-from="1"
                  className={step < 1 ? "off" : undefined}
                  style={{ "--n": i + 1 } as CSSProperties}
                >
                  <dt>{question}</dt>
                  <dd>{answer}</dd>
                </div>
              ))}
            </dl>
          </>
        )}
        {index === 2 && (
          <div data-from="2" className={step < 2 ? "off" : undefined}>
            <p className="k">{t("ui.land.alert_for")}</p>
            <div className="al">
              <p className="n">
                <b>{-heroAlert.expected!}</b>{" "}
                {text(lateness(heroAlert)!, speaker).replace(/^\d+\s+/, "")}
              </p>
              <strong>{heroAlert.clinicName}</strong>
              <p className="y">
                <Rich text={say(heroAlert).map((part) => text(part, speaker)).join(" ")} />
              </p>
              <Priority level={heroAlert.priority} />
            </div>
          </div>
        )}
      </div>
      {index < 2 && (
        <span
          className={cn("ar", step < index + 1 && "off")}
          data-from={index + 1}
          aria-hidden="true"
        >
          <Icon name="arrow" />
        </span>
      )}
    </>
  );
}
