import { useQuery } from "@tanstack/react-query";
import { DataTable, EngineBadge, PageHeader, TypeBadge, type DataTableColumn } from "@/components/layout";
import { Skeleton } from "@/components/ui/skeleton";
import { AdminLayout } from "@/features/admin/AdminLayout";
import type {
  UsageErrorBreakdown,
  UsageRecentEvent,
  UsageSummary,
  UsageUserCount,
} from "@/features/admin/types";
import { formatCount, formatDurationMs } from "@/lib/format";
import { tauriInvoke } from "@/lib/tauri";

export function AdminUsagePage() {
  const { data: summary, isLoading } = useQuery({
    queryKey: ["admin", "usage"],
    queryFn: () => tauriInvoke<UsageSummary>("admin_get_usage_summary"),
  });

  const maxDayTotal = summary ? Math.max(1, ...summary.daily.map((d) => d.total)) : 1;

  const errorCols: DataTableColumn<UsageErrorBreakdown>[] = [
    { key: "code", header: "Error code", render: (r) => <TypeBadge label={r.errorCode} category="binary" /> },
    { key: "count", header: "Count", align: "right", render: (r) => <span className="font-mono text-xs">{formatCount(r.count)}</span> },
  ];

  const userCols: DataTableColumn<UsageUserCount>[] = [
    { key: "email", header: "User", render: (r) => <span className="font-mono text-xs">{r.email}</span> },
    { key: "total", header: "Total", align: "right", render: (r) => <span className="font-mono text-xs">{formatCount(r.total)}</span> },
    { key: "success", header: "Success", align: "right", render: (r) => <span className="font-mono text-xs">{formatCount(r.success)}</span> },
    { key: "error", header: "Errors", align: "right", render: (r) => <span className="font-mono text-xs text-muted-foreground">{formatCount(r.error)}</span> },
  ];

  const recentCols: DataTableColumn<UsageRecentEvent>[] = [
    { key: "time", header: "Timestamp", render: (r) => <span className="font-mono text-xs text-muted-foreground">{r.createdAt.slice(0, 16).replace("T", " ")} UTC</span> },
    { key: "user", header: "User", render: (r) => <span className="font-mono text-xs">{r.userEmail}</span> },
    { key: "engine", header: "Engine", render: (r) => <EngineBadge engine={r.engine === "pg" ? "postgres" : "mongo"} /> },
    { key: "hostHash", header: "Host hash", render: (r) => <span className="font-mono text-xs text-muted-foreground">{r.hostHashPrefix}…</span> },
    { key: "status", header: "Status", render: (r) => <TypeBadge label={r.errorCode ?? r.status} category={r.status === "success" ? "identifier" : "binary"} /> },
    { key: "duration", header: "Duration", align: "right", render: (r) => <span className="font-mono text-xs">{formatDurationMs(r.durationMs)}</span> },
    { key: "objects", header: "Objects", align: "right", render: (r) => <span className="font-mono text-xs">{formatCount(r.objectCount)}</span> },
  ];

  return (
    <AdminLayout>
      <div className="space-y-6">
        <PageHeader
          title="Usage (last 14 days)"
          description="Metadata-only introspection metrics. Target URIs, hostnames, and schema contents are never recorded."
        />

        {isLoading || !summary ? (
          <Skeleton className="h-64 w-full rounded-xl" />
        ) : (
          <>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <div className="rounded-xl border border-border bg-surface p-5 shadow-xs">
                <p className="text-xs font-medium text-muted-foreground">Total runs</p>
                <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-foreground">{formatCount(summary.totalRuns)}</p>
              </div>
              <div className="rounded-xl border border-border bg-surface p-5 shadow-xs">
                <p className="text-xs font-medium text-muted-foreground">Success</p>
                <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-foreground">{formatCount(summary.successRuns)}</p>
              </div>
              <div className="rounded-xl border border-border bg-surface p-5 shadow-xs">
                <p className="text-xs font-medium text-muted-foreground">Errors</p>
                <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-foreground">{formatCount(summary.errorRuns)}</p>
              </div>
              <div className="rounded-xl border border-border bg-surface p-5 shadow-xs">
                <p className="text-xs font-medium text-muted-foreground">Engine split</p>
                <p className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-foreground">
                  PG {summary.engineSplit.pg} / MDB {summary.engineSplit.mongo}
                </p>
              </div>
            </div>

            <section className="rounded-xl border border-border bg-surface p-5 shadow-xs">
              <h2 className="text-xs font-semibold text-foreground">Introspections per day</h2>
              {summary.daily.length === 0 ? (
                <p className="mt-3 text-xs text-muted-foreground">No introspection events recorded in the last 14 days.</p>
              ) : (
                <div className="mt-3 overflow-x-auto">
                  <svg role="img" aria-label="Daily introspection counts" viewBox={`0 0 ${Math.max(320, summary.daily.length * 44)} 140`} className="h-36 w-full">
                    {summary.daily.map((day, idx) => {
                      const barHeight = Math.max(4, Math.round((day.total / maxDayTotal) * 96));
                      const x = idx * 44 + 8;
                      const y = 108 - barHeight;
                      return (
                        <g key={day.date}>
                          <rect x={x} y={y} width={28} height={barHeight} rx={2} fill="var(--accent)" />
                          <text x={x + 14} y={y - 4} textAnchor="middle" fontSize="10" fill="var(--muted-foreground)" fontFamily="var(--font-mono)">
                            {day.total}
                          </text>
                          <text x={x + 14} y={128} textAnchor="middle" fontSize="9" fill="var(--muted-foreground)" fontFamily="var(--font-mono)">
                            {day.date.slice(5)}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                </div>
              )}
            </section>

            <div className="grid gap-4 md:grid-cols-2">
              <section className="space-y-2">
                <h2 className="text-xs font-semibold text-foreground">Per-user runs</h2>
                <DataTable columns={userCols} rows={summary.perUser} getRowKey={(r) => r.userId} emptyTitle="No user activity" emptyDescription="No runs recorded." />
              </section>
              <section className="space-y-2">
                <h2 className="text-xs font-semibold text-foreground">Error breakdown</h2>
                <DataTable columns={errorCols} rows={summary.errorCodes} getRowKey={(r) => r.errorCode} emptyTitle="No errors" emptyDescription="No error codes recorded in the last 14 days." />
              </section>
            </div>

            <section className="space-y-2">
              <h2 className="text-xs font-semibold text-foreground">Recent events (hash prefix only)</h2>
              <DataTable columns={recentCols} rows={summary.recentEvents} getRowKey={(r) => r.id} emptyTitle="No recent events" emptyDescription="Introspection metadata events will appear here." />
            </section>
          </>
        )}
      </div>
    </AdminLayout>
  );
}
