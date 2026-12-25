import { useEffect, useLayoutEffect, useRef } from "react";
import { Outlet, useLocation } from "react-router-dom";

import { useTranslation } from "@/contexts/LanguageContext";
import { entrance, rememberEntry } from "@/lib/navigate";

/** The key under `ui.title` for a path. */
function titleKey(path: string) {
  if (path.startsWith("/dashboard")) return "list";
  if (path.startsWith("/regional")) return "regional";
  if (path.startsWith("/assistant")) return "assistant";
  return path === "/login" ? "login" : "landing";
}

/** `#app`, around every route. It stays mounted, so `data-enter` is set through the DOM: React would not set the same value again. */
export function Stage() {
  const location = useLocation();
  const app = useRef<HTMLDivElement>(null);
  const previous = useRef<string>(undefined);
  const { t } = useTranslation();

  useEffect(() => {
    document.title = t(`ui.title.${titleKey(location.pathname)}`);
  });

  useLayoutEffect(() => {
    rememberEntry();
    const from = previous.current;
    const enter = entrance(from, location.pathname);
    previous.current = location.pathname;
    if (enter === null) return;
    app.current?.setAttribute("data-enter", enter);
    // A new screen takes the focus, unless something in it already has it (D704). Not on first load.
    if (from !== undefined && !app.current?.contains(document.activeElement)) {
      app.current?.querySelector<HTMLElement>("#main")?.focus({ preventScroll: true });
    }
  }, [location]);

  return (
    <div id="app" ref={app}>
      <Outlet />
    </div>
  );
}
