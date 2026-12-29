import { useDrawer } from "@/components/alert/Drawer";
import { Player } from "@/components/assistant/Player";
import { useToast } from "@/components/shell/Toast";
import { Button } from "@/components/ui/button";
import { useTranslation } from "@/contexts/LanguageContext";
import { formatDay } from "@/domain/dates";
import { historyText, isLate, text } from "@/domain/sentences";
import type { Alert } from "@/domain/types";
import { endEntrance } from "@/lib/navigate";
import { useWorkspace } from "@/workspace/WorkspaceContext";

/** Guidance or last action plus the three detail action buttons (D578). */
export function NextStep({ alert, today }: { alert: Alert; today: Date }) {
  const { t, language } = useTranslation();
  const { openPane } = useDrawer();
  const { recover } = useWorkspace();
  const toast = useToast();
  const speaker = { t, today, language };

  function handleRecover() {
    const undo = recover(alert.id);
    toast(`${alert.clinicName}: ${t("changelog.event_reopened").toLowerCase()}.`, () => {
      endEntrance();
      undo();
    });
  }
  const pending = alert.status === "pending";
  const late = isLate(alert);

  let advice: string;
  if (pending) {
    if (alert.family && alert.lastOrder !== null) {
      advice = late
        ? text(
            {
              key: "ui.answer.call_open",
              params: {
                ofFamily: { key: `ui.family_of.${alert.family}` },
                lastDate: formatDay(today, alert.lastOrder, language, { day: "numeric", month: "long" }),
              },
            },
            speaker,
          )
        : t("ui.answer.call_due");
    } else {
      advice = t(late ? "ui.real.do_late" : "ui.real.do_due");
    }
  } else {
    advice = alert.history[0] ? historyText(alert.history[0], speaker) : t("changelog.empty");
  }

  return (
    <div className="do">
      <div>
        {pending ? (
          <>
            <h2>{t(late ? "ui.alert.contact_today" : "ui.alert.what_to_do")}</h2>
            <p>{advice}</p>
            <p className="note">
              {`${t("ai.mock_ai")}, ${t("ui.alert.sample_answer")} `}
              <span id="lsn">
                <Player labelKey="ui.voice.listen" resetKey={alert.id} />
              </span>
            </p>
          </>
        ) : (
          <>
            <h2>{t("ui.alert.last_action")}</h2>
            <p>{advice}</p>
          </>
        )}
      </div>
      <div className="acts1">
        {pending ? (
          <Button type="button" size="lg" id="b-act" onClick={(e) => openPane(alert.id, "act", e.currentTarget)}>
            {t("form.title")}
          </Button>
        ) : (
          <Button type="button" size="lg" onClick={handleRecover}>
            {t("ui.action.recover")}
          </Button>
        )}
        <Button
          type="button"
          variant="secondary"
          size="lg"
          id="b-ai"
          onClick={(e) => openPane(alert.id, "ai", e.currentTarget)}
        >
          {t("ai.title")}
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="lg"
          id="b-data"
          onClick={(e) => openPane(alert.id, "data", e.currentTarget)}
        >
          {t("ui.alert.data")}
        </Button>
      </div>
    </div>
  );
}
