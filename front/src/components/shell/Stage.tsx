import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Outlet, useLocation } from "react-router-dom";

import { useTranslation } from "@/contexts/LanguageContext";
import { entrance } from "@/lib/navigate";

type DetailTitle = { path: string; clinic: string };
const DetailTitleContext = createContext<(next: DetailTitle | null) => void>(() => {});

/** Reports the current alert's clinic name to Stage for its localized page title. */
export function useDetailTitle(clinic?: string) {
  const { pathname } = useLocation();
  const setDetailTitle = useContext(DetailTitleContext);

  useLayoutEffect(() => {
    if (!clinic) {
      setDetailTitle(null);
      return;
    }
    setDetailTitle({ path: pathname, clinic });
    return () => setDetailTitle(null);
  }, [clinic, pathname, setDetailTitle]);
}

/** Resolves the page title key or formatted detail title for the active route. */
function resolveTitle(path: string, detail: DetailTitle | null, t: (key: string, params?: Record<string, string>) => string) {
  if (path.startsWith("/dashboard/alerts/")) {
    return detail && detail.path === path
      ? t("ui.title.detail", { clinic: detail.clinic })
      : t("ui.title.detail_loading");
  }
  if (path.startsWith("/dashboard")) return t("ui.title.list");
  if (path === "/regional-dashboard/table") return t("ui.title.table");
  if (path === "/regional-dashboard/clinics") return t("ui.title.clinics");
  if (path.startsWith("/regional-dashboard")) return t("ui.title.map");
  if (path.startsWith("/assistant/")) return t("ui.title.conversation");
  if (path.startsWith("/assistant")) return t("ui.title.assistant");
  if (path === "/demo") return t("ui.title.chooser");
  if (path === "/login") return t("ui.title.login");
  return t("ui.title.landing");
}

/** `#app`, around every route. It stays mounted, so `data-enter` is set through the DOM: React would not set the same value again. */
export function Stage() {
  const location = useLocation();
  const app = useRef<HTMLDivElement>(null);
  const previous = useRef<string>(undefined);
  const [detailTitle, setDetailTitle] = useState<DetailTitle | null>(null);
  const { t } = useTranslation();

  useEffect(() => {
    document.title = resolveTitle(location.pathname, detailTitle, t);
  }, [detailTitle, location.pathname, t]);

  useLayoutEffect(() => {
    const from = previous.current;
    const enter = entrance(from, location.pathname);
    previous.current = location.pathname;
    if (enter === null) return;
    app.current?.setAttribute("data-enter", enter);
    // A new screen opens at its top (D698): the document and `<main>` both stay mounted. Not on the way back from an
    // alert: this effect runs after those of the page inside, which keeps the list's place.
    if (from !== undefined && enter !== "back") {
      window.scrollTo({ top: 0, behavior: "instant" });
      app.current?.querySelector("#main")?.scrollTo(0, 0);
    }
    // A new screen takes the focus, unless something in it already has it (D704). Not on first load.
    if (from !== undefined && !app.current?.contains(document.activeElement)) {
      app.current?.querySelector<HTMLElement>("#main")?.focus({ preventScroll: true });
    }
  }, [location]);

  return (
    <DetailTitleContext.Provider value={setDetailTitle}>
      <div id="app" ref={app}>
        <Outlet />
      </div>
    </DetailTitleContext.Provider>
  );
}
