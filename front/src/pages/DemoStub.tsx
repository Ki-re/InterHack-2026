// Temporary, until the chooser (T24) exists: two buttons on /demo.
import { Button } from "@/components/ui/button";
import { useTranslation } from "@/contexts/LanguageContext";
import { startDemo, type DemoRole } from "@/demo/session";
import { useGo } from "@/lib/navigate";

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
