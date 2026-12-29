import { useTranslation } from "@/contexts/LanguageContext";
import type { Kpis } from "@/domain/types";
import type { MetricKey } from "@/pages/Regional";

import { metricValue } from "./metrics";

function WeekTriangle({ up }: { up: boolean }) {
  return (
    <svg className="tri" viewBox="0 0 10 9" aria-hidden="true">
      <path d={up ? "M5 0l5 9H0z" : "M5 9l5-9H0z"} />
    </svg>
  );
}

export function WeekChangeLegend() {
  const { t } = useTranslation();

  return (
    <p className="key7" aria-hidden="true">
      <span>{t("ui.reg.week_change")}</span>{" "}
      <span className="dl bad">
        <WeekTriangle up />
        <WeekTriangle up={false} /> {t("ui.reg.worse")}
      </span>{" "}
      <span className="dl">↑↓ {t("ui.reg.better")}</span>
    </p>
  );
}

/** Week-over-week delta badge; renders nothing if either side is unknown (`null`). */
export function WeekChange({
  now,
  prev,
  metric,
}: {
  now: Kpis;
  prev: Kpis | null;
  metric: MetricKey;
}) {
  const { t } = useTranslation();
  const current = metricValue(now, metric);
  const previous = prev ? metricValue(prev, metric) : null;
  if (current === null || previous === null) return null;

  const delta = current - previous;
  if (delta === 0) {
    return <span className="dl">{t("ui.reg.same")}</span>;
  }

  const worse = metric === "score" ? delta < 0 : delta > 0;
  const abs = Math.abs(delta);
  const direction = worse ? t("ui.reg.worse") : t("ui.reg.better");
  const signed = `${delta > 0 ? "+" : "-"}${abs}`;

  return (
    <span className={worse ? "dl bad" : "dl"}>
      <span aria-hidden="true">
        {worse ? <WeekTriangle up={delta > 0} /> : delta > 0 ? "↑" : "↓"} {abs}
      </span>
      <span className="sr">{` ${direction}, ${signed}`}</span>
    </span>
  );
}
