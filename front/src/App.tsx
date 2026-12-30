import { useLayoutEffect, useRef, type ReactNode } from "react";
import {
  createBrowserRouter,
  createRoutesFromElements,
  matchPath,
  Navigate,
  Outlet,
  Route,
  RouterProvider,
  useLocation,
} from "react-router-dom";

import { hasStoredSession, useAuth } from "@/auth/auth-context";
import { NO_FILTER } from "@/components/alerts/Filters";
import { AppShell } from "@/components/shell/AppShell";
import { Bell } from "@/components/shell/Header";
import { Stage } from "@/components/shell/Stage";
import { type View } from "@/components/shell/ViewSwitch";
import { LanguageProvider, useTranslation } from "@/contexts/LanguageContext";
import { DemoWorkspace } from "@/demo/DemoWorkspace";
import { demoRole, endDemo, historyDemo, markDemoHistory, startDemo, useDemoRole } from "@/demo/session";
import { parseLevel, writeLevel } from "@/domain/levels";
import { rememberEntry, watchHistory } from "@/lib/navigate";
import { AlertDetail } from "@/pages/AlertDetail";
import { AlertList, type ListMemory } from "@/pages/AlertList";
import { Assistant } from "@/pages/Assistant";
import { Landing } from "@/pages/Landing";
import { Login } from "@/pages/Login";
import { Regional, RegionalMapView } from "@/pages/Regional";
import { Clinics } from "@/components/regional/Clinics";
import { RegionalTable } from "@/components/regional/Table";
import { RealWorkspace } from "@/workspace/RealWorkspace";
import { useWorkspace } from "@/workspace/WorkspaceContext";

const hadEntry =
  typeof window !== "undefined" &&
  window.history.state !== null &&
  typeof window.history.state === "object" &&
  "idx" in window.history.state;

watchHistory();

const router = createBrowserRouter(
  createRoutesFromElements(
    <Route
      element={
        <LanguageProvider>
          <Stage />
        </LanguageProvider>
      }
    >
      <Route element={<Landing />}>
        <Route path="/" element={null} />
        <Route path="/demo" element={null} />
      </Route>
      <Route
        path="/login"
        element={
          <PublicOnlyRoute>
            <Login />
          </PublicOnlyRoute>
        }
      />
      <Route element={<SessionLayout />}>
        <Route path="/dashboard" element={<AlertList />} />
        <Route path="/dashboard/alerts/:alertId" element={<AlertDetail />} />
        <Route path="/assistant" element={<Assistant />} />
        <Route path="/assistant/:alertId" element={<Assistant />} />
        <Route path="/regional-dashboard" element={<Regional />}>
          <Route index element={<RegionalMapView />} />
          <Route path="table" element={<RegionalTable />} />
          <Route path="clinics" element={<Clinics />} />
        </Route>
      </Route>
      <Route path="*" element={<FallbackRedirect />} />
    </Route>,
  ),
);

const isInnerPath = (pathname: string) =>
  pathname === "/dashboard" ||
  pathname.startsWith("/dashboard/") ||
  pathname === "/assistant" ||
  pathname.startsWith("/assistant/") ||
  pathname === "/regional-dashboard" ||
  pathname.startsWith("/regional-dashboard/");

/** Back and Forward: an entry marked by the demo runs it again, any other belongs to the saved session. */
function syncDemoHistory(isPop: boolean, pathname: string) {
  if (isPop) {
    const mark = historyDemo();
    if (mark) startDemo(mark);
    else if (demoRole() && hasStoredSession()) endDemo();
  }
  const active = demoRole();
  if (active && isInnerPath(pathname)) markDemoHistory(active);
}

syncDemoHistory(hadEntry, router.state.location.pathname);

router.subscribe((state) => {
  rememberEntry();
  if (state.navigation.state === "idle") {
    syncDemoHistory(state.historyAction === "POP", state.location.pathname);
  }
});

