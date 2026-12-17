import * as React from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { Check, Copy, Download } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { AppShell, BrandLogo } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-input";
import { useAuth } from "@/features/auth/auth-context";
import { resolveAuthFlowStep } from "@/features/auth/flow";
import { changePasswordSchema, totpCodeSchema } from "@/features/auth/schemas";
import { saveTextFileNative } from "@/lib/tauri";

type SetupPhase = "change_password" | "start_totp" | "verify_totp" | "save_backup_codes";

function extractTotpSecret(totpUri: string): string {
  try {
    return new URL(totpUri).searchParams.get("secret") ?? "";
  } catch {
    return "";
  }
}

export function SetupSecurityPage() {
  const navigate = useNavigate();
  const { session, isLoading, changePassword, enableTwoFactor, confirmTwoFactor } = useAuth();

  const [phase, setPhase] = React.useState<SetupPhase>("change_password");
  const [error, setError] = React.useState<string | null>(null);
  const [isPending, setIsPending] = React.useState(false);

  const [currentPassword, setCurrentPassword] = React.useState("");
  const [newPassword, setNewPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");

  const [enablePassword, setEnablePassword] = React.useState("");
  const [totpUri, setTotpUri] = React.useState("");
  const [totpCode, setTotpCode] = React.useState("");
  const [backupCodes, setBackupCodes] = React.useState<string[]>([]);
  const [savedConfirmed, setSavedConfirmed] = React.useState(false);
  const [copiedCodes, setCopiedCodes] = React.useState(false);

  React.useEffect(() => {
    if (session?.user && !session.user.mustChangePassword && phase === "change_password") {
      setPhase("start_totp");
    }
  }, [phase, session?.user]);

  if (isLoading) return null;
  if (!session) return <Navigate to="/login" replace />;

  const flow = resolveAuthFlowStep({
    isAuthenticated: true,
    hasTwoFactorChallenge: false,
    banned: session.user.banned,
    mustChangePassword: session.user.mustChangePassword,
    twoFactorEnabled: session.user.twoFactorEnabled,
    email: session.user.email,
    role: session.user.role,
  });

  if (flow.redirectTo !== "/setup-security" && phase !== "save_backup_codes") {
    return <Navigate to={flow.redirectTo} replace />;
  }

  const handleChangePassword = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    const parsed = changePasswordSchema.safeParse({
      currentPassword,
      newPassword,
      confirmPassword,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check your password inputs.");
      return;
    }

    setIsPending(true);
    try {
      await changePassword(parsed.data.currentPassword, parsed.data.newPassword);
      setCurrentPassword("");
      setConfirmPassword("");
      const res = await enableTwoFactor(parsed.data.newPassword);
      setNewPassword("");
      setTotpUri(res.totpURI);
      setBackupCodes(res.backupCodes);
      setPhase("verify_totp");
    } catch (err) {
      setError(typeof err === "string" ? err : "Unable to update password.");
    } finally {
      setIsPending(false);
    }
  };

  const handleStartTotp = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setIsPending(true);
    try {
      const res = await enableTwoFactor(enablePassword);
      setEnablePassword("");
      setTotpUri(res.totpURI);
      setBackupCodes(res.backupCodes);
      setPhase("verify_totp");
    } catch (err) {
      setError(typeof err === "string" ? err : "Unable to initialize 2FA.");
    } finally {
      setIsPending(false);
    }
  };

  const handleVerifyTotp = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    const parsed = totpCodeSchema.safeParse({ code: totpCode });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Enter the 6-digit code.");
      return;
    }
    setIsPending(true);
    try {
      await confirmTwoFactor(parsed.data.code);
      setTotpCode("");
      setPhase("save_backup_codes");
    } catch (err) {
      setError(typeof err === "string" ? err : "Invalid 6-digit authenticator code.");
    } finally {
      setIsPending(false);
    }
  };

  const secret = extractTotpSecret(totpUri);

  return (
    <AppShell className="p-0 md:p-0">
      <div className="flex min-h-[calc(100vh-3.5rem)] items-center justify-center px-4 py-12">
        <div className="w-full max-w-md space-y-6 rounded-2xl border border-border bg-surface p-8 shadow-sm">
          <BrandLogo size="md" subtitle="Security onboarding" />

          {error ? (
            <div role="alert" className="rounded-lg border border-danger/35 bg-danger/8 px-3.5 py-2.5 text-sm text-danger">
              {error}
            </div>
          ) : null}

          {phase === "change_password" ? (
            <form onSubmit={handleChangePassword} className="space-y-4">
              <div className="space-y-1">
                <h1 className="text-base font-semibold text-foreground">Step 1: Set your password</h1>
                <p className="text-sm text-muted-foreground">Replace your temporary password (12+ characters).</p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cur-pw">Current password</Label>
                <PasswordInput id="cur-pw" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} required />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="new-pw">New password</Label>
                <PasswordInput id="new-pw" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="conf-pw">Confirm password</Label>
                <PasswordInput id="conf-pw" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} required />
              </div>
              <Button type="submit" disabled={isPending} className="w-full">
                {isPending ? "Updating..." : "Update password & continue"}
              </Button>
            </form>
          ) : phase === "start_totp" ? (
            <form onSubmit={handleStartTotp} className="space-y-4">
              <div className="space-y-1">
                <h1 className="text-base font-semibold text-foreground">Step 2: Enable two-factor auth</h1>
                <p className="text-sm text-muted-foreground">Confirm your password to generate an authenticator QR code.</p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="en-pw">Password</Label>
                <PasswordInput id="en-pw" value={enablePassword} onChange={(e) => setEnablePassword(e.target.value)} required />
              </div>
              <Button type="submit" disabled={isPending} className="w-full">
                {isPending ? "Generating..." : "Generate QR code"}
              </Button>
            </form>
          ) : phase === "verify_totp" ? (
            <form onSubmit={handleVerifyTotp} className="space-y-4">
              <div className="space-y-1">
                <h1 className="text-base font-semibold text-foreground">Scan authenticator QR</h1>
                <p className="text-sm text-muted-foreground">Scan with your authenticator app, then enter the 6-digit code.</p>
              </div>
              <div className="flex justify-center rounded-xl border border-border bg-white p-4">
                <QRCodeSVG value={totpUri} size={168} />
              </div>
              {secret ? (
                <p className="break-all rounded-lg border border-border bg-muted/40 p-2 text-center font-mono text-xs text-muted-foreground">
                  Manual secret: <span className="text-foreground">{secret}</span>
                </p>
              ) : null}
              <div className="space-y-1.5">
                <Label htmlFor="totp-code">6-digit code</Label>
                <Input
                  id="totp-code"
                  inputMode="numeric"
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value)}
                  placeholder="000000"
                  className="font-mono tracking-wider"
                />
              </div>
              <Button type="submit" disabled={isPending} className="w-full">
                {isPending ? "Verifying..." : "Verify & enable 2FA"}
              </Button>
            </form>
          ) : (
            <div className="space-y-4">
              <div className="space-y-1">
                <h1 className="text-base font-semibold text-foreground">Save your backup codes</h1>
                <p className="text-sm text-muted-foreground">Store these single-use recovery codes somewhere safe.</p>
              </div>
              <div className="grid grid-cols-2 gap-2 rounded-xl border border-border bg-muted/40 p-3 font-mono text-xs">
                {backupCodes.map((c) => (
                  <div key={c} className="rounded bg-surface px-2 py-1 text-center text-foreground">
                    {c}
                  </div>
                ))}
              </div>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="flex-1"
                  onClick={() => {
                    void navigator.clipboard.writeText(backupCodes.join("\n"));
                    setCopiedCodes(true);
                    window.setTimeout(() => setCopiedCodes(false), 1800);
                  }}
                >
                  {copiedCodes ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                  <span>{copiedCodes ? "Copied" : "Copy"}</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="flex-1"
                  onClick={() => void saveTextFileNative("dbscope-backup-codes.txt", backupCodes.join("\n"))}
                >
                  <Download className="size-3.5" />
                  <span>Save .txt</span>
                </Button>
              </div>
              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                <Checkbox checked={savedConfirmed} onCheckedChange={(v) => setSavedConfirmed(Boolean(v))} />
                <span>I have saved these backup codes</span>
              </label>
              <Button
                type="button"
                disabled={!savedConfirmed}
                className="w-full"
                onClick={() => navigate(session.user.role === "super_admin" ? "/admin" : "/inspector", { replace: true })}
              >
                Continue to dbscope
              </Button>
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
