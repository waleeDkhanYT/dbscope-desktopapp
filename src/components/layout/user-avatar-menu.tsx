import * as React from "react";
import { Link, useNavigate } from "react-router-dom";
import { Check, Database, LogOut, Monitor, Moon, Shield, Sun } from "lucide-react";
import type { ThemePreference } from "@/components/layout/theme-toggle";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { applyThemeClass, readStoredTheme, writeStoredTheme } from "@/lib/theme";
import { cn } from "@/lib/utils";

function getInitials(name?: string | null, email?: string): string {
  const source = (name ?? "").trim();
  if (source.length > 0) {
    const parts = source.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
    }
    return source.slice(0, 2).toUpperCase();
  }
  return (email ?? "U").slice(0, 2).toUpperCase();
}

export interface UserAvatarMenuProps {
  name?: string | null;
  email: string;
  role?: string | null;
  initialTheme?: ThemePreference;
  onSignOut: () => Promise<void> | void;
}

export function UserAvatarMenu({
  name,
  email,
  role,
  initialTheme,
  onSignOut,
}: UserAvatarMenuProps) {
  const navigate = useNavigate();
  const [theme, setTheme] = React.useState<ThemePreference>(
    () => initialTheme ?? readStoredTheme()
  );
  const [signingOut, setSigningOut] = React.useState(false);

  const initials = React.useMemo(() => getInitials(name, email), [name, email]);

  const handleSelectTheme = React.useCallback((next: ThemePreference) => {
    setTheme(next);
    applyThemeClass(next);
    writeStoredTheme(next);
  }, []);

  const handleSignOut = React.useCallback(async () => {
    setSigningOut(true);
    try {
      await onSignOut();
    } finally {
      setSigningOut(false);
      navigate("/login", { replace: true });
    }
  }, [navigate, onSignOut]);

  const roleLabel = role === "super_admin" ? "Super Admin" : "User";

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`Account menu for ${name || email}`}
        title={`${name || email} (${roleLabel})`}
        className="flex size-9 cursor-pointer items-center justify-center rounded-full border border-border bg-accent/15 font-mono text-xs font-semibold text-accent ring-1 ring-accent/20 transition-all hover:bg-accent/25 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        {initials}
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" sideOffset={8} className="w-64 p-1.5">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="px-2.5 py-2">
            <div className="flex items-center gap-2.5">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent/15 font-mono text-xs font-semibold text-accent">
                {initials}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-foreground">
                  {name || "Account"}
                </p>
                <p className="truncate font-mono text-xs font-normal text-muted-foreground">
                  {email}
                </p>
                <span className="mt-1 inline-flex items-center rounded border border-border bg-muted px-1.5 py-0.5 text-[10px] font-medium text-foreground">
                  {roleLabel}
                </span>
              </div>
            </div>
          </DropdownMenuLabel>
        </DropdownMenuGroup>

        <DropdownMenuSeparator />

        <DropdownMenuGroup>
          <DropdownMenuItem render={<Link to="/inspector" />} className="cursor-pointer px-2.5 py-2">
            <Database className="size-4" aria-hidden="true" />
            <span>Database Inspector</span>
          </DropdownMenuItem>
          {role === "super_admin" ? (
            <DropdownMenuItem render={<Link to="/admin" />} className="cursor-pointer px-2.5 py-2">
              <Shield className="size-4" aria-hidden="true" />
              <span>Admin Console</span>
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuGroup>

        <DropdownMenuSeparator />

        <DropdownMenuGroup>
          <DropdownMenuLabel className="px-2.5 py-1 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
            Appearance
          </DropdownMenuLabel>
          <div className="grid grid-cols-3 gap-1 px-1.5 py-1">
            {(
              [
                { value: "light", label: "Light", icon: Sun },
                { value: "dark", label: "Dark", icon: Moon },
                { value: "system", label: "Auto", icon: Monitor },
              ] as const
            ).map((opt) => {
              const Icon = opt.icon;
              const active = theme === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => handleSelectTheme(opt.value)}
                  className={cn(
                    "flex cursor-pointer items-center justify-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none",
                    active
                      ? "bg-accent text-accent-foreground shadow-xs"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground"
                  )}
                >
                  <Icon className="size-3.5" aria-hidden="true" />
                  <span>{opt.label}</span>
                  {active ? <Check className="sr-only" /> : null}
                </button>
              );
            })}
          </div>
        </DropdownMenuGroup>

        <DropdownMenuSeparator />

        <DropdownMenuItem
          variant="destructive"
          disabled={signingOut}
          onClick={() => void handleSignOut()}
          className="cursor-pointer px-2.5 py-2"
        >
          <LogOut className="size-4" aria-hidden="true" />
          <span>{signingOut ? "Signing out..." : "Sign out"}</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
