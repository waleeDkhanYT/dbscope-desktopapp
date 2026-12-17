import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { LogOut } from "lucide-react";
import { DataTable, PageHeader, TypeBadge, type DataTableColumn } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-input";
import { AdminLayout } from "@/features/admin/AdminLayout";
import type { ActiveSessionRow } from "@/features/admin/types";
import { useAuth } from "@/features/auth/auth-context";
import { changePasswordSchema } from "@/features/auth/schemas";
import { tauriInvoke } from "@/lib/tauri";

export function AdminSecurityPage() {
  const { session, changePassword, disableTwoFactor } = useAuth();
  const qc = useQueryClient();
  const [currentPassword, setCurrentPassword] = React.useState("");
  const [newPassword, setNewPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [statusMsg, setStatusMsg] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [isPending, setIsPending] = React.useState(false);

  const { data: sessions = [], isLoading: sessionsLoading } = useQuery({
    queryKey: ["admin", "own-sessions"],
    queryFn: () => tauriInvoke<ActiveSessionRow[]>("admin_list_own_sessions"),
  });

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setStatusMsg(null);
    const parsed = changePasswordSchema.safeParse({ currentPassword, newPassword, confirmPassword });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check password fields.");
      return;
    }
    setIsPending(true);
    try {
      await changePassword(parsed.data.currentPassword, parsed.data.newPassword);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setStatusMsg("Password updated and other sessions revoked.");
      await qc.invalidateQueries({ queryKey: ["admin", "own-sessions"] });
    } catch (err) {
      setError(typeof err === "string" ? err : "Unable to update password.");
    } finally {
      setIsPending(false);
    }
  };

  const sessionCols: DataTableColumn<ActiveSessionRow>[] = [
    {
      key: "device",
      header: "Device",
      render: (r) => (
        <div className="flex items-center gap-2">
          <span className="text-sm font-medium">{r.deviceName}</span>
          {r.isCurrent ? <TypeBadge label="current" category="identifier" /> : null}
        </div>
      ),
    },
    { key: "created", header: "Created", render: (r) => <span className="font-mono text-xs text-muted-foreground">{r.createdAt.slice(0, 16).replace("T", " ")} UTC</span> },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      render: (r) =>
        r.isCurrent ? null : (
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            onClick={() =>
              void tauriInvoke("admin_revoke_session", { sessionId: r.id }).then(() =>
                qc.invalidateQueries({ queryKey: ["admin", "own-sessions"] })
              )
            }
          >
            <LogOut />
          </Button>
        ),
    },
  ];

  return (
    <AdminLayout>
      <div className="space-y-6">
        <PageHeader
          title="Own security"
          description="Manage your administrator password, two-factor status, and active sessions."
        />

        {error ? (
          <div role="alert" className="rounded-lg border border-danger/35 bg-danger/8 px-3.5 py-2.5 text-sm text-danger">
            {error}
          </div>
        ) : null}
        {statusMsg ? (
          <div role="status" className="rounded-lg border border-accent/35 bg-accent/8 px-3.5 py-2.5 text-sm text-foreground">
            {statusMsg}
          </div>
        ) : null}

        <div className="grid gap-6 lg:grid-cols-2">
          <section className="space-y-4 rounded-2xl border border-border bg-surface p-6 shadow-xs">
            <h2 className="text-base font-semibold text-foreground">Change password</h2>
            <form onSubmit={handlePasswordChange} className="space-y-3">
              <div className="space-y-1">
                <Label htmlFor="adm-cur">Current password</Label>
                <PasswordInput id="adm-cur" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} required />
              </div>
              <div className="space-y-1">
                <Label htmlFor="adm-new">New password</Label>
                <PasswordInput id="adm-new" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required />
              </div>
              <div className="space-y-1">
                <Label htmlFor="adm-conf">Confirm password</Label>
                <PasswordInput id="adm-conf" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} required />
              </div>
              <Button type="submit" disabled={isPending}>Update password</Button>
            </form>
          </section>

          <section className="space-y-4 rounded-2xl border border-border bg-surface p-6 shadow-xs">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-foreground">Two-factor authentication</h2>
                <p className="text-xs text-muted-foreground">{session?.user.email}</p>
              </div>
              <TypeBadge
                label={session?.user.twoFactorEnabled ? "ENABLED" : "DISABLED"}
                category={session?.user.twoFactorEnabled ? "identifier" : "other"}
              />
            </div>
            {session?.user.twoFactorEnabled ? (
              <Button type="button" variant="destructive" size="sm" onClick={() => void disableTwoFactor()}>
                Disable 2FA
              </Button>
            ) : null}
          </section>
        </div>

        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-foreground">Active sessions</h2>
          <DataTable columns={sessionCols} rows={sessions} getRowKey={(r) => r.id} isLoading={sessionsLoading} emptyTitle="No active sessions" emptyDescription="Sign in to create a session." />
        </section>
      </div>
    </AdminLayout>
  );
}
