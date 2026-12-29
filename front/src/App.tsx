import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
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

import { useAuth } from "@/auth/auth-context";
import { NotificationBell } from "@/components/NotificationBell";
import { NO_FILTER } from "@/components/alerts/Filters";
import { AppShell } from "@/components/shell/AppShell";
import { Bell } from "@/components/shell/Header";
import { Stage } from "@/components/shell/Stage";
import { type View } from "@/components/shell/ViewSwitch";
import { AgentProvider, useAgent } from "@/contexts/AgentContext";
import { DemoModeProvider } from "@/contexts/DemoModeContext";
import { LanguageProvider, useTranslation } from "@/contexts/LanguageContext";
import { DemoWorkspace } from "@/demo/DemoWorkspace";
import { useDemoRole } from "@/demo/session";
import { parseLevel, writeLevel } from "@/domain/levels";
import { useGo, watchHistory } from "@/lib/navigate";
import { AlertDetail } from "@/pages/AlertDetail";
import { AlertList, type ListMemory } from "@/pages/AlertList";
import { Assistant } from "@/pages/Assistant";
import { DemoStub } from "@/pages/DemoStub";
import { Landing } from "@/pages/Landing";
import { Login } from "@/pages/Login";
import { Regional, RegionalMapView, RegionalPlaceholder } from "@/pages/Regional";
import { RegionalTable } from "@/components/regional/Table";
import { RegionalDashboard } from "@/pages/RegionalDashboard";
import { RealWorkspace } from "@/workspace/RealWorkspace";
import { useWorkspace } from "@/workspace/WorkspaceContext";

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
      <Route path="/" element={<Landing />} />
      <Route path="/demo" element={<DemoStub />} />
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
        <Route
          path="/regional-dashboard"
          element={<Screen page={<Regional />} old={<RegionalDashboard />} />}
        >
          <Route index element={<RegionalMapView />} />
          <Route path="table" element={<RegionalTable />} />
          <Route path="clinics" element={<RegionalPlaceholder titleKey="ui.reg.clinics" />} />
        </Route>
      </Route>
      <Route path="*" element={<FallbackRedirect />} />
    </Route>,
  ),
);

export function App() {
  return <RouterProvider router={router} />;
}

/** Only on this branch: a test reaches the new pages with a signed-in session. T22b removes it. */
function isPreview() {
  try {
    return sessionStorage.getItem("keepinibsa.preview") === "1";
  } catch {
    return false;
  }
}

/** The inner screens, for a demo or a stored session. A demo wins. */
function SessionLayout() {
  const demo = useDemoRole();
  const { isLoading, user } = useAuth();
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
    return <Navigate to="/demo" replace />;
  }

  if (area === "delegate" || isPreview()) {
    return (
      <RealWorkspace area={area}>
        <WorkspaceShell />
      </RealWorkspace>
    );
  }

  return (
    <DemoModeProvider>
      <AgentProvider>
        <OldShell />
      </AgentProvider>
    </DemoModeProvider>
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

/** The shell around the old pages, which have no workspace: the old bell keeps the one poll. */
function OldShell() {
  const { t } = useTranslation();
  const { logout, user } = useAuth();
  const { selectedAgentId } = useAgent();
  const go = useGo();
  const regional = user?.role === "regional_manager";
  // As in the workspaces: sign out once these screens are gone. Signing out first would let their
  // guard send the visitor to /demo, not to the landing page.
  const leaving = useRef(false);
  const signOut = useRef(logout);
  signOut.current = logout;
  useEffect(
    () => () => {
      if (leaving.current) signOut.current();
    },
    [],
  );

  return (
    <AppShell
      role={regional ? "regional" : "delegate"}
      mode="real"
      label={t(regional ? "app.regional_dashboard" : "login.role_selector.delegate")}
      onExit={() => {
        leaving.current = true;
        go("/");
      }}
      bell={regional ? null : <NotificationBell agentId={selectedAgentId} />}
      // the old dialogs are fixed boxes: a named view would keep them under the header and the bar
      className="[view-transition-name:none]"
    >
      <div className="mx-auto max-w-[1440px] pb-6">
        <Outlet />
      </div>
    </AppShell>
  );
}

function Screen({ page, old }: { page: ReactNode; old: ReactNode }) {
  const demo = useDemoRole();
  return demo || isPreview() ? page : old;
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