export function App() {
  return <RouterProvider router={router} />;
}

/** The inner screens, for a demo or a stored session. A demo wins. */
function SessionLayout() {
  const demo = useDemoRole();
  const { isLoading, user, expired } = useAuth();
  const area = useLocation().pathname.startsWith("/regional") ? "regional" : "delegate";

  if (demo) {
    return (
      <DemoWorkspace area={area}>
        <WorkspaceShell />
      </DemoWorkspace>
    );
  }

  if (isLoading) {
    return <AuthLoading />;
  }

  if (!user) {
    return <Navigate to={expired ? "/login" : "/demo"} replace />;
  }

  // the server gives the regional figures to managers only
  if (area === "regional" && user.role !== "regional_manager") {
    return <Navigate to="/dashboard" replace />;
  }

  return (
    <RealWorkspace area={area}>
      <WorkspaceShell />
    </RealWorkspace>
  );
}

function WorkspaceShell() {
  const { t } = useTranslation();
  const { mode, role, org, alerts, state, delegateId, newDelegate, notices, leave } = useWorkspace();
  const regional = role === "regional";
  const delegate = delegateId === newDelegate?.id ? newDelegate : org.delegates.find((d) => d.id === delegateId);
  // What the list keeps while the other screens are open. This effect runs after those of the page
  // inside, so the list still reads the screen it comes from.
  const { pathname, search } = useLocation();
  const list = useRef<ListMemory>({ tab: "now", more: false, filter: NO_FILTER }).current;
  useLayoutEffect(() => {
    list.from = pathname;
    list.cur = matchPath("/dashboard/alerts/:alertId", pathname)?.params.alertId ?? list.cur;
  }, [list, pathname]);

  const query = state === "ready" ? writeLevel(parseLevel(search, org, alerts)) : search.replace(/^\?/, "");
  const suffix = query ? `?${query}` : "";
  const views: View[] = regional
    ? [
        { id: "map", to: `/regional-dashboard${suffix}`, label: t("ui.reg.map") },
        { id: "table", to: `/regional-dashboard/table${suffix}`, label: t("ui.reg.table") },
        { id: "clinics", to: `/regional-dashboard/clinics${suffix}`, label: t("ui.reg.clinics") },
      ]
    : [];

  return (
    <AppShell
      role={role}
      mode={mode}
      label={regional ? t("app.regional_dashboard") : (delegate?.name ?? "")}
      onExit={leave}
      bell={regional ? null : <Bell unread={notices.filter((n) => n.unread).length} />}
      views={views}
      className={
        pathname === "/dashboard"
          ? "dash"
          : pathname.startsWith("/dashboard/alerts/")
            ? "detv"
            : pathname === "/regional-dashboard" && state !== "error"
              ? "regv"
              : pathname.startsWith("/regional-dashboard/") && state !== "error"
                ? "rgt"
                : undefined
      }
    >
      <Outlet context={list} />
    </AppShell>
  );
}

function PublicOnlyRoute({ children }: { children: ReactNode }) {
  const { isLoading, user } = useAuth();

  if (isLoading) {
    return <AuthLoading />;
  }

  if (user) {
    return <Navigate to={getDefaultRoute(user.role)} replace />;
  }

  return children;
}

function FallbackRedirect() {
  const demo = useDemoRole();
  const { isLoading, user } = useAuth();

  if (demo) {
    return <Navigate to={demo === "regional" ? "/regional-dashboard" : "/dashboard"} replace />;
  }

  if (isLoading) {
    return <AuthLoading />;
  }

  return <Navigate to={user ? getDefaultRoute(user.role) : "/"} replace />;
}

function getDefaultRoute(role: string) {
  return role === "regional_manager" ? "/regional-dashboard" : "/dashboard";
}

function AuthLoading() {
  const { t } = useTranslation();
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 text-sm text-muted-foreground">
      {t("login.entering")}
    </div>
  );
}
