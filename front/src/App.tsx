import type { ReactNode } from "react";
import { createBrowserRouter, createRoutesFromElements, Navigate, Route, RouterProvider } from "react-router-dom";

import { useAuth } from "@/auth/auth-context";
import { AppLayout } from "@/components/layout/AppLayout";
import { Stage } from "@/components/shell/Stage";
import { AgentProvider } from "@/contexts/AgentContext";
import { DemoModeProvider } from "@/contexts/DemoModeContext";
import { LanguageProvider, useTranslation } from "@/contexts/LanguageContext";
import { watchHistory } from "@/lib/navigate";
import { Dashboard } from "@/pages/Dashboard";
import { Landing } from "@/pages/Landing";
import { Login } from "@/pages/Login";
import { RegionalDashboard } from "@/pages/RegionalDashboard";

watchHistory();

const router = createBrowserRouter(
  createRoutesFromElements(
    <Route
      element={
        <LanguageProvider>
          <DemoModeProvider>
            <AgentProvider>
              <Stage />
            </AgentProvider>
          </DemoModeProvider>
        </LanguageProvider>
      }
    >
      <Route path="/" element={<Landing />} />
      <Route
        path="/login"
        element={
          <PublicOnlyRoute>
            <Login />
          </PublicOnlyRoute>
        }
      />
      <Route
        element={
          <ProtectedRoute>
            <AppLayout />
          </ProtectedRoute>
        }
      >
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/regional-dashboard" element={<RegionalDashboard />} />
      </Route>
      <Route path="*" element={<FallbackRedirect />} />
    </Route>,
  ),
);

export function App() {
  return <RouterProvider router={router} />;
}

function ProtectedRoute({ children }: { children: ReactNode }) {
  const { isLoading, user } = useAuth();

  if (isLoading) {
    return <AuthLoading />;
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return children;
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
  const { isLoading, user } = useAuth();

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
