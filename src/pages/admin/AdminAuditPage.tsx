import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { DataTable, PageHeader, TypeBadge, type DataTableColumn } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AdminLayout } from "@/features/admin/AdminLayout";
import type { AdminAuditEntry, AdminAuditPage } from "@/features/admin/types";
import { formatCount } from "@/lib/format";
import { tauriInvoke } from "@/lib/tauri";

export function AdminAuditPage() {
  const [q, setQ] = React.useState("");
  const [category, setCategory] = React.useState("");
  const [engine, setEngine] = React.useState("");
  const [status, setStatus] = React.useState("");
  const [from, setFrom] = React.useState("");
  const [to, setTo] = React.useState("");

  const { data: auditPage, isLoading } = useQuery({
    queryKey: ["admin", "audit", q, category, engine, status, from, to],
    queryFn: () =>
      tauriInvoke<AdminAuditPage>("admin_list_audit_logs", {
        filters: {
          q: q || null,
          category: category || null,
          engine: engine || null,
          status: status || null,
          from: from || null,
          to: to || null,
        },
      }),
  });

  const cols: DataTableColumn<AdminAuditEntry>[] = [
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
    {
      key: "meta",
      header: "Metadata",
      render: (r) => <span className="font-mono text-xs text-muted-foreground">{JSON.stringify(r.metadata)}</span>,
    },
  ];

  return (
    <AdminLayout>
      <div className="space-y-6">
        <PageHeader
          title="Audit log"
          description="Append-only security and activity log recording authentication, introspection, and administration events."
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-border bg-surface p-5 shadow-xs">
            <p className="text-xs font-medium text-muted-foreground">Matched events</p>
            <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-foreground">
              {formatCount(auditPage?.entries.length ?? 0)}
            </p>
          </div>
          <div className="rounded-xl border border-border bg-surface p-5 shadow-xs">
            <p className="text-xs font-medium text-muted-foreground">Login failures</p>
            <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-foreground">
              {formatCount(auditPage?.loginFailuresCount ?? 0)}
            </p>
          </div>
          <div className="rounded-xl border border-border bg-surface p-5 shadow-xs">
            <p className="text-xs font-medium text-muted-foreground">Login lockouts</p>
            <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-foreground">
              {formatCount(auditPage?.loginLockoutsCount ?? 0)}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-border bg-surface p-4 shadow-xs">
          <Input placeholder="Search actor or action..." value={q} onChange={(e) => setQ(e.target.value)} className="w-56" />
          <select value={category} onChange={(e) => setCategory(e.target.value)} className="h-10 rounded-lg border border-input bg-surface px-3 text-sm">
            <option value="">All categories</option>
            <option value="auth">Auth</option>
            <option value="inspector">Inspector</option>
            <option value="admin">Admin</option>
          </select>
          <select value={engine} onChange={(e) => setEngine(e.target.value)} className="h-10 rounded-lg border border-input bg-surface px-3 text-sm">
            <option value="">All engines</option>
            <option value="postgres">PostgreSQL</option>
            <option value="mongo">MongoDB</option>
          </select>
          <select value={status} onChange={(e) => setStatus(e.target.value)} className="h-10 rounded-lg border border-input bg-surface px-3 text-sm">
            <option value="">All statuses</option>
            <option value="success">Success</option>
            <option value="failed">Failed</option>
          </select>
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-40" />
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-40" />
          {(q || category || engine || status || from || to) ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setQ("");
                setCategory("");
                setEngine("");
                setStatus("");
                setFrom("");
                setTo("");
              }}
            >
              Reset
            </Button>
          ) : null}
        </div>

        <DataTable
          columns={cols}
          rows={auditPage?.entries ?? []}
          getRowKey={(r) => r.id}
          isLoading={isLoading}
          emptyTitle="No matching events"
          emptyDescription="Adjust filters or perform actions to generate audit entries."
        />
      </div>
    </AdminLayout>
  );
}
