import { Icon } from "@/components/ui/icon";
import { Rich } from "@/components/ui/rich";
import { useTranslation } from "@/contexts/LanguageContext";
import { say, text } from "@/domain/sentences";
import type { Alert } from "@/domain/types";
import { useWorkspace } from "@/workspace/WorkspaceContext";

/** One clinic row in Clinics at risk (D623). */
export function ClinicRow({
  alert,
  delegateName,
  managerName,
  onOpen,
}: {
  alert: Alert;
  delegateName: string;
  managerName: string;
  onOpen: (alert: Alert) => void;
}) {
  const { t, language } = useTranslation();
  const { today } = useWorkspace();
  const lateDays = -(alert.expected ?? 0);
  const dayWord = t(lateDays === 1 ? "ui.unit.day" : "ui.unit.days");
  const cleanName = alert.clinicName.replace("Demo ", "Demo\u00a0");
  const mainSentence = say(alert)
    .map((s) => text(s, { t, today, language }))
    .join(" ");

  return (
    <tr data-act="cli" onClick={() => onOpen(alert)}>
      <td>
        <div className="ld on">
          <b>{lateDays}</b> {dayWord}
        </div>
      </td>
      <th scope="row" className="n">
        <button
          type="button"
          className="go"
          id={`k-${alert.id}`}
          onClick={(event) => {
            event.stopPropagation();
            onOpen(alert);
          }}
        >
          <span>
            <b>{cleanName}</b>
            <small className="sy">
              <Rich text={mainSentence} />
            </small>
            <small className="dm">{delegateName}</small>
          </span>
        </button>
      </th>
      <td className="lf dg">
        {delegateName}
        <small>{managerName}</small>
      </td>
      <td>{alert.churn}%</td>
      <td className="ch">
        <Icon name="chev" />
      </td>
    </tr>
  );
}
