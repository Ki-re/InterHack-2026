import { useTranslation } from "@/contexts/LanguageContext";
import { endEntrance } from "@/lib/navigate";

// Each language keeps its own name, whatever the language of the page.
const LANGUAGES = [
  ["ca", "Català"],
  ["es", "Español"],
  ["en", "English"],
] as const;

export function LanguageSwitcher() {
  const { t, language, setLanguage } = useTranslation();

  return (
    <div className="lang" role="group" aria-label={t("ui.lang_label")}>
      {LANGUAGES.map(([code, name], index) => (
        <button
          key={code}
          type="button"
          id={`lang${index}`}
          lang={code}
          aria-label={name}
          aria-pressed={code === language}
          onClick={() => {
            endEntrance();
            setLanguage(code);
          }}
        >
          {code.toUpperCase()}
        </button>
      ))}
    </div>
  );
}
