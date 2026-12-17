import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { DataTable, EngineBadge, PageHeader, TypeBadge, type DataTableColumn } from "@/components/layout";
import { Skeleton } from "@/components/ui/skeleton";
import { AdminLayout } from "@/features/admin/AdminLayout";
import type {
  AdminAuditEntry,
  AdminAuditPage,
  AdminControlsState,
  AdminUserRow,
  UsageRecentEvent,
  UsageSummary,
} from "@/features/admin/types";
import { formatCount, formatDurationMs } from "@/lib/format";
import { tauriInvoke } from "@/lib/tauri";

export function AdminOverviewPage() {
  const query = useQuery({
    queryKey: ["admin", "overview"],
    queryFn: async () => {
      const [users, usage, audit, controls] = await Promise.all([
        tauriInvoke<AdminUserRow[]>("admin_list_users"),
        tauriInvoke<UsageSummary>("admin_get_usage_summary"),
        tauriInvoke<AdminAuditPage>("admin_list_audit_logs", { filters: null }),
        tauriInvoke<AdminControlsState>("admin_get_controls"),
      ]);
      return { users, usage, audit, controls };
    },
  });

  const auditCols: DataTableColumn<AdminAuditEntry>[] = [
    {
      key: "time",
      header: "Timestamp",
      render: (r) => <span className="font-mono text-xs text-muted-foreground">{r.createdAt.slice(0, 16).replace("T", " ")} UTC</span>,
    },
    {
      key: "actor",
      header: "Actor",
      render: (r) => <span className="font-mono text-xs">{r.actorEmail ?? "system"}</span>,
    },
    {
      key: "action",
      header: "Action",
      render: (r) => <TypeBadge label={r.action} category="other" />,
    },
  ];

  const eventCols: DataTableColumn<UsageRecentEvent>[] = [
    {
      key: "time",
      header: "Timestamp",
      render: (r) => <span className="font-mono text-xs text-muted-foreground">{r.createdAt.slice(0, 16).replace("T", " ")} UTC</span>,
    },
    {
      key: "engine",
      header: "Engine",
      render: (r) => <EngineBadge engine={r.engine === "pg" ? "postgres" : "mongo"} />,
    },
    {
      key: "host",
      header: "Host hash",
      render: (r) => <span className="font-mono text-xs text-muted-foreground">{r.hostHashPrefix}…</span>,
    },
    {
      key: "status",
      header: "Status",
      render: (r) => <TypeBadge label={r.errorCode ?? r.status} category={r.status === "success" ? "identifier" : "binary"} />,
    },
    {
      key: "duration",
      header: "Duration",
      align: "right",
      render: (r) => <span className="font-mono text-xs">{formatDurationMs(r.durationMs)}</span>,
    },
  ];

  const data = query.data;
  const activeUsers = data ? data.users.filter((u) => !u.banned).length : 0;
  const suspendedUsers = data ? data.users.length - activeUsers : 0;
  const pendingSetupUsers = data ? data.users.filter((u) => u.mustChangePassword || !u.twoFactorEnabled).length : 0;

  return (
    <AdminLayout>
      <div className="space-y-6">
        <PageHeader
          title="Admin overview"
          description="Operational summary for users, security controls, and metadata-only usage telemetry."
          actions={
            <Link
              to="/admin/users"
              className="inline-flex h-9 items-center rounded-lg bg-accent px-4 text-sm font-medium text-accent-foreground shadow-xs transition-colors hover:bg-accent/90"
            >
              Manage users
            </Link>
          }
        />

        {query.isLoading || !data ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Skeleton className="h-28 rounded-xl" />
            <Skeleton className="h-28 rounded-xl" />
            <Skeleton className="h-28 rounded-xl" />
            <Skeleton className="h-28 rounded-xl" />
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl border border-border bg-surface p-5 shadow-xs">
                <p className="text-xs font-medium text-muted-foreground">Users</p>
                <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-foreground">{formatCount(data.users.length)}</p>
                <p className="mt-1.5 font-mono text-xs text-muted-foreground">
                  {activeUsers} active · {suspendedUsers} suspended · {pendingSetupUsers} pending setup
                </p>
              </div>
              <div className="rounded-xl border border-border bg-surface p-5 shadow-xs">
                <p className="text-xs font-medium text-muted-foreground">Introspections (14d)</p>
                <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-foreground">{formatCount(data.usage.totalRuns)}</p>
                <p className="mt-1.5 font-mono text-xs text-muted-foreground">
                  {data.usage.successRuns} ok · {data.usage.errorRuns} err · PG {data.usage.engineSplit.pg} / MDB {data.usage.engineSplit.mongo}
                </p>
              </div>
              <div className="rounded-xl border border-border bg-surface p-5 shadow-xs">
                <p className="text-xs font-medium text-muted-foreground">Auth security</p>
                <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-foreground">{formatCount(data.audit.loginFailuresCount)}</p>
                <p className="mt-1.5 font-mono text-xs text-muted-foreground">
                  login failures · {formatCount(data.audit.loginLockoutsCount)} lockouts
                </p>
              </div>
              <div className="rounded-xl border border-border bg-surface p-5 shadow-xs">
                <p className="text-xs font-medium text-muted-foreground">System controls</p>
                <div className="mt-2 flex items-center gap-2">
                  <TypeBadge
                    label={data.controls.killSwitchEnabled ? "KILL SWITCH ON" : "ACTIVE"}
                    category={data.controls.killSwitchEnabled ? "binary" : "identifier"}
                  />
                </div>
                <p className="mt-2 font-mono text-xs text-muted-foreground">
                  {data.controls.blockedHosts.length} blocked hosts · default quota {data.controls.defaultDailyQuota}/day
                </p>
              </div>
            </div>

            <div className="grid gap-6 lg:grid-cols-2">
              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-foreground">Recent audit events</h2>
                  <Link to="/admin/audit" className="text-xs font-medium text-accent underline-offset-4 hover:underline">
                    View all →
                  </Link>
                </div>
                <DataTable
                  columns={auditCols}
                  rows={data.audit.entries.slice(0, 8)}
                  getRowKey={(r) => r.id}
                  emptyTitle="No audit events"
                  emptyDescription="Admin and authentication events will appear here."
                />
              </section>

              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-foreground">Recent introspection runs (hash prefix only)</h2>
                  <Link to="/admin/usage" className="text-xs font-medium text-accent underline-offset-4 hover:underline">
                    View usage →
                  </Link>
                </div>
                <DataTable
                  columns={eventCols}
                  rows={data.usage.recentEvents.slice(0, 8)}
                  getRowKey={(r) => r.id}
                  emptyTitle="No introspection runs"
                  emptyDescription="Metadata-only run events will appear here."
                />
              </section>
            </div>
          </>
        )}
      </div>
    </AdminLayout>
  );
}
