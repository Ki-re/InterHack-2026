import { Priority } from "@/components/ui/priority";
import { useTranslation } from "@/contexts/LanguageContext";
import { formatDay } from "@/domain/dates";
import { isLate, lateness, say, text, why } from "@/domain/sentences";
import type { Alert } from "@/domain/types";
import { cn } from "@/lib/utils";

/** Clinic identity, large status/delay headline and summary sentence on the alert detail (D577). */
export function Headline({ alert, today }: { alert: Alert; today: Date }) {
  const { t, language } = useTranslation();
  const speaker = { t, today, language };
  const pending = alert.status === "pending";
  const late = pending && isLate(alert);
  const { expected } = alert;
  const negative = pending && expected !== null && expected < 0;

  let heading;
  if (!pending) {
    const label = t(`dashboard.table.row.${alert.status}`);
    heading = alert.history[0] ? `${label}, ${formatDay(today, alert.history[0].day, language)}` : label;
  } else if (expected === null) {
    heading = t("dashboard.table.row.pending");
  } else {
    const ltx = text(lateness(alert)!, speaker);
    heading = negative ? (
      <>
        <b>{-expected}</b>
        {ltx.slice(ltx.indexOf(" "))}
      </>
    ) : (
      ltx[0].toUpperCase() + ltx.slice(1)
    );
  }

  const parts = (pending ? say(alert) : [why(alert)]).map((sentence) =>
    text(sentence, speaker).replace(/\*/g, ""),
  );

  return (
    <>
      <div className="who1">
        <span className="nm">{alert.clinicName}</span>
        <Priority level={alert.priority} />
        <span className="muted">
          {t("ui.alert.meta", {
            churn: alert.churn,
            value: t(`customer_value.${alert.value}`).toLowerCase(),
          })}
        </span>
      </div>
      <h1 className={cn("big", late && "on", !negative && "txt")}>{heading}</h1>
      <p className="say">
        {parts.length > 1 ? (
          <>
            {`${parts[0]} `}
            <span>{parts[1]}</span>
          </>
        ) : (
          parts[0]
        )}
      </p>
    </>
  );
}
