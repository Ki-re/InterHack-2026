import { useTranslation } from "@/contexts/LanguageContext";

/** What this session does with what is done in it, and the way out. Phones get the short form. */
export function SessionBar({ mode, onExit }: { mode: "demo" | "real"; onExit: () => void }) {
  const { t } = useTranslation();
  // The demo's sentence loses its second half on a phone, for a shorter one.
  const text = t("ui.demo.text");
  const comma = text.indexOf(",");

  return (
    <div className="demo" role="note">
      {mode === "demo" ? (
        <span>
          <b>{t("ui.demo.label")}</b> {text.slice(0, comma)}
          <span className="full">{text.slice(comma)}</span>
          <span className="s-m">{t("ui.demo.short")}</span>
        </span>
      ) : (
        <span>
          <span className="full">{t("ui.real.bar")}</span>
          <span className="s-m">{t("ui.real.bar_short")}</span>
        </span>
      )}
      <button type="button" onClick={onExit}>
        {t("ui.demo.exit")}
        {mode === "demo" && <span className="s-l"> {t("ui.demo.exit_suffix")}</span>}
      </button>
    </div>
  );
}
