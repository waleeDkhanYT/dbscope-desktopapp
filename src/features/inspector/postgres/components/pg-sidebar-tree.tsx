"use client";

import * as React from "react";
import { ChevronDown, ChevronRight, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import type { PgSnapshot, PgTable } from "@/features/inspector/postgres/types";
import { cn } from "@/lib/utils";

export type PgSelection =
  | { kind: "overview" }
  | { kind: "erd" }
  | { kind: "table"; tableId: string };

interface TreeEntry {
  id: string;
  schema: string;
  label: string;
  badge: string;
  selection: PgSelection;
}

const MANAGED_SCHEMAS = new Set([
  "auth",
  "storage",
  "realtime",
  "supabase_functions",
  "supabase_migrations",
  "extensions",
  "vault",
  "pgsodium",
  "pgsodium_masks",
  "graphql",
  "graphql_public",
  "net",
  "pgbouncer",
  "cron",
]);

function kindShortLabel(kind: PgTable["kind"]): string {
  switch (kind) {
    case "table":
      return "tbl";
    case "view":
      return "view";
    case "materialized_view":
      return "mat";
    case "partitioned_table":
      return "part";
  }
}

export function PgSidebarTree({
  snapshot,
  selection,
  onSelect,
}: {
  snapshot: PgSnapshot;
  selection: PgSelection;
  onSelect: (next: PgSelection) => void;
}) {
  const [filter, setFilter] = React.useState("");
  const [showManaged, setShowManaged] = React.useState(false);
  const [collapsedSchemas, setCollapsedSchemas] = React.useState<Set<string>>(
    () => new Set()
  );

  const normalizedFilter = filter.trim().toLowerCase();

  const groupedSchemas = React.useMemo(() => {
    const schemaNames = Array.from(
      new Set([
        ...snapshot.schemas.map((s) => s.name),
        ...snapshot.tables.map((t) => t.schema),
      ])
    ).sort((a, b) => {
      if (a === "public") return -1;
      if (b === "public") return 1;
      return a.localeCompare(b);
    });

    return schemaNames.map((schemaName) => {
      const tables = snapshot.tables.filter(
        (t) =>
          t.schema === schemaName &&
          (!normalizedFilter ||
            t.name.toLowerCase().includes(normalizedFilter) ||
            `${t.schema}.${t.name}`.toLowerCase().includes(normalizedFilter))
      );
      const enums = snapshot.enums.filter(
        (e) =>
          e.schema === schemaName &&
          (!normalizedFilter || e.name.toLowerCase().includes(normalizedFilter))
      );
      return {
        schemaName,
        isManaged: MANAGED_SCHEMAS.has(schemaName),
        tables,
        enums,
      };
    });
  }, [normalizedFilter, snapshot.enums, snapshot.schemas, snapshot.tables]);

  const userSchemas = React.useMemo(
    () => groupedSchemas.filter((g) => !g.isManaged),
    [groupedSchemas]
  );
  const managedSchemas = React.useMemo(
    () => groupedSchemas.filter((g) => g.isManaged),
    [groupedSchemas]
  );
  const managedExpanded = showManaged || normalizedFilter.length > 0;

  const flatEntries = React.useMemo<TreeEntry[]>(() => {
    const items: TreeEntry[] = [
      {
        id: "__overview__",
        schema: "",
        label: "Schema overview",
        badge: `${snapshot.tables.length}`,
        selection: { kind: "overview" },
      },
      {
        id: "__erd__",
        schema: "",
        label: "Entity diagram (ERD)",
        badge: `${snapshot.relations.length} fk`,
        selection: { kind: "erd" },
      },
    ];
    for (const group of groupedSchemas) {
      if (collapsedSchemas.has(group.schemaName)) continue;
      for (const t of group.tables) {
        const tableId = `${t.schema}.${t.name}`;
        items.push({
          id: tableId,
          schema: group.schemaName,
          label: t.name,
          badge: kindShortLabel(t.kind),
          selection: { kind: "table", tableId },
        });
      }
    }
    return items;
  }, [
    collapsedSchemas,
    groupedSchemas,
    snapshot.relations.length,
    snapshot.tables.length,
  ]);

  const toggleSchema = React.useCallback((schemaName: string) => {
    setCollapsedSchemas((prev) => {
      const next = new Set(prev);
      if (next.has(schemaName)) {
        next.delete(schemaName);
      } else {
        next.add(schemaName);
      }
      return next;
    });
  }, []);

  const handleKeyDown = React.useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      event.preventDefault();
      const currentId =
        selection.kind === "overview"
          ? "__overview__"
          : selection.kind === "erd"
            ? "__erd__"
            : selection.tableId;
      const idx = flatEntries.findIndex((e) => e.id === currentId);
      const delta = event.key === "ArrowDown" ? 1 : -1;
      const nextIdx = Math.max(
        0,
        Math.min(flatEntries.length - 1, (idx === -1 ? 0 : idx) + delta)
      );
      const target = flatEntries.at(nextIdx);
      if (target) {
        onSelect(target.selection);
      }
    },
    [flatEntries, onSelect, selection]
  );

  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-border p-2.5">
        <div className="relative">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-2 left-2.5 size-3.5 text-muted-foreground"
          />
          <Input
            type="search"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter tables..."
            aria-label="Filter PostgreSQL tables"
            className="h-7 pl-8 text-xs"
          />
        </div>
      </div>

      <div
        role="tree"
        aria-label="PostgreSQL schema tree"
        tabIndex={0}
        onKeyDown={handleKeyDown}
        className="flex-1 overflow-y-auto p-2 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        <div className="mb-2 space-y-0.5">
          <button
            type="button"
            role="treeitem"
            aria-selected={selection.kind === "overview"}
            onClick={() => onSelect({ kind: "overview" })}
            className={cn(
              "flex w-full cursor-pointer items-center justify-between rounded-[4px] px-2 py-1 text-left text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none",
              selection.kind === "overview"
                ? "bg-accent/15 text-accent"
                : "text-foreground hover:bg-muted"
            )}
          >
            <span>Schema overview</span>
            <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
              {snapshot.tables.length}
            </span>
          </button>

          <button
            type="button"
            role="treeitem"
            aria-selected={selection.kind === "erd"}
            onClick={() => onSelect({ kind: "erd" })}
            className={cn(
              "flex w-full cursor-pointer items-center justify-between rounded-[4px] px-2 py-1 text-left text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none",
              selection.kind === "erd"
                ? "bg-accent/15 text-accent"
                : "text-foreground hover:bg-muted"
            )}
          >
            <span>Entity diagram (ERD)</span>
            <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
              {snapshot.relations.length} fk
            </span>
          </button>
        </div>

        {userSchemas.map((group) => {
          const isCollapsed = collapsedSchemas.has(group.schemaName);
          return (
            <div key={group.schemaName} className="mb-2">
              <button
                type="button"
                aria-expanded={!isCollapsed}
                onClick={() => toggleSchema(group.schemaName)}
                className="flex w-full cursor-pointer items-center gap-1 rounded-[4px] px-1.5 py-1 text-left font-mono text-xs font-semibold text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                {isCollapsed ? (
                  <ChevronRight className="size-3.5 shrink-0" aria-hidden="true" />
                ) : (
                  <ChevronDown className="size-3.5 shrink-0" aria-hidden="true" />
                )}
                <span className="truncate">{group.schemaName}</span>
                <span className="ml-auto text-[11px] font-normal tabular-nums">
                  {group.tables.length}
                </span>
              </button>

              {!isCollapsed ? (
                <div role="group" className="mt-0.5 space-y-0.5 pl-3">
                  {group.tables.map((t) => {
                    const tableId = `${t.schema}.${t.name}`;
                    const isSelected =
                      selection.kind === "table" &&
                      selection.tableId === tableId;
                    return (
                      <button
                        key={tableId}
                        type="button"
                        role="treeitem"
                        aria-selected={isSelected}
                        onClick={() => onSelect({ kind: "table", tableId })}
                        className={cn(
                          "flex w-full cursor-pointer items-center justify-between gap-2 rounded-[4px] px-2 py-1 text-left font-mono text-xs transition-colors focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none",
                          isSelected
                            ? "bg-accent/15 font-medium text-accent"
                            : "text-foreground hover:bg-muted"
                        )}
                      >
                        <span className="truncate">{t.name}</span>
                        <span className="shrink-0 text-[10px] uppercase text-muted-foreground">
                          {kindShortLabel(t.kind)}
                        </span>
                      </button>
                    );
                  })}

                  {group.enums.map((en) => (
                    <div
                      key={`${en.schema}.${en.name}`}
                      className="flex items-center justify-between gap-2 px-2 py-0.5 font-mono text-[11px] text-muted-foreground"
                    >
                      <span className="truncate">{en.name}</span>
                      <span className="shrink-0 text-[10px] uppercase">
                        enum
                      </span>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          );
        })}

        {managedSchemas.length > 0 ? (
          <div className="mt-3 border-t border-border pt-2.5">
            <button
              type="button"
              aria-expanded={managedExpanded}
              onClick={() => setShowManaged((prev) => !prev)}
              className="flex w-full cursor-pointer items-center gap-1 rounded-[4px] px-1.5 py-1 text-left text-[11px] font-semibold tracking-wide text-muted-foreground uppercase hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              {managedExpanded ? (
                <ChevronDown className="size-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <ChevronRight className="size-3.5 shrink-0" aria-hidden="true" />
              )}
              <span>Managed schemas</span>
              <span className="ml-auto font-mono text-[11px] font-normal tabular-nums">
                {managedSchemas.length}
              </span>
            </button>

            {managedExpanded ? (
              <div className="mt-1 space-y-1.5">
                {managedSchemas.map((group) => {
                  const isCollapsed = collapsedSchemas.has(group.schemaName);
                  return (
                    <div key={group.schemaName} className="mb-1">
                      <button
                        type="button"
                        aria-expanded={!isCollapsed}
                        onClick={() => toggleSchema(group.schemaName)}
                        className="flex w-full cursor-pointer items-center gap-1 rounded-[4px] px-1.5 py-1 text-left font-mono text-xs font-semibold text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
                      >
                        {isCollapsed ? (
                          <ChevronRight className="size-3.5 shrink-0" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="size-3.5 shrink-0" aria-hidden="true" />
                        )}
                        <span className="truncate">{group.schemaName}</span>
                        <span className="ml-auto text-[11px] font-normal tabular-nums">
                          {group.tables.length}
                        </span>
                      </button>

                      {!isCollapsed ? (
                        <div role="group" className="mt-0.5 space-y-0.5 pl-3">
                          {group.tables.map((t) => {
                            const tableId = `${t.schema}.${t.name}`;
                            const isSelected =
                              selection.kind === "table" &&
                              selection.tableId === tableId;
                            return (
                              <button
                                key={tableId}
                                type="button"
                                role="treeitem"
                                aria-selected={isSelected}
                                onClick={() =>
                                  onSelect({ kind: "table", tableId })
                                }
                                className={cn(
                                  "flex w-full cursor-pointer items-center justify-between gap-2 rounded-[4px] px-2 py-1 text-left font-mono text-xs transition-colors focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none",
                                  isSelected
                                    ? "bg-accent/15 font-medium text-accent"
                                    : "text-foreground hover:bg-muted"
                                )}
                              >
                                <span className="truncate">{t.name}</span>
                                <span className="shrink-0 text-[10px] uppercase text-muted-foreground">
                                  {kindShortLabel(t.kind)}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
