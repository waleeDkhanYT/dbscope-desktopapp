import * as React from "react";
import { HashRouter, Navigate, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/sonner";
import { SplashScreen } from "@/components/layout";
import { AuthProvider, useAuth } from "@/features/auth/auth-context";
import { applyThemeClass, readStoredTheme } from "@/lib/theme";
import { InspectorPage } from "@/pages/InspectorPage";
import { LoginPage } from "@/pages/LoginPage";
import { ReadOnlySetupPage } from "@/pages/ReadOnlySetupPage";
import { SetupSecurityPage } from "@/pages/SetupSecurityPage";
import { TwoFactorPage } from "@/pages/TwoFactorPage";
import { AdminAuditPage } from "@/pages/admin/AdminAuditPage";
import { AdminControlsPage } from "@/pages/admin/AdminControlsPage";
import { AdminOverviewPage } from "@/pages/admin/AdminOverviewPage";
import { AdminSecurityPage } from "@/pages/admin/AdminSecurityPage";
import { AdminUsagePage } from "@/pages/admin/AdminUsagePage";
import { AdminUsersPage } from "@/pages/admin/AdminUsersPage";

function RootRedirect() {
  const { session, isLoading } = useAuth();
  if (isLoading) return <SplashScreen message="Connecting to workspace..." />;
  return <Navigate to={session ? "/inspector" : "/login"} replace />;
}

function AppRoutes() {
  const { isLoading, isSigningOut } = useAuth();

  if (isSigningOut) {
    return <SplashScreen message="Signing out..." />;
  }
  if (isLoading) {
    return <SplashScreen message="Connecting to workspace..." />;
  }

  return (
    <HashRouter>
      <Routes>
        <Route path="/" element={<RootRedirect />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/two-factor" element={<TwoFactorPage />} />
        <Route path="/setup-security" element={<SetupSecurityPage />} />
        <Route path="/inspector" element={<InspectorPage />} />
        <Route path="/read-only-setup" element={<ReadOnlySetupPage />} />
        <Route path="/admin" element={<AdminOverviewPage />} />
        <Route path="/admin/users" element={<AdminUsersPage />} />
        <Route path="/admin/usage" element={<AdminUsagePage />} />
        <Route path="/admin/audit" element={<AdminAuditPage />} />
        <Route path="/admin/controls" element={<AdminControlsPage />} />
        <Route path="/admin/security" element={<AdminSecurityPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </HashRouter>
  );
}

export function App() {
  const [queryClient] = React.useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 0,
            gcTime: 0,
            retry: false,
            refetchOnWindowFocus: false,
          },
        },
      })
  );

  React.useEffect(() => {
    applyThemeClass(readStoredTheme());
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <AppRoutes />
        <Toaster />
      </AuthProvider>
    </QueryClientProvider>
  );
}

export default App;
