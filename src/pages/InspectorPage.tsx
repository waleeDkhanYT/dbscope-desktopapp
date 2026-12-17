import { Navigate } from "react-router-dom";
import { AppShell, SplashScreen, UserAvatarMenu } from "@/components/layout";
import { useAuth } from "@/features/auth/auth-context";
import { resolveAuthFlowStep } from "@/features/auth/flow";
import { InspectorWorkspace } from "@/features/inspector/components/inspector-workspace";

export function InspectorPage() {
  const { session, hasTwoFactorChallenge, isLoading, signOut } = useAuth();

  if (isLoading) {
    return <SplashScreen message="Loading inspector..." />;
  }

  if (!session) {
    return <Navigate to={hasTwoFactorChallenge ? "/two-factor" : "/login"} replace />;
  }

  const flow = resolveAuthFlowStep({
    isAuthenticated: true,
    hasTwoFactorChallenge,
    banned: session.user.banned,
    mustChangePassword: session.user.mustChangePassword,
    twoFactorEnabled: session.user.twoFactorEnabled,
    email: session.user.email,
    role: session.user.role,
  });

  if (flow.step !== "ready") {
    return <Navigate to={flow.redirectTo} replace />;
  }

  return (
    <AppShell
      className="p-0 md:p-0"
      userMenu={
        <UserAvatarMenu
          name={session.user.name}
          email={session.user.email}
          role={session.user.role}
          onSignOut={signOut}
        />
      }
    >
      <InspectorWorkspace />
    </AppShell>
  );
}
