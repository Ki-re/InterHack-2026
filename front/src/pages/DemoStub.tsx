// Temporary, until the chooser (T24) and the screens exist: two buttons on /demo, and a title on
// each screen that is not built yet.
import { useContext } from "react";

import { Button } from "@/components/ui/button";
import { useTranslation } from "@/contexts/LanguageContext";
import { text } from "@/domain/sentences";
import { startDemo, type DemoRole } from "@/demo/session";
import { useGo } from "@/lib/navigate";
import { WorkspaceContext, type Workspace } from "@/workspace/WorkspaceContext";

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

export function ScreenStub({ area }: { area: Workspace["role"] }) {
  const { t, language } = useTranslation();
  const workspace = useContext(WorkspaceContext); // none yet in the signed-in preview
  const notice = workspace?.notices[0];

  return (
    <main className="p-6">
      <h1>{t(area === "regional" ? "app.regional_dashboard" : "app.alerts")}</h1>
      {workspace?.mode === "demo" ? (
        <>
          <DemoLabel />
          {notice && typeof notice.title !== "string" ? (
            <p>{text(notice.title, { t, today: workspace.today, language })}</p>
          ) : null}
          <Button onClick={workspace.leave}>
            {t("ui.demo.exit")} {t("ui.demo.exit_suffix")}
          </Button>
        </>
      ) : null}
    </main>
  );
}
