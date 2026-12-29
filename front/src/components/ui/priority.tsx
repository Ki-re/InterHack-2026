import { useTranslation } from "@/contexts/LanguageContext";
import type { RiskLevel } from "@/types/alerts";

export function Priority({ level }: { level: RiskLevel }) {
  const { t } = useTranslation();
  return <span className={`pr p-${level}`}>{t(`ui.priority.${level}`)}</span>;
}
