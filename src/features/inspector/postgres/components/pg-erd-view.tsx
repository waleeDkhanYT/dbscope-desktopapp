"use client";

import * as React from "react";
import {
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  MarkerType,
  Position,
  ReactFlow,
  type Edge,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { Checkbox } from "@/components/ui/checkbox";
import { computeErdLayout } from "@/features/inspector/postgres/erd-layout";
import type { PgSnapshot, PgTable } from "@/features/inspector/postgres/types";

interface TableNodeData extends Record<string, unknown> {
  table: PgTable;
  pkColumns: string[];
  fkColumns: string[];
  isSelected: boolean;
}

type PgTableNodeType = Node<TableNodeData, "pgTable">;

function PgTableNode({ data }: NodeProps<PgTableNodeType>) {
  const pkSet = new Set(data.pkColumns);
  const fkSet = new Set(data.fkColumns);
  const visibleColumns = data.table.columns.slice(0, 8);
  const remaining = data.table.columns.length - visibleColumns.length;

  return (
    <div
      className={`w-[260px] rounded-[6px] border bg-surface text-foreground ${
        data.isSelected ? "border-accent ring-1 ring-accent" : "border-border"
      }`}
    >
      <Handle
        type="target"
        position={Position.Left}
        className="!size-2 !border-border !bg-accent"
      />
      <div className="border-b border-border bg-muted/50 px-2.5 py-1.5">
        <p className="truncate font-mono text-xs font-semibold text-foreground">
          {data.table.schema}.{data.table.name}
        </p>
      </div>
      <div className="divide-y divide-border/60 px-2.5 py-1">
        {visibleColumns.map((col) => (
          <div
            key={col.name}
            className="flex items-center justify-between gap-2 py-0.5 font-mono text-[11px]"
          >
            <span className="flex min-w-0 items-center gap-1 truncate">
              {pkSet.has(col.name) ? (
                <span className="rounded-[2px] bg-accent/15 px-1 text-[9px] font-semibold text-accent">
                  PK
                </span>
              ) : null}
              {fkSet.has(col.name) ? (
                <span className="rounded-[2px] bg-muted px-1 text-[9px] font-semibold text-muted-foreground">
                  FK
                </span>
              ) : null}
              <span className="truncate text-foreground">{col.name}</span>
            </span>
            <span className="shrink-0 text-[10px] text-muted-foreground">
              {col.dataType}
            </span>
          </div>
        ))}
        {remaining > 0 ? (
          <p className="py-0.5 font-mono text-[10px] text-muted-foreground">
            +{remaining} more columns
          </p>
        ) : null}
      </div>
      <Handle
        type="source"
        position={Position.Right}
        className="!size-2 !border-border !bg-accent"
      />
    </div>
  );
}

const nodeTypes = { pgTable: PgTableNode };

export function PgErdView({
  snapshot,
  selectedTableId,
  onSelectTable,
}: {
  snapshot: PgSnapshot;
  selectedTableId: string | null;
  onSelectTable: (tableId: string) => void;
}) {
  const [schemaFilter, setSchemaFilter] = React.useState<string>("");
  const [onlyRelated, setOnlyRelated] = React.useState(false);

  const schemaNames = React.useMemo(
    () =>
      Array.from(new Set(snapshot.tables.map((t) => t.schema))).sort((a, b) =>
        a.localeCompare(b)
      ),
    [snapshot.tables]
  );

  const layout = React.useMemo(
    () =>
      computeErdLayout(snapshot.tables, snapshot.relations, {
        schemaFilter: schemaFilter || null,
        selectedTableId,
        onlyRelatedToSelected: onlyRelated,
      }),
    [
      onlyRelated,
      schemaFilter,
      selectedTableId,
      snapshot.relations,
      snapshot.tables,
    ]
  );

  const nodes = React.useMemo<PgTableNodeType[]>(() => {
    return layout.nodes.map((n) => {
      const pkColumns = n.table.constraints
        .filter((c) => c.type === "PRIMARY KEY")
        .flatMap((c) => c.columns);
      const fkColumns = n.table.constraints
        .filter((c) => c.type === "FOREIGN KEY")
        .flatMap((c) => c.columns);

      return {
        id: n.id,
        type: "pgTable",
        position: { x: n.x, y: n.y },
        data: {
          table: n.table,
          pkColumns,
          fkColumns,
          isSelected: n.id === selectedTableId,
        },
      };
    });
  }, [layout.nodes, selectedTableId]);

  const edges = React.useMemo<Edge[]>(() => {
    return layout.edges.map((rel) => ({
      id: rel.id,
      source: `${rel.toSchema}.${rel.toTable}`,
      target: `${rel.fromSchema}.${rel.fromTable}`,
      label: `${rel.fromColumns.join(", ")} -> ${rel.toColumns.join(", ")}`,
      animated: false,
      markerEnd: { type: MarkerType.ArrowClosed },
      style: { stroke: "var(--border)", strokeWidth: 1.5 },
      labelStyle: {
        fill: "var(--muted-foreground)",
        fontSize: 10,
        fontFamily: "var(--font-mono)",
      },
      labelBgStyle: { fill: "var(--surface)" },
    }));
  }, [layout.edges]);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[6px] border border-border bg-surface px-3 py-2 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-1.5 text-muted-foreground">
            <span>Schema</span>
            <select
              aria-label="Filter ERD by schema"
              value={schemaFilter}
              onChange={(e) => setSchemaFilter(e.target.value)}
              className="h-7 rounded-[4px] border border-border bg-background px-2 font-mono text-xs text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              <option value="">All schemas</option>
              {schemaNames.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>

          <label className="flex items-center gap-1.5 text-foreground">
            <Checkbox
              checked={onlyRelated}
              disabled={!selectedTableId}
              onCheckedChange={(checked) => setOnlyRelated(checked === true)}
            />
            <span>Show only related to selected</span>
          </label>
        </div>

        <span className="font-mono text-xs tabular-nums text-muted-foreground">
          {nodes.length} tables · {edges.length} relations
        </span>
      </div>

      <div className="h-[560px] w-full overflow-hidden rounded-[6px] border border-border bg-background">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          fitView
          minZoom={0.2}
          maxZoom={1.5}
          onNodeClick={(_event, node) => onSelectTable(node.id)}
          proOptions={{ hideAttribution: true }}
        >
          <Background
            variant={BackgroundVariant.Dots}
            gap={16}
            size={1}
            color="var(--border)"
          />
          <Controls showInteractive={false} />
        </ReactFlow>
      </div>
    </div>
  );
}
