// The list column (D401): a large figure over its words. Days late or to go while pending, else the
// day the alert was handled.
import { useTranslation } from "@/contexts/LanguageContext";
import { formatDay } from "@/domain/dates";
import { isLate, lead } from "@/domain/sentences";
import type { Alert } from "@/domain/types";

export function Lead({ alert, today }: { alert: Alert; today: Date }) {
  const { t, language } = useTranslation();
  const said = lead(alert);
  // the cell stays, empty: it is a column of the row
  if (!said) return <div className="ld" />;

  const words = t(said.key);
  if (alert.status !== "pending") {
    const date = said.params?.date;
    return (
      <div className="ld dt">
        {typeof date === "object" && "day" in date && <b>{formatDay(today, date.day, language)}</b>}
        {words}
      </div>
    );
  }

  return (
    <div className={isLate(alert) ? "ld on" : "ld"}>
      <b>{String(said.params?.n)}</b>
      {` ${words}`}
    </div>
  );
}
