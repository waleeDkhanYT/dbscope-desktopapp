import * as React from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  applyThemeClass,
  readStoredTheme,
  writeStoredTheme,
  type ThemePreference,
} from "@/lib/theme";

export type { ThemePreference };

export function ThemeToggle({
  initialTheme,
}: {
  initialTheme?: ThemePreference;
}) {
  const [theme, setTheme] = React.useState<ThemePreference>(
    () => initialTheme ?? readStoredTheme()
  );

  const cycleTheme = React.useCallback(() => {
    const nextTheme: ThemePreference =
      theme === "system" ? "light" : theme === "light" ? "dark" : "system";
    setTheme(nextTheme);
    applyThemeClass(nextTheme);
    writeStoredTheme(nextTheme);
  }, [theme]);

  const label =
    theme === "light"
      ? "Theme: Light (switch to Dark)"
      : theme === "dark"
        ? "Theme: Dark (switch to System)"
        : "Theme: System (switch to Light)";

  return (
    <Button
      type="button"
      variant="outline"
      size="icon-sm"
      onClick={cycleTheme}
      aria-label={label}
      title={label}
    >
      {theme === "light" ? (
        <Sun aria-hidden="true" />
      ) : theme === "dark" ? (
        <Moon aria-hidden="true" />
      ) : (
        <Monitor aria-hidden="true" />
      )}
    </Button>
  );
}
