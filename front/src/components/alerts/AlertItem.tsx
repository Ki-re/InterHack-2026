import type { CSSProperties, MouseEvent } from "react";
import { Link } from "react-router-dom";

import { useGoClick } from "@/components/shell/Header";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Lead } from "@/components/ui/lead";
import { Rich } from "@/components/ui/rich";
import { useTranslation } from "@/contexts/LanguageContext";
import { say, text, why } from "@/domain/sentences";
import type { Alert } from "@/domain/types";
import { useDemoHref } from "@/workspace/WorkspaceContext";

type AlertItemProps = {
  alert: Alert;
  today: Date;
  index: number;
  first: boolean; // "Contacta-hi primer"
  current: boolean; // the last opened one
  onOpen: (alert: Alert) => void;
  onRecover: (alert: Alert) => void;
};

export function AlertItem({ alert, today, index, first, current, onOpen, onRecover }: AlertItemProps) {
  const { t, language } = useTranslation();
  const goClick = useGoClick();
  const href = useDemoHref();
  const pending = alert.status === "pending";
  const [main, silence] = (pending ? say(alert) : [why(alert)]).map((s) => text(s, { t, today, language }));
  const to = `/dashboard/alerts/${encodeURIComponent(alert.id)}`;

  function open(event: MouseEvent) {
    onOpen(alert);
    goClick(to)(event);
  }

  return (
    <li
      className={["row", first && "fst", current && "cur"].filter(Boolean).join(" ")}
      data-row={alert.id}
      style={{ "--n": Math.min(index, 8) } as CSSProperties}
    >
      <Lead alert={alert} today={today} />
      <div>
        {first && <span className="tag">{t("ui.list.first")}</span>}
        <Link className="nm" id={`c${alert.id}`} to={href(to)} onClick={open}>
          {alert.clinicName}
        </Link>
        <p>
          {/* the space is part of the first text, as in the design: a node of its own shifts the glyphs */}
          <Rich text={silence ? `${main} ` : main} />
          {silence && (
            <span>
              <Rich text={silence} />
            </span>
          )}
        </p>
      </div>
      {pending ? (
        <Icon name="chev" />
      ) : (
        <Button
          type="button"
          variant="secondary"
          aria-label={`${t("dismiss.recover")} ${alert.clinicName}`}
          onClick={() => onRecover(alert)}
        >
          {t("dismiss.recover")}
        </Button>
      )}
    </li>
  );
}
