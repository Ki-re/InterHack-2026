import { Button } from "@/components/ui/button";
import { useTranslation } from "@/contexts/LanguageContext";

type DismissFormProps = {
  reason: string;
  onReasonChange: (reason: string) => void;
  onCancel: () => void;
  onDismiss: () => void;
};

/** Confirmation sub-view for dismissing an alert with an optional reason (D490-D491). */
export function DismissForm({ reason, onReasonChange, onCancel, onDismiss }: DismissFormProps) {
  const { t } = useTranslation();

  return (
    <>
      <p className="muted" style={{ marginTop: 6 }}>
        {`${t("dismiss.description")} ${t("ui.action.recoverable")}`}
      </p>
      <form
        className="form"
        data-f="dismiss"
        onSubmit={(event) => {
          event.preventDefault();
          onDismiss();
        }}
      >
        <div>
          <label className="l" htmlFor="reason">
            {t("dismiss.reason_label")}
          </label>
          <textarea
            id="reason"
            placeholder={t("ui.action.reason_placeholder")}
            value={reason}
            onChange={(event) => onReasonChange(event.target.value)}
          />
        </div>
        <div className="acts">
          <Button type="button" variant="secondary" id="discancel" onClick={onCancel}>
            {t("dismiss.cancel")}
          </Button>
          <Button type="submit" variant="destructive">
            {t("ui.action.dismiss")}
          </Button>
        </div>
      </form>
    </>
  );
}
