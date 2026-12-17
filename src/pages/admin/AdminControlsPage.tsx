import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { DataTable, PageHeader, TypeBadge, type DataTableColumn } from "@/components/layout";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AdminLayout } from "@/features/admin/AdminLayout";
import type { AdminControlsState, BlockedHostEntry } from "@/features/admin/types";
import { tauriInvoke } from "@/lib/tauri";

export function AdminControlsPage() {
  const qc = useQueryClient();
  const [error, setError] = React.useState<string | null>(null);
  const [isPending, setIsPending] = React.useState(false);
  const [hostnameInput, setHostnameInput] = React.useState("");
  const [defaultQuotaInput, setDefaultQuotaInput] = React.useState("50");

  const { data: state, isLoading } = useQuery({
    queryKey: ["admin", "controls"],
    queryFn: async () => {
      const res = await tauriInvoke<AdminControlsState>("admin_get_controls");
      setDefaultQuotaInput(String(res.defaultDailyQuota));
      return res;
    },
  });

  const updateControl = async (args: Record<string, unknown>) => {
    setError(null);
    setIsPending(true);
    try {
      await tauriInvoke("admin_update_controls", {
        action: args.action,
        enabled: args.enabled ?? null,
        defaultDailyQuota: args.defaultDailyQuota ?? null,
        hostname: args.hostname ?? null,
        hostHash: args.hostHash ?? null,
      });
      await qc.invalidateQueries({ queryKey: ["admin", "controls"] });
    } catch (err) {
      setError(typeof err === "string" ? err : "Update failed.");
    } finally {
      setIsPending(false);
    }
  };

  const blockedCols: DataTableColumn<BlockedHostEntry>[] = [
    { key: "hash", header: "Host hash prefix", render: (r) => <span className="font-mono text-xs">{r.hostHashPrefix}…</span> },
    { key: "createdAt", header: "Added", render: (r) => <span className="font-mono text-xs text-muted-foreground">{r.createdAt.slice(0, 10)}</span> },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      render: (r) => (
        <Button
          type="button"
          variant="destructive"
          size="icon-xs"
          disabled={isPending}
          onClick={() => void updateControl({ action: "remove_blocked_host", hostHash: r.hostHash })}
        >
          <Trash2 />
        </Button>
      ),
    },
  ];

  return (
    <AdminLayout>
      <div className="space-y-6">
        <PageHeader
          title="Controls"
          description="Global kill switch, hashed host blocklist, default quotas, and environment host allowlists."
        />

        {error ? (
          <div role="alert" className="rounded-lg border border-danger/35 bg-danger/8 px-3.5 py-2.5 text-sm text-danger">
            {error}
          </div>
        ) : null}

        {isLoading ? (
          <div className="grid gap-6 lg:grid-cols-2">
            <Skeleton className="h-36 rounded-2xl" />
            <Skeleton className="h-36 rounded-2xl" />
            <Skeleton className="h-56 rounded-2xl lg:col-span-2" />
          </div>
        ) : state ? (
          <div className="grid gap-6 lg:grid-cols-2">
            <section className="space-y-4 rounded-2xl border border-border bg-surface p-6 shadow-xs">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-semibold text-foreground">Global kill switch</h2>
                  <p className="text-xs text-muted-foreground">Immediately pause all database introspection requests.</p>
                </div>
                <TypeBadge
                  label={state.killSwitchEnabled ? "KILL SWITCH ON" : "ACTIVE"}
                  category={state.killSwitchEnabled ? "binary" : "identifier"}
                />
              </div>
              <Button
                type="button"
                variant={state.killSwitchEnabled ? "default" : "destructive"}
                disabled={isPending}
                onClick={() => void updateControl({ action: "set_kill_switch", enabled: !state.killSwitchEnabled })}
              >
                {state.killSwitchEnabled ? "Disable kill switch" : "Enable kill switch"}
              </Button>
            </section>

            <section className="space-y-4 rounded-2xl border border-border bg-surface p-6 shadow-xs">
              <div>
                <h2 className="text-base font-semibold text-foreground">Default daily quota</h2>
                <p className="text-xs text-muted-foreground">Default introspection runs per day for newly created users.</p>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void updateControl({ action: "set_default_quota", defaultDailyQuota: Number(defaultQuotaInput) || 50 });
                }}
                className="flex items-center gap-2.5"
              >
                <Input
                  type="number"
                  min={1}
                  max={10000}
                  value={defaultQuotaInput}
                  onChange={(e) => setDefaultQuotaInput(e.target.value)}
                  className="max-w-32 font-mono"
                />
                <Button type="submit" disabled={isPending}>Save quota</Button>
              </form>
            </section>

            <section className="space-y-4 rounded-2xl border border-border bg-surface p-6 shadow-xs lg:col-span-2">
              <div>
                <h2 className="text-base font-semibold text-foreground">Hashed host blocklist</h2>
                <p className="text-xs text-muted-foreground">Block specific database hostnames locally without storing plaintext hosts.</p>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void updateControl({ action: "add_blocked_host", hostname: hostnameInput }).then(() => setHostnameInput(""));
                }}
                className="flex flex-wrap items-end gap-2.5"
              >
                <div className="min-w-64 flex-1 space-y-1.5">
                  <Label htmlFor="block-host">Hostname</Label>
                  <Input
                    id="block-host"
                    placeholder="db.example.com"
                    value={hostnameInput}
                    onChange={(e) => setHostnameInput(e.target.value)}
                    required
                  />
                </div>
                <Button type="submit" disabled={isPending || !hostnameInput.trim()}>Block host</Button>
              </form>
              <DataTable columns={blockedCols} rows={state.blockedHosts} getRowKey={(r) => r.hostHash} emptyTitle="No blocked hosts" emptyDescription="Add a hostname above to block connections to it." />
            </section>
          </div>
        ) : null}
      </div>
    </AdminLayout>
  );
}
