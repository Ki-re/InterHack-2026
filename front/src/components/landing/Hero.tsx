import type { MouseEvent } from "react";

import { DelayLine, lateLine } from "@/components/ui/delay-line";
import { useTranslation } from "@/contexts/LanguageContext";
import type { Alert } from "@/domain/types";

import { NextLink } from "./NextLink";

/** Section 1 hero on sky blue: headline, demo CTA, hero delay timeline from alert 1, and next link (D513). */
export function Hero({
  heroAlert,
  today,
  onEnterDemo,
  onNext,
}: {
  heroAlert: Alert;
  today: Date;
  onEnterDemo: (event: MouseEvent<HTMLButtonElement>) => void;
  onNext: (targetIndex: number) => void;
}) {
  const { t, language } = useTranslation();
  const line = lateLine(heroAlert, { t, today, language }, { prev: 2, className: "hero" });

  return (
    <section className="sec s1" id="s1">
      <div className="top">
        <h1>{t("ui.land.h1")}</h1>
        <div>
          <p>{t("ui.land.lead")}</p>
          <button type="button" className="btn pri lg" id="sroles" onClick={onEnterDemo}>
            {t("ui.land.enter")}
          </button>
        </div>
      </div>
      {line && <DelayLine {...line} />}
      <p className="exn">{`${heroAlert.clinicName}, ${t("ui.land.fictional")}`}</p>
      <NextLink index={0} label={t("ui.land.s2")} onSelect={onNext} />
    </section>
  );
}
