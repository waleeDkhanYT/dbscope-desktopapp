import * as React from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { AppShell, BrandLogo } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/features/auth/auth-context";
import { resolveAuthFlowStep } from "@/features/auth/flow";
import { backupCodeSchema, totpCodeSchema } from "@/features/auth/schemas";

export function TwoFactorPage() {
  const navigate = useNavigate();
  const { session, hasTwoFactorChallenge, verifyTwoFactor, signOut } = useAuth();
  const [mode, setMode] = React.useState<"totp" | "backup">("totp");
  const [code, setCode] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [isPending, setIsPending] = React.useState(false);

  if (session) {
    const next = resolveAuthFlowStep({
      isAuthenticated: true,
      hasTwoFactorChallenge,
      banned: session.user.banned,
      mustChangePassword: session.user.mustChangePassword,
      twoFactorEnabled: session.user.twoFactorEnabled,
      email: session.user.email,
      role: session.user.role,
    });
    return <Navigate to={next.redirectTo} replace />;
  }

  if (!hasTwoFactorChallenge) {
    return <Navigate to="/login" replace />;
  }

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    const parsed =
      mode === "totp"
        ? totpCodeSchema.safeParse({ code })
        : backupCodeSchema.safeParse({ code });

    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Invalid verification code.");
      return;
    }

    setIsPending(true);
    try {
      const res = await verifyTwoFactor(
        parsed.data.code,
        mode === "totp" ? "totp" : "backup_code"
      );
      setCode("");
      const nextStep = resolveAuthFlowStep({
        isAuthenticated: true,
        hasTwoFactorChallenge: false,
        banned: res.user.banned,
        mustChangePassword: res.user.mustChangePassword,
        twoFactorEnabled: res.user.twoFactorEnabled,
        email: res.user.email,
        role: res.user.role,
      });
      navigate(nextStep.redirectTo, { replace: true });
    } catch (err) {
      setCode("");
      setError(typeof err === "string" && err.length > 0 ? err : "Invalid verification code.");
    } finally {
      setIsPending(false);
    }
  };

  return (
    <AppShell className="p-0 md:p-0">
      <div className="flex min-h-[calc(100vh-3.5rem)] items-center justify-center px-4 py-12">
        <div className="w-full max-w-md space-y-6 rounded-2xl border border-border bg-surface p-8 shadow-sm">
          <BrandLogo size="md" subtitle="Two-factor verification" />

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <div className="space-y-1">
              <h1 className="text-base font-semibold tracking-tight text-foreground">
                Two-factor verification
              </h1>
              <p className="text-sm text-muted-foreground">
                {mode === "totp"
                  ? "Enter the 6-digit code from your authenticator app."
                  : "Enter one of your single-use backup codes."}
              </p>
            </div>

            {error ? (
              <div
                role="alert"
                aria-live="polite"
                className="rounded-[4px] border border-danger/40 bg-surface px-3 py-2 text-sm text-danger"
              >
                {error}
              </div>
            ) : null}

            <div className="space-y-1.5">
              <Label htmlFor="two-factor-code">
                {mode === "totp" ? "Authentication code" : "Backup code"}
              </Label>
              <Input
                id="two-factor-code"
                name="code"
                type="text"
                inputMode={mode === "totp" ? "numeric" : "text"}
                autoComplete="one-time-code"
                required
                disabled={isPending}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder={mode === "totp" ? "000000" : "xxxxx-xxxxx"}
                className="font-mono tracking-wider"
              />
            </div>

            <Button type="submit" disabled={isPending} className="w-full">
              {isPending ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
              <span>{isPending ? "Verifying..." : "Verify"}</span>
            </Button>

            <div className="flex items-center justify-between pt-1 text-xs">
              <button
                type="button"
                disabled={isPending}
                onClick={() => {
                  setMode(mode === "totp" ? "backup" : "totp");
                  setCode("");
                  setError(null);
                }}
                className="cursor-pointer text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
              >
                {mode === "totp" ? "Use a backup code instead" : "Use authenticator app"}
              </button>

              <button
                type="button"
                disabled={isPending}
                onClick={() => {
                  void signOut().then(() => navigate("/login", { replace: true }));
                }}
                className="cursor-pointer text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
              >
                Back to sign in
              </button>
            </div>
          </form>
        </div>
      </div>
    </AppShell>
  );
}
