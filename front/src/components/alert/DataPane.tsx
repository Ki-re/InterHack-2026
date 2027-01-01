import { useTranslation } from "@/contexts/LanguageContext";
import { formatDay } from "@/domain/dates";
import { historyText } from "@/domain/sentences";
import type { Alert } from "@/domain/types";

function capitalize(value: string): string {
  return value ? value[0].toUpperCase() + value.slice(1) : value;
}

function churnTypeLabel(type: Alert["type"], t: (key: string) => string): string {
  if (type.kind === "combined") return t("ui.real.combined");
  const base = t(`churn_type.${type.kind}`);
  return type.label ? `${base} ${type.label}` : base;
}

/** Indicators, explanation (signed-in delegate), orders (demo) or last order, and history (D585). */
export function DataPane({ alert, today }: { alert: Alert; today: Date }) {
  const { t, language } = useTranslation();
  const speaker = { t, today, language };
  const dateOpts: Intl.DateTimeFormatOptions = { day: "numeric", month: "long", year: "numeric" };
  const orders = alert.orders ?? [];

  const metrics: [string, string][] = [
    [t("dashboard.table.cols.churn_prob"), `${alert.churn}%`],
    [t("dashboard.table.cols.buy_prop"), `${alert.propensity}%`],
    [t("dashboard.table.cols.value"), t(`customer_value.${alert.value}`)],
    [t("dashboard.table.cols.churn_type"), churnTypeLabel(alert.type, t)],
  ];
  if (alert.family) {
    metrics.push([t("ui.alert.family"), capitalize(t(`ui.family.${alert.family}`))]);
  }

  return (
    <>
      <dl className="mets">
        {metrics.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <p className="note">{t("ui.alert.churn_note")}</p>

      {alert.explanation && (
        <>
          <h3>{t("modal.explanation")}</h3>
          <p>{alert.explanation}</p>
        </>
      )}

      {orders.length > 0 ? (
        <>
          <h3>{t("ui.alert.last_orders")}</h3>
          <ul className="hist od">
            {orders.map((day, index) => (
              <li key={`${day}-${index}`}>
                <time>{formatDay(today, day, language, dateOpts)}</time>
                <span>
                  {index < orders.length - 1
                    ? t("ui.alert.after_previous", { n: day - orders[index + 1] })
                    : ""}
                </span>
              </li>
            ))}
          </ul>
        </>
      ) : (
        alert.lastOrder !== null && (
          <>
            <h3>{t("ui.line.last")}</h3>
            <p className="muted">{formatDay(today, alert.lastOrder, language, dateOpts)}</p>
          </>
        )
      )}

      <h3>{t("changelog.title")}</h3>
      {alert.history.length > 0 ? (
        <ul className="hist">
          {alert.history.map((entry, index) => (
            <li key={`${entry.day}-${index}`}>
              <time>{formatDay(today, entry.day, language)}</time>
              <span>{historyText(entry, speaker)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">{t("changelog.empty")}</p>
      )}
    </>
  );
}
