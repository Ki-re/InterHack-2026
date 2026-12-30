import { Link, useParams } from "react-router-dom";

import { ListSkeleton } from "@/components/alerts/ListSkeleton";
import { Chat } from "@/components/assistant/Chat";
import { NoticeList } from "@/components/assistant/NoticeList";
import { MuteButton } from "@/components/assistant/Player";
import { useGoClick } from "@/components/shell/Header";
import { StateBox } from "@/components/shell/StateBox";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { useTranslation } from "@/contexts/LanguageContext";
import { formatDay } from "@/domain/dates";
import { isLate, lateness, text } from "@/domain/sentences";
import type { Notice } from "@/domain/types";
import { useGo } from "@/lib/navigate";
import { useDemoHref, useWorkspace } from "@/workspace/WorkspaceContext";

/** Notifications list (`/assistant`) and per-alert assistant conversation (`/assistant/:alertId`). */
export function Assistant() {
  const { alertId } = useParams();
  const {
    alerts,
    notices,
    noticesLoaded,
    noticesError,
    delegateId,
    today,
    state,
    retry,
    markRead,
    markAllRead,
  } = useWorkspace();
  const { t, language } = useTranslation();
  const go = useGo();
  const goClick = useGoClick();
  const href = useDemoHref();

  const errorBox = (
    <StateBox
      title={t("ui.list.error")}
      body={`${t("ui.state.check_connection")} ${t("ui.list.error_safe")}`}
      onRetry={retry}
    />
  );

  if (alertId) {
    if (state === "loading") {
      return (
        <div className="asc">
          <h1 className="h1">{t("ui.list.loading")}</h1>
          <ListSkeleton />
        </div>
      );
    }

    if (state === "error") {
      return <div className="asc">{errorBox}</div>;
    }

    const alert = alerts.find((item) => item.id === alertId);
    if (!alert) {
      return (
        <div className="asc">
          <StateBox title={t("ui.state.alert_missing")} body={t("ui.state.alert_missing_body")}>
            <Link className="btn pri" to={href("/assistant")} onClick={goClick("/assistant")}>
              <Icon name="back" />
              {t("notification.title")}
            </Link>
          </StateBox>
        </div>
      );
    }

    const lateLine = alert.expected !== null ? text(lateness(alert)!, { t, today, language }) : null;
    const alertPath = `/dashboard/alerts/${encodeURIComponent(alert.id)}`;

    return (
      <div className="asc">
        <Link className="btn quiet back" to={href("/assistant")} onClick={goClick("/assistant")}>
          <Icon name="back" />
          {t("notification.title")}
        </Link>
        <div className="chh">
          <div>
            <h1 id="ch2" tabIndex={-1}>
              {alert.clinicName}
            </h1>
            {alert.expected !== null && lateLine && (
              <p className="note">
                {`${t("ui.line.expected_on")} ${formatDay(today, alert.expected, language)}, `}
                <span className={isLate(alert) ? "rd" : undefined}>{lateLine}</span>
              </p>
            )}
          </div>
          <div style={{ display: "flex", gap: 4 }}>
            <MuteButton id="amute" />
            <Link className="btn" to={href(alertPath)} onClick={goClick(alertPath)}>
              {t("ui.assist.view_alert")}
            </Link>
          </div>
        </div>
        <div className="bd">
          <Chat alert={alert} prefix="a" />
        </div>
      </div>
    );
  }

  const errored = state === "error" || (Boolean(delegateId) && noticesError);
  const waiting = !errored && (state === "loading" || (Boolean(delegateId) && !noticesLoaded));
  const empty = !errored && !waiting && notices.length === 0;
  const hasUnread = !errored && !waiting && notices.some((n) => n.unread);

  function handleOpenNotice(notice: Notice) {
    markRead(notice.id);
    go(`/assistant/${encodeURIComponent(notice.alertId)}`);
  }

  function handleReadAll() {
    markAllRead();
    document.getElementById("main")?.focus({ preventScroll: true });
  }

  return (
    <div className="asl">
      <Link className="btn quiet back" to={href("/dashboard")} onClick={goClick("/dashboard")}>
        <Icon name="back" />
        {t("app.alerts")}
      </Link>
      <div className="dh">
        <h1 className="h1">{t("notification.title")}</h1>
        {!empty && hasUnread && (
          <Button type="button" variant="ghost" onClick={handleReadAll}>
            {t("notification.mark_all_read")}
          </Button>
        )}
      </div>
      {waiting ? (
        <ListSkeleton />
      ) : errored ? (
        errorBox
      ) : empty ? (
        <StateBox title={t("notification.empty")} body={t("ui.assist.empty_body")} />
      ) : (
        <NoticeList notices={notices} today={today} onOpen={handleOpenNotice} />
      )}
    </div>
  );
}
