import * as React from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import {
  BarChart3,
  Database,
  LayoutDashboard,
  ScrollText,
  ShieldCheck,
  SlidersHorizontal,
  Users,
} from "lucide-react";
import { AppShell, SplashScreen, UserAvatarMenu } from "@/components/layout";
import { useAuth } from "@/features/auth/auth-context";
import { resolveAuthFlowStep } from "@/features/auth/flow";
import { cn } from "@/lib/utils";

const ADMIN_NAV_ITEMS = [
  { href: "/admin", label: "Overview", icon: LayoutDashboard },
  { href: "/admin/users", label: "Users", icon: Users },
  { href: "/admin/usage", label: "Usage", icon: BarChart3 },
  { href: "/admin/audit", label: "Audit log", icon: ScrollText },
  { href: "/admin/controls", label: "Controls", icon: SlidersHorizontal },
  { href: "/admin/security", label: "Own security", icon: ShieldCheck },
] as const;

function AdminSidebarNav() {
  const { pathname } = useLocation();

  return (
    <nav aria-label="Admin navigation" className="flex h-full flex-col p-4">
      <p className="px-3 pb-2.5 text-xs font-semibold tracking-wider text-muted-foreground uppercase">
        Administration
      </p>
      <div className="space-y-1">
        {ADMIN_NAV_ITEMS.map((item) => {
          const isActive = pathname === item.href;
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              to={item.href}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none",
                isActive ? "bg-accent/12 text-accent" : "text-muted-foreground hover:bg-muted hover:text-foreground"
              )}
            >
              <Icon className="size-4 shrink-0" aria-hidden="true" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </div>

      <div className="mt-auto border-t border-border pt-4">
        <Link
          to="/inspector"
          className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          <Database className="size-4 shrink-0" aria-hidden="true" />
          <span>Open Inspector →</span>
        </Link>
      </div>
    </nav>
  );
}

export function AdminLayout({ children }: { children: React.ReactNode }) {
  const { session, hasTwoFactorChallenge, isLoading, signOut } = useAuth();

  if (isLoading) {
    return <SplashScreen message="Loading admin console..." />;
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

  if (session.user.role !== "super_admin") {
    return <Navigate to="/inspector" replace />;
  }

  return (
    <AppShell
      sidebar={<AdminSidebarNav />}
      userMenu={
        <UserAvatarMenu
          name={session.user.name}
          email={session.user.email}
          role={session.user.role}
          onSignOut={signOut}
        />
      }
    >
      {children}
    </AppShell>
  );
}
