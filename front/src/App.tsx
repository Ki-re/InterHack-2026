import { useRef, type ReactNode } from "react";
import {
  createBrowserRouter,
  createRoutesFromElements,
  Navigate,
  Outlet,
  Route,
  RouterProvider,
  useLocation,
} from "react-router-dom";

import { useAuth } from "@/auth/auth-context";
import { AppLayout } from "@/components/layout/AppLayout";
import { Stage } from "@/components/shell/Stage";
import { AgentProvider } from "@/contexts/AgentContext";
import { DemoModeProvider } from "@/contexts/DemoModeContext";
import { LanguageProvider, useTranslation } from "@/contexts/LanguageContext";
import { DemoWorkspace } from "@/demo/DemoWorkspace";
import { useDemoRole } from "@/demo/session";
import { watchHistory } from "@/lib/navigate";
import { Dashboard } from "@/pages/Dashboard";
import { DemoStub, ScreenStub } from "@/pages/DemoStub";
import { Landing } from "@/pages/Landing";
import { Login } from "@/pages/Login";
import { RegionalDashboard } from "@/pages/RegionalDashboard";
import { RealWorkspace } from "@/workspace/RealWorkspace";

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
        <Route path="/dashboard" element={<Screen area="delegate" old={<Dashboard />} />} />
        <Route path="/regional-dashboard" element={<Screen area="regional" old={<RegionalDashboard />} />} />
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
  // Signing out from these screens goes to /login, also while this guard still sees the old path.
  const signedIn = useRef(false);

  if (demo) {
    return (
      <DemoWorkspace area={area}>
        <Outlet />
      </DemoWorkspace>
    );
  }

  if (isLoading) {
    return <AuthLoading />;
  }

  if (!user) {
    return <Navigate to={signedIn.current ? "/login" : "/demo"} replace />;
  }
  signedIn.current = true;

  if (isPreview()) {
    return (
      <RealWorkspace area={area}>
        <Outlet />
      </RealWorkspace>
    );
  }

  return (
    <DemoModeProvider>
      <AgentProvider>
        <AppLayout />
      </AgentProvider>
    </DemoModeProvider>
  );
}

function Screen({ area, old }: { area: "delegate" | "regional"; old: ReactNode }) {
  const demo = useDemoRole();
  return demo || isPreview() ? <ScreenStub area={area} /> : old;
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
