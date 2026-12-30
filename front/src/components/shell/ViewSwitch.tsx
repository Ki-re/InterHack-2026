import { NavLink } from "react-router-dom";

import { useTranslation } from "@/contexts/LanguageContext";
import { useDemoHref } from "@/workspace/WorkspaceContext";

import { useGoClick } from "./Header";

export type View = { id: string; to: string; label: string };

/** Nothing to switch between with fewer than two views. */
export function ViewSwitch({ views }: { views: View[] }) {
  const { t } = useTranslation();
  const goClick = useGoClick();
  const href = useDemoHref();
  if (views.length < 2) return null;

  return (
    <nav className="vw" aria-label={t("ui.reg.view")}>
      <ul>
        {views.map(({ id, to, label }) => (
          <li key={id}>
            <NavLink id={`vw-${id}`} to={href(to)} end onClick={goClick(to)}>
              {label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
