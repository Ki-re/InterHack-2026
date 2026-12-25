// Temporary, until the chooser (T24) and the screens exist: two buttons on /demo, and a title on
// each screen that is not built yet.
import { StateBox } from "@/components/shell/StateBox";
import { Button } from "@/components/ui/button";
import { useTranslation } from "@/contexts/LanguageContext";
import { text } from "@/domain/sentences";
import { startDemo, type DemoRole } from "@/demo/session";
import { useGo } from "@/lib/navigate";
import { useWorkspace } from "@/workspace/WorkspaceContext";

function DemoLabel() {
  const { t } = useTranslation();
  return (
    <p>
      <b>{t("ui.demo.label")}</b> {t("ui.demo.text")}
    </p>
  );
}

export function DemoStub() {
  const { t } = useTranslation();
  const go = useGo();
  const enter = (role: DemoRole) => {
    startDemo(role);
    go(role === "regional" ? "/regional-dashboard" : "/dashboard");
  };

  return (
    <main className="p-6">
      <DemoLabel />
      <Button onClick={() => enter("delegate")}>{t("login.role_selector.delegate")}</Button>{" "}
      <Button onClick={() => enter("regional")}>{t("login.role_selector.regional")}</Button>
    </main>
  );
}

export function ScreenStub({ title }: { title: string }) {
  const { t, language } = useTranslation();
  const { mode, notices, today, state, retry, alerts } = useWorkspace();
  const notice = mode === "demo" ? notices[0] : undefined;

  return (
    <>
      <h1 className="h1">{t(title)}</h1>
      {notice && typeof notice.title !== "string" ? <p>{text(notice.title, { t, today, language })}</p> : null}
      {state === "error" ? (
        <StateBox title={t("ui.list.error")} body={t("ui.state.check_connection")} onRetry={retry} />
      ) : (
        <p id="state">
          {state} {alerts.length}
        </p>
      )}
    </>
  );
}
