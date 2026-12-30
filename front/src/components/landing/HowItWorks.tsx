import { useCallback, useEffect, useRef, useState } from "react";

import { Icon } from "@/components/ui/icon";
import { useTranslation } from "@/contexts/LanguageContext";
import type { Alert } from "@/domain/types";
import { cn } from "@/lib/utils";

import { NextLink } from "./NextLink";
import { StepFigures } from "./StepFigures";

const STEPS = [
  { titleKey: "ui.land.reads", bodyKey: "ui.land.reads_text", value: "6k", metricKey: "landing.snapshot.clinics" },
  { titleKey: "ui.land.predicts", bodyKey: "ui.land.predicts_text", valueKey: "landing.snapshot.weekly", metricKey: "landing.snapshot.frequency" },
  { titleKey: "ui.land.alerts", bodyKey: "ui.land.alerts_text", value: "600", metricKey: "landing.snapshot.alerts" },
] as const;

function useMediaFlag(query: string) {
  const [matches, setMatches] = useState(
    () => typeof window !== "undefined" && window.matchMedia(query).matches,
  );
  useEffect(() => {
    const mql = window.matchMedia(query);
    const onChange = () => setMatches(mql.matches);
    onChange();
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, [query]);
  return matches;
}

/** Section 2 "How it works": three-column subgrid steps + autoplay player (D514, D535-546). */
export function HowItWorks({
  heroAlert,
  today,
  registerArrival,
  onNext,
}: {
  heroAlert: Alert;
  today: Date;
  registerArrival: (handler: () => void) => void;
  onNext: (targetIndex: number) => void;
}) {
  const { t } = useTranslation();
  const reduced = useMediaFlag("(prefers-reduced-motion: reduce)");
  const narrow = useMediaFlag("(max-width: 640px)");
  const motion = !reduced;

  const [step, setStep] = useState(() => (motion ? 0 : 2));
  const [open, setOpen] = useState(0);
  const [playing, setPlaying] = useState(false);

  const timerRef = useRef<number | null>(null);
  const firstArrivalRef = useRef(true);
  const stepRef = useRef(step);
  stepRef.current = step;
  const motionRef = useRef(motion);
  motionRef.current = motion;

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const stop = useCallback(() => {
    clearTimer();
    setPlaying(false);
  }, [clearTimer]);

  const scheduleNext = useCallback(
    (fromStep: number) => {
      clearTimer();
      timerRef.current = window.setTimeout(() => {
        if (!motionRef.current) {
          setPlaying(false);
          return;
        }
        const next = fromStep + 1;
        setStep(next);
        if (!narrow) setOpen(next);
        if (next < 2) {
          scheduleNext(next);
        } else {
          setPlaying(false);
        }
      }, 1000);
    },
    [clearTimer, narrow],
  );

  const startPlay = useCallback(() => {
    if (!motionRef.current) return;
    const base = stepRef.current >= 2 ? 0 : stepRef.current;
    setStep(base);
    if (!narrow) setOpen(base);
    setPlaying(true);
    scheduleNext(base);
  }, [narrow, scheduleNext]);

  useEffect(() => clearTimer, [clearTimer]);

  useEffect(() => {
    if (reduced) {
      stop();
      setStep(2);
    } else if (firstArrivalRef.current) {
      setStep(0);
    }
  }, [reduced, stop]);

  useEffect(() => {
    registerArrival(() => {
      if (!motionRef.current || !firstArrivalRef.current) return;
      firstArrivalRef.current = false;
      startPlay();
    });
  }, [registerArrival, startPlay]);

  const cur = narrow ? open : step;
  const playerLabel = playing
    ? t("ui.land.pause")
    : step >= 2
      ? t("ui.land.replay")
      : t("ui.land.play");

  return (
    <section className="sec s2" id="s2">
      <h2 className="sr">{t("ui.land.s2")}</h2>
      <ol className="steps">
        {STEPS.map((item, idx) => {
          const i = idx as 0 | 1 | 2;
          const active = i === cur;
          const done = i <= step;
          return (
            <li key={item.titleKey} className={cn(active && "on", done && "done")}>
              <div className="tx">
                <button
                  type="button"
                  id={`stp${i}`}
                  aria-current={active ? "step" : undefined}
                  aria-expanded={narrow ? active : undefined}
                  aria-controls={`sp${i}`}
                  onClick={() => {
                    stop();
                    setStep(i);
                    setOpen(i);
                  }}
                >
                  {`${i + 1}. ${t(item.titleKey)}`}
                  <Icon name="chev" />
                </button>
                <div className="bdy" id={`sp${i}`}>
                  <p>{t(item.bodyKey)}</p>
                  <div className="fig">
                    <b>{"valueKey" in item ? t(item.valueKey) : item.value}</b>
                    <span>{t(item.metricKey)}</span>
                  </div>
                </div>
              </div>
              <StepFigures index={i} step={step} heroAlert={heroAlert} today={today} />
            </li>
          );
        })}
      </ol>
      <NextLink index={1} label={t("ui.land.s3")} onSelect={onNext} />
      {motion && (
        <button
          type="button"
          className="ply"
          id="ply"
          onClick={() => (playing ? stop() : startPlay())}
        >
          <Icon name={playing ? "pause" : "play"} />
          {playerLabel}
        </button>
      )}
    </section>
  );
}
