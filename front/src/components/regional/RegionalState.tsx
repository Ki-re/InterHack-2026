import type { Alert, Level, Zone } from "@/domain/types";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { useTranslation } from "@/contexts/LanguageContext";

export type MetricKey = "score" | "pend" | "over" | "churn";
export type SortKey = "name" | MetricKey;
export type CompareBy = "reg" | "man" | "cc" | "ag";
export type RiskSortKey = "late" | "cli" | "del" | "chu";
export type ClinicReturn = { backSearch: string; targetSearch: string; focusId: string };

export type RegionalContext = {
  level: Level;
  metric: MetricKey;
  sortKey: SortKey;
  sortRev: boolean;
  riskSort: RiskSortKey;
  riskRev: boolean;
  focus: boolean;
  byCommunity: boolean;
  by: CompareBy;
  allClients: boolean;
  allRisk: boolean;
  moreOpen: boolean;
  openClient: string | null;
  hovered: readonly string[] | null;
  listRef: React.RefObject<HTMLDivElement | null>;
  selectLevel: (next: Level) => void;
  setClinicsRegion: (region?: Zone) => void;
  restoreClinicsLevel: (searchKey: string) => void;
  selectMetric: (metric: MetricKey) => void;
  sortBy: (key: SortKey) => void;
  sortRisk: (key: RiskSortKey) => void;
  setFocus: (focus: boolean) => void;
  setByCommunity: (byCommunity: boolean) => void;
  setBy: (by: CompareBy) => void;
  setAllClients: (allClients: boolean) => void;
  setAllRisk: (allRisk: boolean) => void;
  setMoreOpen: (open: boolean) => void;
  setOpenClient: (id: string | null) => void;
  openClinic: (alert: Alert) => void;
  consumeClientFocus: () => string | null;
  consumeClinicReturn: (
    searchKey: string,
  ) => { action: "focus"; focusId: string } | { action: "restore"; backSearch: string } | null;
  setHovered: (communities: readonly string[] | null) => void;
};

/** Error panel for regional data fetch failures or incomplete backend date payloads (D627). */
export function RegionalError({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="state" role="status">
      <h1 className="h1">{t("regional_dashboard.error")}</h1>
      <p style={{ marginTop: 10 }}>{t("ui.state.check_connection")}</p>
      <Button type="button" onClick={onRetry}>
        <Icon name="retry" />
        {t("regional_dashboard.actions.retry")}
      </Button>
    </div>
  );
}

/** Loading skeleton for map panel vs full-width table and clinics views (D626). */
export function RegionalLoading({ isMapView }: { isMapView: boolean }) {
  const { t } = useTranslation();
  if (!isMapView) {
    return (
      <section className="tv">
        <p role="status">{t("regional_dashboard.loading")}</p>
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <i key={i} className="sk" style={{ height: 26, marginTop: 26 }} aria-hidden="true" />
        ))}
      </section>
    );
  }
  return (
    <>
      <div className="mapw" />
      <div className="pn">
        <div>
          <p role="status">{t("regional_dashboard.loading")}</p>
          {[60, 100, 100, 100, 100].map((width, i) => (
            <i
              key={i}
              className="sk"
              style={{ width: `${width}%`, height: 26, marginTop: 26 }}
              aria-hidden="true"
            />
          ))}
        </div>
      </div>
    </>
  );
}
