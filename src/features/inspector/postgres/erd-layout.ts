import type { PgRelation, PgTable } from "@/features/inspector/postgres/types";

export interface ErdNodePosition {
  id: string;
  schema: string;
  table: PgTable;
  x: number;
  y: number;
  layer: number;
}

export interface ErdLayoutResult {
  nodes: ErdNodePosition[];
  edges: PgRelation[];
}

const NODE_WIDTH = 260;
const HORIZONTAL_GAP = 72;
const VERTICAL_GAP = 40;
const BASE_NODE_HEIGHT = 76;
const ROW_HEIGHT = 22;

function estimateNodeHeight(table: PgTable): number {
  const visibleCols = Math.min(table.columns.length, 8);
  return BASE_NODE_HEIGHT + visibleCols * ROW_HEIGHT;
}

export function computeErdLayout(
  tables: ReadonlyArray<PgTable>,
  relations: ReadonlyArray<PgRelation>,
  options?: {
    schemaFilter?: string | null;
    selectedTableId?: string | null;
    onlyRelatedToSelected?: boolean;
  }
): ErdLayoutResult {
  const filteredBySchema = options?.schemaFilter
    ? tables.filter((t) => t.schema === options.schemaFilter)
    : [...tables];

  const idSet = new Set(filteredBySchema.map((t) => `${t.schema}.${t.name}`));
  let activeRelations = relations.filter(
    (r) =>
      idSet.has(`${r.fromSchema}.${r.fromTable}`) &&
      idSet.has(`${r.toSchema}.${r.toTable}`)
  );

  let activeTables = filteredBySchema;
  if (options?.onlyRelatedToSelected && options.selectedTableId) {
    const relatedIds = new Set<string>([options.selectedTableId]);
    for (const rel of activeRelations) {
      const fromId = `${rel.fromSchema}.${rel.fromTable}`;
      const toId = `${rel.toSchema}.${rel.toTable}`;
      if (fromId === options.selectedTableId) relatedIds.add(toId);
      if (toId === options.selectedTableId) relatedIds.add(fromId);
    }
    activeTables = filteredBySchema.filter((t) =>
      relatedIds.has(`${t.schema}.${t.name}`)
    );
    activeRelations = activeRelations.filter(
      (r) =>
        relatedIds.has(`${r.fromSchema}.${r.fromTable}`) &&
        relatedIds.has(`${r.toSchema}.${r.toTable}`)
    );
  }

  // Deterministic topological layering: referenced (parent) tables placed left, dependent tables right.
  const incomingDeps = new Map<string, Set<string>>();
  for (const t of activeTables) {
    incomingDeps.set(`${t.schema}.${t.name}`, new Set());
  }
  for (const rel of activeRelations) {
    const fromId = `${rel.fromSchema}.${rel.fromTable}`;
    const toId = `${rel.toSchema}.${rel.toTable}`;
    if (fromId !== toId) {
      incomingDeps.get(fromId)?.add(toId);
    }
  }

  const layerById = new Map<string, number>();
  const sortedIds = activeTables
    .map((t) => `${t.schema}.${t.name}`)
    .sort((a, b) => a.localeCompare(b));

  for (const id of sortedIds) {
    layerById.set(id, 0);
  }

  // Relax edges up to 8 iterations (handles cycles gracefully without infinite loops).
  for (let pass = 0; pass < 8; pass++) {
    let changed = false;
    for (const id of sortedIds) {
      const deps = incomingDeps.get(id);
      if (!deps || deps.size === 0) continue;
      let maxParentLayer = -1;
      for (const parentId of deps) {
        const parentLayer = layerById.get(parentId) ?? 0;
        if (parentLayer > maxParentLayer) {
          maxParentLayer = parentLayer;
        }
      }
      const nextLayer = Math.min(maxParentLayer + 1, 7);
      if (nextLayer > (layerById.get(id) ?? 0)) {
        layerById.set(id, nextLayer);
        changed = true;
      }
    }
    if (!changed) break;
  }

  const columns = new Map<number, PgTable[]>();
  for (const table of activeTables) {
    const id = `${table.schema}.${table.name}`;
    const layer = layerById.get(id) ?? 0;
    const list = columns.get(layer) ?? [];
    list.push(table);
    columns.set(layer, list);
  }

  const nodes: ErdNodePosition[] = [];
  const sortedLayers = Array.from(columns.keys()).sort((a, b) => a - b);

  for (const layer of sortedLayers) {
    const layerTables = (columns.get(layer) ?? []).sort((a, b) =>
      `${a.schema}.${a.name}`.localeCompare(`${b.schema}.${b.name}`)
    );
    let currentY = 0;
    for (const table of layerTables) {
      const id = `${table.schema}.${table.name}`;
      nodes.push({
        id,
        schema: table.schema,
        table,
        x: layer * (NODE_WIDTH + HORIZONTAL_GAP),
        y: currentY,
        layer,
      });
      currentY += estimateNodeHeight(table) + VERTICAL_GAP;
    }
  }

  return { nodes, edges: activeRelations };
}
