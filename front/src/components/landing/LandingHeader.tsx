import type { MouseEvent } from "react";

import { LanguageSwitcher } from "@/components/ui/language-switcher";
import { Logo } from "@/components/ui/logo";
import { useTranslation } from "@/contexts/LanguageContext";

const SECTION_LINKS = [
  { href: "#landing", labelKey: "ui.land.s1" },
  { href: "#landing-2", labelKey: "ui.land.s2" },
  { href: "#landing-3", labelKey: "ui.land.s3" },
  { href: "#landing-4", labelKey: "ui.land.s4" },
] as const;

/** Sticky landing header with logo, 4-section index, language switcher, and demo CTA (D512). */
export function LandingHeader({
  activeSection,
  onSelectSection,
  onEnterDemo,
}: {
  activeSection: number;
  onSelectSection: (index: number) => void;
  onEnterDemo: (event: MouseEvent<HTMLButtonElement>) => void;
}) {
  const { t } = useTranslation();

  return (
    <header className="hd">
      <Logo
        to="/"
        onClick={(event) => {
          event.preventDefault();
          onSelectSection(0);
        }}
      />
      <nav className="idx" aria-label={t("ui.land.sections")}>
        {SECTION_LINKS.map((item, index) => (
          <a
            key={item.href}
            href={item.href}
            id={`ix${index}`}
            aria-current={activeSection === index ? "true" : undefined}
            onClick={(event) => {
              event.preventDefault();
              onSelectSection(index);
            }}
          >
            {t(item.labelKey)}
          </a>
        ))}
        <i id="ixb" style={{ transform: `translateX(${activeSection * 100}%)` }} />
      </nav>
      <span className="sp s-m" />
      <LanguageSwitcher />
      <button
        type="button"
        className="btn pri"
        id="hroles"
        aria-label={t("ui.land.enter")}
        onClick={onEnterDemo}
      >
        <span className="s-l">{t("ui.land.enter")}</span>
        <span className="s-m">{t("ui.land.enter_short")}</span>
      </button>
    </header>
  );
}
