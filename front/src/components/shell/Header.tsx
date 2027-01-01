import { useCallback, type MouseEvent, type ReactNode } from "react";
import { Link } from "react-router-dom";

import { Icon } from "@/components/ui/icon";
import { LanguageSwitcher } from "@/components/ui/language-switcher";
import { Logo } from "@/components/ui/logo";
import { useTranslation } from "@/contexts/LanguageContext";
import { useGo } from "@/lib/navigate";
import { useDemoHref } from "@/workspace/WorkspaceContext";

/** A click handler for the shell's links: they move through `go()`, as every screen change does. */
export function useGoClick() {
  const go = useGo();
  return useCallback(
    (to: string) => (event: MouseEvent) => {
      // a new tab or window stays the browser's business
      if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      go(to, { replace: window.location.pathname === to });
    },
    [go],
  );
}

/** The delegate's way to the notices, with the number of unread ones. */
export function Bell({ unread }: { unread: number }) {
  const { t } = useTranslation();
  const goClick = useGoClick();
  const href = useDemoHref();
  const count = t(unread === 1 ? "ui.shell.unread_one" : "ui.shell.unread");

  return (
    <Link
      className="btn"
      id="bell"
      to={href("/assistant")}
      onClick={goClick("/assistant")}
      aria-label={`${t("notification.bell_aria")}, ${unread} ${count}`}
    >
      <Icon name="bell" />
      <span className="bt">{t("ui.shell.updates")}</span>
      {unread > 0 && (
        <span className="dot" aria-hidden="true">
          {unread}
        </span>
      )}
    </Link>
  );
}

type HeaderProps = { home: string; label: string; bell?: ReactNode; inert?: boolean };

export function Header({ home, label, bell, inert }: HeaderProps) {
  const goClick = useGoClick();
  const href = useDemoHref();

  return (
    <header className="hd" inert={inert}>
      <Logo to={href(home)} onClick={goClick(home)} />
      {label && <span className="role">{label}</span>}
      <span className="sp" />
      <LanguageSwitcher />
      {bell}
    </header>
  );
}
