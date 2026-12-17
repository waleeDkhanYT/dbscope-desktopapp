import * as React from "react";
import { Link } from "react-router-dom";
import { BrandLogo } from "@/components/layout/brand-logo";
import { MobileSidebarTrigger } from "@/components/layout/mobile-sidebar-trigger";
import { ThemeToggle, type ThemePreference } from "@/components/layout/theme-toggle";
import { cn } from "@/lib/utils";

export interface AppShellProps {
  children: React.ReactNode;
  sidebar?: React.ReactNode;
  userMenu?: React.ReactNode;
  initialTheme?: ThemePreference;
  className?: string;
}

export function AppShell({
  children,
  sidebar,
  userMenu,
  initialTheme,
  className,
}: AppShellProps) {
  return (
    <div className="flex min-h-screen max-w-full flex-col overflow-x-hidden bg-background text-foreground">
      <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between border-b border-border bg-surface/95 px-4 backdrop-blur-sm md:px-6">
        <div className="flex items-center gap-3">
          {sidebar ? <MobileSidebarTrigger sidebar={sidebar} /> : null}
          <Link
            to="/"
            className="rounded-lg px-1 py-1 transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            <BrandLogo size="md" />
          </Link>
        </div>
        <div className="flex items-center gap-2.5">
          {userMenu ?? <ThemeToggle initialTheme={initialTheme} />}
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        {sidebar ? (
          <aside
            aria-label="Sidebar"
            className="hidden w-64 shrink-0 border-r border-border bg-surface md:sticky md:top-14 md:block md:h-[calc(100vh-3.5rem)] md:overflow-y-auto"
          >
            {sidebar}
          </aside>
        ) : null}
        <main className={cn("min-w-0 flex-1 p-5 md:p-8", className)}>
          {children}
        </main>
      </div>
    </div>
  );
}
