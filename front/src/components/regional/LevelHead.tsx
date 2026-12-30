import { Icon, type IconName } from "@/components/ui/icon";
import { useTranslation } from "@/contexts/LanguageContext";
import { regionalRegionName, useRegional } from "@/pages/Regional";
import type { Kpis, Level } from "@/domain/types";
import { cn } from "@/lib/utils";
import { useWorkspace } from "@/workspace/WorkspaceContext";

import { metricStatus } from "./metrics";

const STATUS_ICON: Record<Kpis["status"], IconName> = {
  good: "check",
  warning: "warn",
  critical: "crit",
};

/** Breadcrumb navigation for deep regional views and level headers (D599-601). */
export function Breadcrumb() {
  const { t } = useTranslation();
  const { org } = useWorkspace();
  const { level, selectLevel } = useRegional();
  const { region, manager, community, delegate } = level;

  if (!region) return null;
  const managerName = manager ? org.managers.find((m) => m.id === manager)?.name ?? "" : "";
  const communityName = community ? t(`ccaa.${community}`) : "";
  const regionShort = t(`regional_dashboard.regions.${region}`);
  const midLabel = manager ? managerName : communityName;
  const midLevel: Level | null = manager
    ? { region, manager }
    : community
      ? { region, community }
      : null;

  return (
    <nav className="cr" aria-label={t("ui.reg.level")}>
      <button type="button" id="up0" onClick={() => selectLevel({})}>
        {t("ui.reg.spain")}
      </button>
      <Icon name="chev" />
      {!midLabel ? (
        <span>{regionShort}</span>
      ) : (
        <>
          <button type="button" id="up1" onClick={() => selectLevel({ region })}>
            {regionShort}
          </button>
          <Icon name="chev" />
          {delegate && midLevel ? (
            <>
              <button type="button" id="up2" onClick={() => selectLevel(midLevel)}>
                {midLabel}
              </button>
              <Icon name="chev" />
              <span>{t("ui.reg.clients")}</span>
            </>
          ) : (
            <span>{midLabel}</span>
          )}
        </>
      )}
    </nav>
  );
}

/** Breadcrumb navigation, level heading, and status indicator for the regional views (D599-601, D648). */
export function LevelHead({
  kpis,
  headingClass,
  extra,
}: {
  kpis: Kpis;
  headingClass?: string;
  extra?: React.ReactNode;
}) {
  const { t } = useTranslation();
  const { org } = useWorkspace();
  const { level } = useRegional();
  const { region, manager, community, delegate } = level;

  const managerName = manager ? org.managers.find((m) => m.id === manager)?.name ?? "" : "";
  const communityName = community ? t(`ccaa.${community}`) : "";
  const delegateName = delegate ? org.delegates.find((d) => d.id === delegate)?.name ?? "" : "";

  const heading = delegate
    ? delegateName
    : manager
      ? managerName
      : community
        ? communityName
        : region
          ? regionalRegionName(region, t)
          : t("regional_dashboard.all_regions");

  const status = metricStatus(kpis);

  return (
    <>
      <Breadcrumb />
      <div className="hh">
        <h1 id="ph" className={headingClass} tabIndex={-1}>
          {heading}
        </h1>
        {status && (
          <p className={cn("stt", status)}>
            <Icon name={STATUS_ICON[status]} />
            {t(`regional_dashboard.status.${status}`)}
          </p>
        )}
        {extra}
      </div>
    </>
  );
}
