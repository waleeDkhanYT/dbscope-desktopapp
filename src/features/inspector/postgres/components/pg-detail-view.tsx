"use client";

import * as React from "react";
import {
  Code2,
  Columns3,
  GitBranch,
  KeyRound,
  ListTree,
  Lock,
  Network,
  Sparkles,
  TableProperties,
} from "lucide-react";
import {
  CodeBlock,
  DataTable,
  EmptyState,
  TypeBadge,
  type DataTableColumn,
} from "@/components/layout";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CopyIdentButton } from "@/features/inspector/components/copy-ident-button";
import { PgErdView } from "@/features/inspector/postgres/components/pg-erd-view";
import type { PgSelection } from "@/features/inspector/postgres/components/pg-sidebar-tree";
import { generateCreateTableDdl } from "@/features/inspector/postgres/ddl";
import { generateSampleRows } from "@/features/inspector/postgres/sample-values";
import type {
  PgColumn,
  PgConstraint,
  PgIndex,
  PgPolicy,
  PgRelation,
  PgSnapshot,
  PgTable,
  PgTrigger,
} from "@/features/inspector/postgres/types";
import { formatBytes, formatCount } from "@/lib/format";

const PAGE_SIZE = 50;

export function PgDetailView({
  snapshot,
  selection,
  onSelect,
}: {
  snapshot: PgSnapshot;
  selection: PgSelection;
  onSelect: (next: PgSelection) => void;
}) {
  const [tablePage, setTablePage] = React.useState(0);
  const [sampleViewMode, setSampleViewMode] = React.useState<"table" | "json">(
    "table"
  );
  const [colPageState, setColPageState] = React.useState<{
    key: string;
    page: number;
  }>({ key: "", page: 0 });

  const selectedTable = React.useMemo<PgTable | null>(() => {
    if (selection.kind !== "table") return null;
    return (
      snapshot.tables.find(
        (t) => `${t.schema}.${t.name}` === selection.tableId
      ) ?? null
    );
  }, [selection, snapshot.tables]);

  const sampleRows = React.useMemo(
    () => (selectedTable ? generateSampleRows(selectedTable, 5) : []),
    [selectedTable]
  );

  const currentTableKey = selectedTable
    ? `${selectedTable.schema}.${selectedTable.name}`
    : "";
  const colPage =
    colPageState.key === currentTableKey ? colPageState.page : 0;
  const setColPage = React.useCallback(
    (updater: (prev: number) => number) => {
      setColPageState((prev) => ({
        key: currentTableKey,
        page: updater(prev.key === currentTableKey ? prev.page : 0),
      }));
    },
    [currentTableKey]
  );

  if (selection.kind === "erd") {
    return (
      <PgErdView
        snapshot={snapshot}
        selectedTableId={null}
        onSelectTable={(tableId) => onSelect({ kind: "table", tableId })}
      />
    );
  }

  if (selection.kind === "overview" || !selectedTable) {
    const totalBytes = snapshot.tables.reduce((acc, t) => acc + t.totalBytes, 0);
    const totalRows = snapshot.tables.reduce((acc, t) => acc + t.rowEstimate, 0);
    const totalCols = snapshot.tables.reduce(
      (acc, t) => acc + t.columns.length,
      0
    );
    const pagedTables = snapshot.tables.slice(
      tablePage * PAGE_SIZE,
      (tablePage + 1) * PAGE_SIZE
    );
    const totalPages = Math.max(1, Math.ceil(snapshot.tables.length / PAGE_SIZE));

    const overviewCols: DataTableColumn<PgTable>[] = [
      {
        key: "name",
        header: "Object",
        render: (row) => (
          <div className="flex items-center gap-1.5 font-mono text-xs">
            <button
              type="button"
              onClick={() =>
                onSelect({
                  kind: "table",
                  tableId: `${row.schema}.${row.name}`,
                })
              }
              className="cursor-pointer text-left font-medium text-accent underline-offset-4 hover:underline focus-visible:rounded-[4px] focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              {row.schema}.{row.name}
            </button>
            <CopyIdentButton value={`${row.schema}.${row.name}`} />
          </div>
        ),
      },
      {
        key: "kind",
        header: "Kind",
        render: (row) => <TypeBadge label={row.kind} category="other" />,
      },
      {
        key: "cols",
        header: "Cols",
        align: "right",
        render: (row) => (
          <span className="font-mono text-xs">
            {formatCount(row.columns.length)}
          </span>
        ),
      },
      {
        key: "idx",
        header: "Indexes",
        align: "right",
        render: (row) => (
          <span className="font-mono text-xs">
            {formatCount(row.indexes.length)}
          </span>
        ),
      },
      {
        key: "rows",
        header: "Est. rows",
        align: "right",
        render: (row) => (
          <span className="font-mono text-xs">
            {formatCount(row.rowEstimate)}
          </span>
        ),
      },
      {
        key: "size",
        header: "Total size",
        align: "right",
        render: (row) => (
          <span className="font-mono text-xs">
            {formatBytes(row.totalBytes)}
          </span>
        ),
      },
      {
        key: "rls",
        header: "RLS",
        render: (row) => (
          <TypeBadge
            label={row.rlsEnabled ? "on" : "off"}
            category={row.rlsEnabled ? "identifier" : "other"}
          />
        ),
      },
    ];

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
          <div className="space-y-1">
            <h2 className="text-lg font-semibold tracking-tight text-foreground">
              Schema overview
            </h2>
            <p className="text-sm text-muted-foreground">
              Select any table from the sidebar or below to inspect columns,
              constraints, indexes, triggers, policies, and DDL.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onSelect({ kind: "erd" })}
          >
            Open ERD ({snapshot.relations.length} FKs)
          </Button>
        </div>

        <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-xl border border-border bg-surface p-4 shadow-xs">
            <p className="text-xs font-medium text-muted-foreground">Schemas</p>
            <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-foreground">
              {formatCount(snapshot.schemas.length)}
            </p>
          </div>
          <div className="rounded-xl border border-border bg-surface p-4 shadow-xs">
            <p className="text-xs font-medium text-muted-foreground">
              Tables &amp; views
            </p>
            <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-foreground">
              {formatCount(snapshot.tables.length)}
            </p>
          </div>
          <div className="rounded-xl border border-border bg-surface p-4 shadow-xs">
            <p className="text-xs font-medium text-muted-foreground">Columns</p>
            <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-foreground">
              {formatCount(totalCols)}
            </p>
          </div>
          <div className="rounded-xl border border-border bg-surface p-4 shadow-xs">
            <p className="text-xs font-medium text-muted-foreground">
              FK relations
            </p>
            <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-foreground">
              {formatCount(snapshot.relations.length)}
            </p>
          </div>
          <div className="rounded-xl border border-border bg-surface p-4 shadow-xs">
            <p className="text-xs font-medium text-muted-foreground">
              Est. rows
            </p>
            <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-foreground">
              {formatCount(totalRows)}
            </p>
          </div>
          <div className="rounded-xl border border-border bg-surface p-4 shadow-xs">
            <p className="text-xs font-medium text-muted-foreground">
              Total size
            </p>
            <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-foreground">
              {formatBytes(totalBytes)}
            </p>
          </div>
        </div>

        <DataTable
          columns={overviewCols}
          rows={pagedTables}
          getRowKey={(r) => `${r.schema}.${r.name}`}
          emptyTitle="No tables found"
          emptyDescription="No non-system tables, views, or materialized views were returned."
        />

        {totalPages > 1 ? (
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span className="font-mono tabular-nums">
              Page {tablePage + 1} of {totalPages}
            </span>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                size="xs"
                disabled={tablePage === 0}
                onClick={() => setTablePage((p) => Math.max(0, p - 1))}
              >
                Previous
              </Button>
              <Button
                type="button"
                variant="outline"
                size="xs"
                disabled={tablePage + 1 >= totalPages}
                onClick={() => setTablePage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        ) : null}

        {snapshot.enums.length > 0 ||
        snapshot.extensions.length > 0 ||
        snapshot.domains.length > 0 ||
        snapshot.sequences.length > 0 ? (
          <div className="grid gap-4 md:grid-cols-2">
            {snapshot.enums.length > 0 ? (
              <div className="rounded-[6px] border border-border bg-surface p-3.5">
                <h3 className="text-xs font-semibold text-foreground">
                  Enums ({snapshot.enums.length})
                </h3>
                <ul className="mt-2 space-y-1.5 font-mono text-xs">
                  {snapshot.enums.map((e) => (
                    <li key={`${e.schema}.${e.name}`}>
                      <span className="font-medium text-foreground">
                        {e.schema}.{e.name}
                      </span>
                      <span className="ml-2 text-muted-foreground">
                        ({e.values.join(", ")})
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {snapshot.extensions.length > 0 ? (
              <div className="rounded-[6px] border border-border bg-surface p-3.5">
                <h3 className="text-xs font-semibold text-foreground">
                  Extensions ({snapshot.extensions.length})
                </h3>
                <ul className="mt-2 space-y-1 font-mono text-xs">
                  {snapshot.extensions.map((ext) => (
                    <li
                      key={`${ext.schema}.${ext.name}`}
                      className="flex items-center justify-between"
                    >
                      <span>{ext.name}</span>
                      <span className="text-muted-foreground">
                        v{ext.version}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {snapshot.domains.length > 0 ? (
              <div className="rounded-[6px] border border-border bg-surface p-3.5">
                <h3 className="text-xs font-semibold text-foreground">
                  Domains ({snapshot.domains.length})
                </h3>
                <ul className="mt-2 space-y-1 font-mono text-xs">
                  {snapshot.domains.map((d) => (
                    <li
                      key={`${d.schema}.${d.name}`}
                      className="flex items-center justify-between"
                    >
                      <span>
                        {d.schema}.{d.name}
                      </span>
                      <span className="text-muted-foreground">
                        {d.dataType}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {snapshot.sequences.length > 0 ? (
              <div className="rounded-[6px] border border-border bg-surface p-3.5">
                <h3 className="text-xs font-semibold text-foreground">
                  Sequences ({snapshot.sequences.length})
                </h3>
                <ul className="mt-2 space-y-1 font-mono text-xs">
                  {snapshot.sequences.map((seq) => (
                    <li
                      key={`${seq.schema}.${seq.name}`}
                      className="flex items-center justify-between gap-2"
                    >
                      <span className="truncate">
                        {seq.schema}.{seq.name}
                      </span>
                      <span className="shrink-0 text-muted-foreground">
                        {seq.ownedByTable
                          ? `${seq.ownedByTable}.${seq.ownedByColumn ?? ""}`
                          : seq.dataType}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    );
  }

  const pkCols = new Set(
    selectedTable.constraints
      .filter((c) => c.type === "PRIMARY KEY")
      .flatMap((c) => c.columns)
  );
  const fkCols = new Set(
    selectedTable.constraints
      .filter((c) => c.type === "FOREIGN KEY")
      .flatMap((c) => c.columns)
  );

  const selectedId = `${selectedTable.schema}.${selectedTable.name}`;
  const outgoingRelations = snapshot.relations.filter(
    (r) => `${r.fromSchema}.${r.fromTable}` === selectedId
  );
  const incomingRelations = snapshot.relations.filter(
    (r) => `${r.toSchema}.${r.toTable}` === selectedId
  );

  const pagedColumns = selectedTable.columns.slice(
    colPage * PAGE_SIZE,
    (colPage + 1) * PAGE_SIZE
  );
  const colPages = Math.max(
    1,
    Math.ceil(selectedTable.columns.length / PAGE_SIZE)
  );

  const columnDefs: DataTableColumn<PgColumn>[] = [
    {
      key: "ordinal",
      header: "#",
      align: "right",
      render: (col) => (
        <span className="font-mono text-xs text-muted-foreground">
          {col.ordinal}
        </span>
      ),
    },
    {
      key: "name",
      header: "Column",
      render: (col) => (
        <div className="flex items-center gap-1.5 font-mono text-xs">
          <span className="font-medium text-foreground">{col.name}</span>
          {pkCols.has(col.name) ? (
            <span className="rounded-[3px] bg-accent/15 px-1 text-[10px] font-semibold text-accent">
              PK
            </span>
          ) : null}
          {fkCols.has(col.name) ? (
            <span className="rounded-[3px] bg-muted px-1 text-[10px] font-semibold text-muted-foreground">
              FK
            </span>
          ) : null}
          <CopyIdentButton value={col.name} />
        </div>
      ),
    },
    {
      key: "type",
      header: "Type",
      render: (col) => <TypeBadge label={col.dataType} />,
    },
    {
      key: "nullable",
      header: "Null",
      render: (col) => (
        <span className="font-mono text-xs text-muted-foreground">
          {col.nullable ? "NULL" : "NOT NULL"}
        </span>
      ),
    },
    {
      key: "default",
      header: "Default / Identity",
      render: (col) => (
        <span className="font-mono text-xs text-muted-foreground">
          {col.identity
            ? `identity (${col.identity})`
            : col.generated
              ? `generated (${col.generated})`
              : (col.defaultValue ?? "—")}
        </span>
      ),
    },
    {
      key: "comment",
      header: "Comment",
      render: (col) => (
        <span className="text-xs text-muted-foreground">
          {col.comment ?? "—"}
        </span>
      ),
    },
  ];

  const constraintDefs: DataTableColumn<PgConstraint>[] = [
    {
      key: "name",
      header: "Constraint",
      render: (c) => <span className="font-mono text-xs">{c.name}</span>,
    },
    {
      key: "type",
      header: "Type",
      render: (c) => <TypeBadge label={c.type} category="other" />,
    },
    {
      key: "columns",
      header: "Columns",
      render: (c) => (
        <span className="font-mono text-xs">
          {c.columns.length > 0 ? c.columns.join(", ") : "—"}
        </span>
      ),
    },
    {
      key: "definition",
      header: "Definition",
      render: (c) => (
        <span className="font-mono text-xs text-muted-foreground">
          {c.definition}
        </span>
      ),
    },
  ];

  const indexDefs: DataTableColumn<PgIndex>[] = [
    {
      key: "name",
      header: "Index",
      render: (idx) => <span className="font-mono text-xs">{idx.name}</span>,
    },
    {
      key: "method",
      header: "Method",
      render: (idx) => <TypeBadge label={idx.method} category="other" />,
    },
    {
      key: "columns",
      header: "Columns",
      render: (idx) => (
        <span className="font-mono text-xs">{idx.columns.join(", ")}</span>
      ),
    },
    {
      key: "flags",
      header: "Flags",
      render: (idx) => (
        <span className="font-mono text-xs text-muted-foreground">
          {[
            idx.isPrimary ? "PRIMARY" : "",
            idx.isUnique ? "UNIQUE" : "",
            idx.predicate ? `WHERE ${idx.predicate}` : "",
          ]
            .filter(Boolean)
            .join(" · ") || "—"}
        </span>
      ),
    },
    {
      key: "size",
      header: "Size",
      align: "right",
      render: (idx) => (
        <span className="font-mono text-xs">{formatBytes(idx.sizeBytes)}</span>
      ),
    },
  ];

  const triggerDefs: DataTableColumn<PgTrigger>[] = [
    {
      key: "name",
      header: "Trigger",
      render: (t) => <span className="font-mono text-xs">{t.name}</span>,
    },
    {
      key: "timing",
      header: "Timing",
      render: (t) => <TypeBadge label={t.timing} category="other" />,
    },
    {
      key: "events",
      header: "Events",
      render: (t) => (
        <span className="font-mono text-xs">{t.events.join(", ")}</span>
      ),
    },
    {
      key: "fn",
      header: "Function",
      render: (t) => (
        <span className="font-mono text-xs text-muted-foreground">
          {t.functionName}()
        </span>
      ),
    },
  ];

  const policyDefs: DataTableColumn<PgPolicy>[] = [
    {
      key: "name",
      header: "Policy",
      render: (p) => <span className="font-mono text-xs">{p.name}</span>,
    },
    {
      key: "cmd",
      header: "Command",
      render: (p) => <TypeBadge label={p.command} category="other" />,
    },
    {
      key: "permissive",
      header: "Mode",
      render: (p) => (
        <span className="font-mono text-xs text-muted-foreground">
          {p.permissive ? "PERMISSIVE" : "RESTRICTIVE"}
        </span>
      ),
    },
    {
      key: "roles",
      header: "Roles",
      render: (p) => (
        <span className="font-mono text-xs">{p.roles.join(", ")}</span>
      ),
    },
  ];

  const renderRelationList = (
    title: string,
    list: PgRelation[],
    direction: "out" | "in"
  ) => (
    <div className="space-y-2">
      <h3 className="text-xs font-semibold text-foreground">{title}</h3>
      {list.length === 0 ? (
        <p className="text-xs text-muted-foreground">None</p>
      ) : (
        <div className="divide-y divide-border rounded-[6px] border border-border bg-surface">
          {list.map((rel) => {
            const targetId =
              direction === "out"
                ? `${rel.toSchema}.${rel.toTable}`
                : `${rel.fromSchema}.${rel.fromTable}`;
            return (
              <div
                key={rel.id}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 font-mono text-xs"
              >
                <div>
                  <span className="text-muted-foreground">
                    {rel.constraintName}:{" "}
                  </span>
                  <span>({rel.fromColumns.join(", ")}) → </span>
                  <button
                    type="button"
                    onClick={() =>
                      onSelect({ kind: "table", tableId: targetId })
                    }
                    className="cursor-pointer text-accent underline-offset-4 hover:underline"
                  >
                    {targetId}
                  </button>
                  <span> ({rel.toColumns.join(", ")})</span>
                </div>
                <span className="text-[11px] text-muted-foreground">
                  ON UPDATE {rel.onUpdate ?? "NO ACTION"} · ON DELETE{" "}
                  {rel.onDelete ?? "NO ACTION"}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-4 shadow-xs sm:p-5">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onSelect({ kind: "overview" })}
            className="cursor-pointer rounded-md px-1.5 py-0.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            Overview
          </button>
          <span className="text-xs text-muted-foreground/60">/</span>
          <h2 className="font-mono text-base font-semibold text-foreground sm:text-lg">
            {selectedTable.schema}.{selectedTable.name}
          </h2>
          <CopyIdentButton value={selectedId} />
          <TypeBadge label={selectedTable.kind} category="other" />
        </div>
        <div className="flex flex-wrap items-center gap-2 font-mono text-xs tabular-nums">
          <span className="rounded-md border border-border bg-muted/50 px-2.5 py-1 text-foreground">
            ~{formatCount(selectedTable.rowEstimate)} rows
          </span>
          <span className="rounded-md border border-border bg-muted/50 px-2.5 py-1 text-muted-foreground">
            Table {formatBytes(selectedTable.tableBytes)} · Idx{" "}
            {formatBytes(selectedTable.indexBytes)}
          </span>
          <span
            className={
              selectedTable.rlsEnabled
                ? "rounded-md border border-accent/30 bg-accent/10 px-2.5 py-1 font-medium text-accent"
                : "rounded-md border border-border bg-muted/50 px-2.5 py-1 text-muted-foreground"
            }
          >
            RLS {selectedTable.rlsEnabled ? "ON" : "OFF"}
          </span>
        </div>
      </div>

      {selectedTable.comment ? (
        <p className="rounded-xl border border-border bg-surface px-4 py-3 text-sm text-muted-foreground shadow-xs">
          {selectedTable.comment}
        </p>
      ) : null}

      <Tabs defaultValue="columns" className="space-y-4">
        <TabsList className="w-full justify-start overflow-x-auto">
          <TabsTrigger value="columns" className="flex-none">
            <Columns3 aria-hidden="true" />
            <span>Columns</span>
            <span className="rounded-full bg-muted px-1.5 py-0.2 font-mono text-[11px] text-muted-foreground">
              {selectedTable.columns.length}
            </span>
          </TabsTrigger>
          <TabsTrigger value="sample" className="flex-none">
            <TableProperties aria-hidden="true" />
            <span>Example values</span>
            <span className="rounded-full bg-muted px-1.5 py-0.2 font-mono text-[11px] text-muted-foreground">
              {sampleRows.length}
            </span>
          </TabsTrigger>
          <TabsTrigger value="constraints" className="flex-none">
            <KeyRound aria-hidden="true" />
            <span>Constraints</span>
            <span className="rounded-full bg-muted px-1.5 py-0.2 font-mono text-[11px] text-muted-foreground">
              {selectedTable.constraints.length}
            </span>
          </TabsTrigger>
          <TabsTrigger value="indexes" className="flex-none">
            <ListTree aria-hidden="true" />
            <span>Indexes</span>
            <span className="rounded-full bg-muted px-1.5 py-0.2 font-mono text-[11px] text-muted-foreground">
              {selectedTable.indexes.length}
            </span>
          </TabsTrigger>
          <TabsTrigger value="relations" className="flex-none">
            <GitBranch aria-hidden="true" />
            <span>Relations</span>
            <span className="rounded-full bg-muted px-1.5 py-0.2 font-mono text-[11px] text-muted-foreground">
              {outgoingRelations.length + incomingRelations.length}
            </span>
          </TabsTrigger>
          <TabsTrigger value="security" className="flex-none">
            <Lock aria-hidden="true" />
            <span>Triggers &amp; RLS</span>
            <span className="rounded-full bg-muted px-1.5 py-0.2 font-mono text-[11px] text-muted-foreground">
              {selectedTable.triggers.length + selectedTable.policies.length}
            </span>
          </TabsTrigger>
          <TabsTrigger value="ddl" className="flex-none">
            <Code2 aria-hidden="true" />
            <span>DDL</span>
          </TabsTrigger>
          <TabsTrigger value="erd" className="flex-none">
            <Network aria-hidden="true" />
            <span>ERD</span>
          </TabsTrigger>
        </TabsList>

        <TabsContent value="columns" className="mt-3 space-y-3">
          <DataTable
            columns={columnDefs}
            rows={pagedColumns}
            getRowKey={(c) => c.name}
            emptyTitle="No columns"
            emptyDescription="No visible columns were returned for this object."
          />
          {colPages > 1 ? (
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span className="font-mono tabular-nums">
                Page {colPage + 1} of {colPages}
              </span>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  disabled={colPage === 0}
                  onClick={() => setColPage((p) => Math.max(0, p - 1))}
                >
                  Previous
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  disabled={colPage + 1 >= colPages}
                  onClick={() => setColPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          ) : null}
        </TabsContent>

        <TabsContent value="sample" className="mt-0 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface px-4 py-3 shadow-xs">
            <div className="flex items-center gap-2.5 text-xs text-muted-foreground">
              <Sparkles
                className="size-4 shrink-0 text-accent"
                aria-hidden="true"
              />
              <span>
                Synthetic example rows generated from column names and
                PostgreSQL data types. No live table rows are queried.
              </span>
            </div>
            <div
              role="group"
              aria-label="Example values format"
              className="inline-flex rounded-lg border border-border bg-muted/60 p-0.5"
            >
              <button
                type="button"
                onClick={() => setSampleViewMode("table")}
                className={`cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  sampleViewMode === "table"
                    ? "bg-surface text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Table
              </button>
              <button
                type="button"
                onClick={() => setSampleViewMode("json")}
                className={`cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  sampleViewMode === "json"
                    ? "bg-surface text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                JSON
              </button>
            </div>
          </div>

          {selectedTable.columns.length === 0 ? (
            <EmptyState
              title="No columns available"
              description="Example rows require at least one column in this relation."
            />
          ) : sampleViewMode === "json" ? (
            <CodeBlock
              language="json"
              code={JSON.stringify(
                sampleRows.map((r) => r.values),
                null,
                2
              )}
            />
          ) : (
            <div className="overflow-x-auto rounded-xl border border-border bg-surface shadow-xs">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-border bg-muted/40">
                    <th className="px-4 py-2.5 font-mono text-[11px] font-semibold text-muted-foreground">
                      #
                    </th>
                    {selectedTable.columns.map((col) => (
                      <th
                        key={col.name}
                        className="px-4 py-2.5 whitespace-nowrap"
                      >
                        <div className="font-mono text-xs font-semibold text-foreground">
                          {col.name}
                        </div>
                        <div className="font-mono text-[10px] font-normal text-muted-foreground">
                          {col.dataType}
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {sampleRows.map((row) => {
                    const rowMap = new Map(Object.entries(row.values));
                    return (
                      <tr
                        key={row.rowIndex}
                        className="transition-colors hover:bg-muted/30"
                      >
                        <td className="px-4 py-2.5 font-mono text-xs text-muted-foreground tabular-nums">
                          {row.rowIndex + 1}
                        </td>
                        {selectedTable.columns.map((col) => {
                          const val = rowMap.get(col.name);
                          return (
                            <td
                              key={col.name}
                              className="max-w-[260px] truncate px-4 py-2.5 font-mono text-xs whitespace-nowrap"
                            >
                              {val === null || val === undefined ? (
                                <span className="rounded border border-border bg-muted/60 px-1.5 py-0.5 text-[10px] text-muted-foreground">
                                  NULL
                                </span>
                              ) : typeof val === "boolean" ? (
                                <span
                                  className={
                                    val
                                      ? "rounded bg-accent/12 px-1.5 py-0.5 text-[11px] font-medium text-accent"
                                      : "rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground"
                                  }
                                >
                                  {String(val)}
                                </span>
                              ) : typeof val === "object" ? (
                                <span className="text-foreground">
                                  {JSON.stringify(val)}
                                </span>
                              ) : (
                                <span className="text-foreground">
                                  {String(val)}
                                </span>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </TabsContent>

        <TabsContent value="constraints" className="mt-3">
          <DataTable
            columns={constraintDefs}
            rows={selectedTable.constraints}
            getRowKey={(c) => c.name}
            emptyTitle="No constraints"
            emptyDescription="No table constraints were found."
          />
        </TabsContent>

        <TabsContent value="indexes" className="mt-3">
          <DataTable
            columns={indexDefs}
            rows={selectedTable.indexes}
            getRowKey={(i) => i.name}
            emptyTitle="No indexes"
            emptyDescription="No indexes were found on this relation."
          />
        </TabsContent>

        <TabsContent value="relations" className="mt-3 space-y-4">
          {outgoingRelations.length === 0 && incomingRelations.length === 0 ? (
            <EmptyState
              title="No foreign key relations"
              description="This table has no outgoing or incoming foreign key constraints."
            />
          ) : (
            <>
              {renderRelationList("Outgoing foreign keys", outgoingRelations, "out")}
              {renderRelationList("Incoming foreign keys", incomingRelations, "in")}
            </>
          )}
        </TabsContent>

        <TabsContent value="security" className="mt-3 space-y-5">
          <section className="space-y-2">
            <h3 className="text-xs font-semibold text-foreground">
              Triggers ({selectedTable.triggers.length})
            </h3>
            <DataTable
              columns={triggerDefs}
              rows={selectedTable.triggers}
              getRowKey={(t) => t.name}
              emptyTitle="No triggers"
              emptyDescription="No user-defined triggers on this table."
            />
          </section>

          <section className="space-y-2">
            <h3 className="text-xs font-semibold text-foreground">
              Row-level security policies ({selectedTable.policies.length})
            </h3>
            <DataTable
              columns={policyDefs}
              rows={selectedTable.policies}
              getRowKey={(p) => p.name}
              emptyTitle="No RLS policies"
              emptyDescription={
                selectedTable.rlsEnabled
                  ? "RLS is enabled, but no policies were returned."
                  : "Row-level security is not enabled on this table."
              }
            />
          </section>
        </TabsContent>

        <TabsContent value="ddl" className="mt-3">
          <CodeBlock
            language="sql"
            code={generateCreateTableDdl(selectedTable)}
          />
        </TabsContent>

        <TabsContent value="erd" className="mt-3">
          <PgErdView
            snapshot={snapshot}
            selectedTableId={selectedId}
            onSelectTable={(tableId) => onSelect({ kind: "table", tableId })}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
