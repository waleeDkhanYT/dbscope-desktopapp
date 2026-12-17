import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Ban, Check, Copy, Gauge, KeyRound, LogOut, Pencil, ShieldOff, Trash2, UserCheck } from "lucide-react";
import { DataTable, PageHeader, TypeBadge, type DataTableColumn } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AdminLayout } from "@/features/admin/AdminLayout";
import type { AdminControlsState, AdminUserRow, CreateUserResponse } from "@/features/admin/types";
import { useAuth } from "@/features/auth/auth-context";
import { tauriInvoke } from "@/lib/tauri";

type DestructiveKind = "suspend" | "delete" | "reset_password" | "reset_2fa";

export function AdminUsersPage() {
  const { session } = useAuth();
  const qc = useQueryClient();
  const [error, setError] = React.useState<string | null>(null);
  const [isPending, setIsPending] = React.useState(false);

  const [searchQuery, setSearchQuery] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState<"all" | "active" | "suspended">("all");

  const [createOpen, setCreateOpen] = React.useState(false);
  const [newName, setNewName] = React.useState("");
  const [newEmail, setNewEmail] = React.useState("");
  const [newQuota, setNewQuota] = React.useState("50");

  const [editTarget, setEditTarget] = React.useState<AdminUserRow | null>(null);
  const [editName, setEditName] = React.useState("");
  const [editQuota, setEditQuota] = React.useState("50");

  const [oneTimeSecret, setOneTimeSecret] = React.useState<{ email: string; password: string } | null>(null);
  const [copiedSecret, setCopiedSecret] = React.useState(false);

  const [pendingConfirm, setPendingConfirm] = React.useState<{ kind: DestructiveKind; user: AdminUserRow } | null>(null);
  const [confirmEmailInput, setConfirmEmailInput] = React.useState("");

  const [quotaTarget, setQuotaTarget] = React.useState<AdminUserRow | null>(null);
  const [quotaInput, setQuotaInput] = React.useState("50");

  const { data, isLoading } = useQuery({
    queryKey: ["admin", "users"],
    queryFn: async () => {
      const [users, controls] = await Promise.all([
        tauriInvoke<AdminUserRow[]>("admin_list_users"),
        tauriInvoke<AdminControlsState>("admin_get_controls"),
      ]);
      return { users, defaultQuota: controls.defaultDailyQuota };
    },
  });

  const users = data?.users ?? [];
  const defaultQuota = data?.defaultQuota ?? 50;

  const filteredUsers = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return users.filter((u) => {
      if (statusFilter === "active" && u.banned) return false;
      if (statusFilter === "suspended" && !u.banned) return false;
      if (!q) return true;
      return u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q);
    });
  }, [searchQuery, statusFilter, users]);

  const runAction = async (
    action: string,
    userId: string,
    extra?: { name?: string; dailyIntrospectionLimit?: number }
  ) => {
    setError(null);
    setIsPending(true);
    try {
      const res = await tauriInvoke<CreateUserResponse | null>("admin_user_action", {
        action,
        userId,
        name: extra?.name ?? null,
        dailyIntrospectionLimit: extra?.dailyIntrospectionLimit ?? null,
      });
      if (res?.tempPassword) {
        setOneTimeSecret({ email: res.email, password: res.tempPassword });
      }
      await qc.invalidateQueries({ queryKey: ["admin"] });
    } catch (err) {
      setError(typeof err === "string" ? err : "Action failed.");
    } finally {
      setIsPending(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsPending(true);
    try {
      const res = await tauriInvoke<CreateUserResponse>("admin_create_user", {
        name: newName,
        email: newEmail,
        dailyIntrospectionLimit: Number(newQuota) || defaultQuota,
      });
      setCreateOpen(false);
      setNewName("");
      setNewEmail("");
      setNewQuota(String(defaultQuota));
      setOneTimeSecret({ email: res.email, password: res.tempPassword });
      await qc.invalidateQueries({ queryKey: ["admin"] });
    } catch (err) {
      setError(typeof err === "string" ? err : "Failed to create user.");
    } finally {
      setIsPending(false);
    }
  };

  const columns: DataTableColumn<AdminUserRow>[] = [
    {
      key: "user",
      header: "User",
      render: (r) => (
        <div>
          <p className="font-medium text-foreground">{r.name}</p>
          <p className="font-mono text-xs text-muted-foreground">{r.email}</p>
        </div>
      ),
    },
    {
      key: "role",
      header: "Role",
      render: (r) => <TypeBadge label={r.role} category={r.role === "super_admin" ? "identifier" : "other"} />,
    },
    {
      key: "status",
      header: "Status",
      render: (r) => (
        <div className="flex flex-wrap gap-1">
          <TypeBadge label={r.banned ? "suspended" : "active"} category={r.banned ? "binary" : "identifier"} />
          {r.mustChangePassword ? <TypeBadge label="pw reset" category="boolean" /> : null}
          {r.twoFactorEnabled ? <TypeBadge label="2FA" category="text" /> : null}
        </div>
      ),
    },
    {
      key: "quota",
      header: "Quota/day",
      align: "right",
      render: (r) => <span className="font-mono text-xs">{r.dailyIntrospectionLimit}</span>,
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      render: (r) => {
        const isSelf = r.id === session?.user.id;
        return (
          <div className="flex justify-end gap-1">
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              title="Edit user"
              onClick={() => {
                setEditTarget(r);
                setEditName(r.name);
                setEditQuota(String(r.dailyIntrospectionLimit));
              }}
            >
              <Pencil />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              title="Set quota"
              onClick={() => {
                setQuotaTarget(r);
                setQuotaInput(String(r.dailyIntrospectionLimit));
              }}
            >
              <Gauge />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              title="Reset password"
              onClick={() => {
                setPendingConfirm({ kind: "reset_password", user: r });
                setConfirmEmailInput("");
              }}
            >
              <KeyRound />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              title="Reset 2FA"
              onClick={() => {
                setPendingConfirm({ kind: "reset_2fa", user: r });
                setConfirmEmailInput("");
              }}
            >
              <ShieldOff />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              title="Revoke sessions"
              onClick={() => void runAction("revoke_sessions", r.id)}
            >
              <LogOut />
            </Button>
            {!isSelf ? (
              r.banned ? (
                <Button type="button" variant="ghost" size="icon-xs" title="Unsuspend" onClick={() => void runAction("unsuspend", r.id)}>
                  <UserCheck />
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  title="Suspend"
                  onClick={() => {
                    setPendingConfirm({ kind: "suspend", user: r });
                    setConfirmEmailInput("");
                  }}
                >
                  <Ban />
                </Button>
              )
            ) : null}
            {!isSelf ? (
              <Button
                type="button"
                variant="destructive"
                size="icon-xs"
                title="Delete user"
                onClick={() => {
                  setPendingConfirm({ kind: "delete", user: r });
                  setConfirmEmailInput("");
                }}
              >
                <Trash2 />
              </Button>
            ) : null}
          </div>
        );
      },
    },
  ];

  return (
    <AdminLayout>
      <div className="space-y-6">
        <PageHeader
          title="Users"
          description="Manage user accounts, suspension status, daily quotas, and authentication resets."
          actions={
            <Button
              type="button"
              onClick={() => {
                setNewQuota(String(defaultQuota));
                setCreateOpen(true);
              }}
            >
              Create user
            </Button>
          }
        />

        {error ? (
          <div role="alert" className="rounded-lg border border-danger/35 bg-danger/8 px-3.5 py-2.5 text-sm text-danger">
            {error}
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-3">
          <Input
            placeholder="Search name or email..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="max-w-xs"
          />
          <div className="flex gap-1">
            {(["all", "active", "suspended"] as const).map((st) => (
              <Button key={st} type="button" size="sm" variant={statusFilter === st ? "default" : "outline"} onClick={() => setStatusFilter(st)}>
                {st[0]!.toUpperCase() + st.slice(1)}
              </Button>
            ))}
          </div>
        </div>

        <DataTable columns={columns} rows={filteredUsers} getRowKey={(r) => r.id} isLoading={isLoading} emptyTitle="No users" emptyDescription="No matching user accounts found." />

        <Dialog open={createOpen} onOpenChange={setCreateOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Create user</DialogTitle>
              <DialogDescription>A one-time temporary password will be generated.</DialogDescription>
            </DialogHeader>
            <form onSubmit={handleCreate} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="c-name">Name</Label>
                <Input id="c-name" value={newName} onChange={(e) => setNewName(e.target.value)} required />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="c-email">Email</Label>
                <Input id="c-email" type="email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} required />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="c-quota">Daily quota</Label>
                <Input id="c-quota" type="number" min={1} max={10000} value={newQuota} onChange={(e) => setNewQuota(e.target.value)} required />
              </div>
              <Button type="submit" disabled={isPending} className="w-full">
                {isPending ? "Creating..." : "Create account"}
              </Button>
            </form>
          </DialogContent>
        </Dialog>

        <Dialog open={Boolean(editTarget)} onOpenChange={(o) => !o && setEditTarget(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Edit user</DialogTitle>
            </DialogHeader>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!editTarget) return;
                void runAction("update", editTarget.id, {
                  name: editName,
                  dailyIntrospectionLimit: Number(editQuota) || 50,
                }).then(() => setEditTarget(null));
              }}
              className="space-y-4"
            >
              <div className="space-y-1.5">
                <Label htmlFor="e-name">Name</Label>
                <Input id="e-name" value={editName} onChange={(e) => setEditName(e.target.value)} required />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="e-quota">Daily quota</Label>
                <Input id="e-quota" type="number" min={1} max={10000} value={editQuota} onChange={(e) => setEditQuota(e.target.value)} required />
              </div>
              <Button type="submit" disabled={isPending} className="w-full">Save changes</Button>
            </form>
          </DialogContent>
        </Dialog>

        <Dialog open={Boolean(quotaTarget)} onOpenChange={(o) => !o && setQuotaTarget(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Set daily quota</DialogTitle>
              <DialogDescription>{quotaTarget?.email}</DialogDescription>
            </DialogHeader>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!quotaTarget) return;
                void runAction("set_quota", quotaTarget.id, {
                  dailyIntrospectionLimit: Number(quotaInput) || 50,
                }).then(() => setQuotaTarget(null));
              }}
              className="space-y-4"
            >
              <Input type="number" min={1} max={10000} value={quotaInput} onChange={(e) => setQuotaInput(e.target.value)} required />
              <Button type="submit" disabled={isPending} className="w-full">Update quota</Button>
            </form>
          </DialogContent>
        </Dialog>

        <Dialog open={Boolean(oneTimeSecret)} onOpenChange={(o) => !o && setOneTimeSecret(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Temporary password</DialogTitle>
              <DialogDescription>Copy this password now. It will not be shown again.</DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              <p className="font-mono text-xs text-muted-foreground">{oneTimeSecret?.email}</p>
              <div className="flex items-center justify-between rounded-lg border border-border bg-muted/50 px-3 py-2 font-mono text-sm">
                <span>{oneTimeSecret?.password}</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  onClick={() => {
                    if (!oneTimeSecret) return;
                    void navigator.clipboard.writeText(oneTimeSecret.password);
                    setCopiedSecret(true);
                    window.setTimeout(() => setCopiedSecret(false), 1800);
                  }}
                >
                  {copiedSecret ? <Check /> : <Copy />}
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>

        <Dialog open={Boolean(pendingConfirm)} onOpenChange={(o) => !o && setPendingConfirm(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Confirm {pendingConfirm?.kind.replace("_", " ")}</DialogTitle>
              <DialogDescription>
                Type <span className="font-mono text-foreground">{pendingConfirm?.user.email}</span> to confirm.
              </DialogDescription>
            </DialogHeader>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!pendingConfirm) return;
                void runAction(pendingConfirm.kind, pendingConfirm.user.id).then(() => setPendingConfirm(null));
              }}
              className="space-y-4"
            >
              <Input
                value={confirmEmailInput}
                onChange={(e) => setConfirmEmailInput(e.target.value)}
                placeholder={pendingConfirm?.user.email}
              />
              <Button
                type="submit"
                variant="destructive"
                disabled={isPending || confirmEmailInput.trim().toLowerCase() !== pendingConfirm?.user.email.toLowerCase()}
                className="w-full"
              >
                Confirm
              </Button>
            </form>
          </DialogContent>
        </Dialog>
      </div>
    </AdminLayout>
  );
}
