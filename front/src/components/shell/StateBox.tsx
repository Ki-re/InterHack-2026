import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { useTranslation } from "@/contexts/LanguageContext";

type StateBoxProps = { title: string; body: string; onRetry?: () => void; children?: ReactNode };

/** Empty, or an error with a way to try again. Loading is each screen's own skeleton. */
export function StateBox({ title, body, onRetry, children }: StateBoxProps) {
  const { t } = useTranslation();

  const retryButton = onRetry && (
    <Button type="button" onClick={onRetry}>
      <Icon name="retry" />
      {t("regional_dashboard.actions.retry")}
    </Button>
  );

  return (
    <div className="state" role="status">
      <h2>{title}</h2>
      <p>{body}</p>
      {retryButton && children ? (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
          {retryButton}
          {children}
        </div>
      ) : (
        <>
          {retryButton}
          {children}
        </>
      )}
    </div>
  );
}
