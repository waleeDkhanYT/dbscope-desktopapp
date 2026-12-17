import { Loader2 } from "lucide-react";
import { BrandLogo } from "@/components/layout/brand-logo";

export function SplashScreen({
  message = "Loading workspace...",
}: {
  message?: string;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-background px-6 text-foreground"
    >
      <div className="flex flex-col items-center gap-5">
        <BrandLogo size="lg" subtitle="Read-only database inspector" />
        <div className="flex items-center gap-2.5 rounded-full border border-border bg-surface px-4 py-2 shadow-xs">
          <Loader2 className="size-4 animate-spin text-accent" aria-hidden="true" />
          <span className="font-mono text-xs text-muted-foreground">{message}</span>
        </div>
      </div>
    </div>
  );
}
