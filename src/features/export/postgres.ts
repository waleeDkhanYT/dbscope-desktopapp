import {
  escapeTsString,
  EXPORT_HEADER_TEXT,
  quotePgIdent,
  toCamelCaseIdent,
  toMermaidEntityName,
  toPascalCaseIdent,
} from "./identifiers";
import type {
  PgColumn,
  PgSnapshot,
  PgTable,
} from "@/features/inspector/postgres/types";

function sortedTables(snapshot: PgSnapshot): PgTable[] {
  return [...snapshot.tables].sort((a, b) =>
    `${a.schema}.${a.name}`.localeCompare(`${b.schema}.${b.name}`)
  );
}

function sortedColumns(table: PgTable): PgColumn[] {
  return [...table.columns].sort((a, b) => a.ordinal - b.ordinal);
}

function mapPgTypeToTs(dataType: string): { ts: string; unsupported?: string } {
  const base = dataType.toLowerCase().replace(/\(.*\)/, "").trim();
  if (base.endsWith("[]")) {
    const inner = mapPgTypeToTs(base.slice(0, -2));
    return {
      ts: `${inner.ts}[]`,
      ...(inner.unsupported ? { unsupported: inner.unsupported } : {}),
    };
  }
  switch (base) {
    case "smallint":
    case "integer":
    case "int":
    case "int2":
    case "int4":
    case "real":
    case "double precision":
    case "float4":
    case "float8":
    case "serial":
    case "smallserial":
      return { ts: "number" };
    case "bigint":
    case "int8":
    case "bigserial":
    case "numeric":
    case "decimal":
    case "text":
    case "character varying":
    case "varchar":
    case "character":
    case "char":
    case "uuid":
    case "citext":
    case "inet":
    case "cidr":
    case "macaddr":
    case "date":
    case "time":
    case "time without time zone":
    case "time with time zone":
    case "interval":
      return { ts: "string" };
    case "timestamp":
    case "timestamp without time zone":
    case "timestamp with time zone":
    case "timestamptz":
      return { ts: "string | Date" };
    case "boolean":
    case "bool":
      return { ts: "boolean" };
    case "json":
    case "jsonb":
      return { ts: "Record<string, unknown>" };
    case "bytea":
      return { ts: "Uint8Array" };
    default:
      return { ts: "unknown", unsupported: dataType };
  }
}

function mapPgTypeToPrisma(dataType: string): {
  prisma: string;
  unsupported?: string;
} {
  const base = dataType.toLowerCase().replace(/\(.*\)/, "").trim();
  switch (base) {
    case "smallint":
    case "integer":
    case "int":
    case "int2":
    case "int4":
    case "serial":
    case "smallserial":
      return { prisma: "Int" };
    case "bigint":
    case "int8":
    case "bigserial":
      return { prisma: "BigInt" };
    case "real":
    case "double precision":
    case "float4":
    case "float8":
      return { prisma: "Float" };
    case "numeric":
    case "decimal":
      return { prisma: "Decimal" };
    case "boolean":
    case "bool":
      return { prisma: "Boolean" };
    case "text":
    case "character varying":
    case "varchar":
    case "character":
    case "char":
    case "uuid":
      return { prisma: "String" };
    case "timestamp":
    case "timestamp without time zone":
    case "timestamp with time zone":
    case "timestamptz":
    case "date":
      return { prisma: "DateTime" };
    case "json":
    case "jsonb":
      return { prisma: "Json" };
    case "bytea":
      return { prisma: "Bytes" };
    default:
      return {
        prisma: `Unsupported(${escapeTsString(dataType)})`,
        unsupported: dataType,
      };
  }
}

function mapPgTypeToDrizzleCall(col: PgColumn): {
  expr: string;
  unsupported?: string;
} {
  const base = col.dataType.toLowerCase().replace(/\(.*\)/, "").trim();
  const colIdent = escapeTsString(col.name);
  switch (base) {
    case "smallint":
    case "int2":
      return { expr: `smallint(${colIdent})` };
    case "integer":
    case "int":
    case "int4":
      return { expr: `integer(${colIdent})` };
    case "bigint":
    case "int8":
      return { expr: `bigint(${colIdent}, { mode: "number" })` };
    case "serial":
      return { expr: `serial(${colIdent})` };
    case "bigserial":
      return { expr: `bigserial(${colIdent}, { mode: "number" })` };
    case "numeric":
    case "decimal":
      return { expr: `numeric(${colIdent})` };
    case "real":
    case "float4":
      return { expr: `real(${colIdent})` };
    case "double precision":
    case "float8":
      return { expr: `doublePrecision(${colIdent})` };
    case "boolean":
    case "bool":
      return { expr: `boolean(${colIdent})` };
    case "text":
      return { expr: `text(${colIdent})` };
    case "character varying":
    case "varchar":
      return { expr: `varchar(${colIdent})` };
    case "uuid":
      return { expr: `uuid(${colIdent})` };
    case "date":
      return { expr: `date(${colIdent})` };
    case "timestamp":
    case "timestamp without time zone":
      return { expr: `timestamp(${colIdent}, { withTimezone: false })` };
    case "timestamp with time zone":
    case "timestamptz":
      return { expr: `timestamp(${colIdent}, { withTimezone: true })` };
    case "json":
      return { expr: `json(${colIdent})` };
    case "jsonb":
      return { expr: `jsonb(${colIdent})` };
    default:
      return {
        expr: `customType<{ data: unknown }>({ dataType: () => ${escapeTsString(col.dataType)} })(${colIdent})`,
        unsupported: col.dataType,
      };
  }
}

export function exportPgJson(snapshot: PgSnapshot): string {
  return JSON.stringify(
    {
      notice: EXPORT_HEADER_TEXT,
      ...snapshot,
    },
    null,
    2
  );
}

export function exportPgMarkdown(snapshot: PgSnapshot): string {
  const lines: string[] = [
    `<!-- ${EXPORT_HEADER_TEXT} -->`,
    `# PostgreSQL Schema: ${snapshot.database}`,
    "",
    `- Schemas: ${snapshot.schemas.length}`,
    `- Tables & Views: ${snapshot.tables.length}`,
    `- Relations: ${snapshot.relations.length}`,
    "",
  ];

  if (snapshot.relations.length > 0) {
    lines.push("## Entity Relationship Diagram", "", "```mermaid", "erDiagram");
    const rels = [...snapshot.relations].sort((a, b) =>
      a.id.localeCompare(b.id)
    );
    for (const rel of rels) {
      const fromEnt = toMermaidEntityName(rel.fromSchema, rel.fromTable);
      const toEnt = toMermaidEntityName(rel.toSchema, rel.toTable);
      lines.push(
        `  ${toEnt} ||--o{ ${fromEnt} : "${rel.fromColumns.join(", ")}"`
      );
    }
    lines.push("```", "");
  }

  for (const table of sortedTables(snapshot)) {
    lines.push(
      `## ${table.schema}.${table.name} (${table.kind})`,
      ""
    );
    if (table.comment) {
      lines.push(table.comment, "");
    }
    lines.push(
      "| Column | Type | Nullable | Default |",
      "| --- | --- | --- | --- |"
    );
    for (const col of sortedColumns(table)) {
      lines.push(
        `| \`${col.name}\` | \`${col.dataType}\` | ${col.nullable ? "YES" : "NO"} | ${col.defaultValue ? `\`${col.defaultValue}\`` : "—"} |`
      );
    }
    lines.push("");

    if (table.constraints.length > 0) {
      lines.push("### Constraints", "");
      for (const con of [...table.constraints].sort((a, b) =>
        a.name.localeCompare(b.name)
      )) {
        lines.push(`- \`${con.name}\` (${con.type}): \`${con.definition}\``);
      }
      lines.push("");
    }

    if (table.indexes.length > 0) {
      lines.push("### Indexes", "");
      for (const idx of [...table.indexes].sort((a, b) =>
        a.name.localeCompare(b.name)
      )) {
        lines.push(
          `- \`${idx.name}\` (${idx.method}${idx.isUnique ? ", unique" : ""}): (${idx.columns.join(", ")})`
        );
      }
      lines.push("");
    }
  }

  return lines.join("\n");
}

export function exportPgSqlDdl(snapshot: PgSnapshot): string {
  const lines: string[] = [
    `-- ${EXPORT_HEADER_TEXT}`,
    "-- Note: View/materialized view query definitions, trigger bodies, function sources,",
    "-- and RLS policy expressions are not fetched by dbscope and are omitted.",
    "",
  ];

  const schemas = [...snapshot.schemas].sort((a, b) =>
    a.name.localeCompare(b.name)
  );
  for (const s of schemas) {
    if (s.name !== "public") {
      lines.push(`CREATE SCHEMA IF NOT EXISTS ${quotePgIdent(s.name)};`);
    }
  }
  if (schemas.some((s) => s.name !== "public")) {
    lines.push("");
  }

  const enums = [...snapshot.enums].sort((a, b) =>
    `${a.schema}.${a.name}`.localeCompare(`${b.schema}.${b.name}`)
  );
  for (const e of enums) {
    const vals = e.values.map((v) => `'${v.replace(/'/g, "''")}'`).join(", ");
    lines.push(
      `CREATE TYPE ${quotePgIdent(e.schema)}.${quotePgIdent(e.name)} AS ENUM (${vals});`
    );
  }
  if (enums.length > 0) {
    lines.push("");
  }

  for (const table of sortedTables(snapshot)) {
    const qualified = `${quotePgIdent(table.schema)}.${quotePgIdent(table.name)}`;
    if (table.kind === "view" || table.kind === "materialized_view") {
      lines.push(
        `-- ${table.kind.toUpperCase()} ${qualified} definition omitted (not fetched for security).`
      );
      lines.push("");
      continue;
    }

    const bodyLines: string[] = [];
    for (const col of sortedColumns(table)) {
      const parts = [`  ${quotePgIdent(col.name)} ${col.dataType}`];
      if (col.collation) {
        parts.push(`COLLATE ${quotePgIdent(col.collation)}`);
      }
      if (col.identity === "always") {
        parts.push("GENERATED ALWAYS AS IDENTITY");
      } else if (col.identity === "by_default") {
        parts.push("GENERATED BY DEFAULT AS IDENTITY");
      } else if (col.generated === "stored" && col.defaultValue) {
        parts.push(`GENERATED ALWAYS AS (${col.defaultValue}) STORED`);
      } else if (col.defaultValue !== null) {
        parts.push(`DEFAULT ${col.defaultValue}`);
      }
      if (!col.nullable) {
        parts.push("NOT NULL");
      }
      bodyLines.push(parts.join(" "));
    }

    const sortedConstraints = [...table.constraints].sort((a, b) =>
      a.name.localeCompare(b.name)
    );
    for (const con of sortedConstraints) {
      bodyLines.push(
        `  CONSTRAINT ${quotePgIdent(con.name)} ${con.definition}`
      );
    }

    lines.push(`CREATE TABLE ${qualified} (\n${bodyLines.join(",\n")}\n);`);

    if (table.rlsEnabled) {
      lines.push(`ALTER TABLE ${qualified} ENABLE ROW LEVEL SECURITY;`);
    }

    const nonPkIndexes = [...table.indexes]
      .filter((i) => !i.isPrimary)
      .sort((a, b) => a.name.localeCompare(b.name));
    for (const idx of nonPkIndexes) {
      const uniqueSql = idx.isUnique ? "UNIQUE " : "";
      const colsSql = idx.columns
        .map((c) => (c === "(expr)" ? "/* expression */" : quotePgIdent(c)))
        .join(", ");
      const whereSql = idx.predicate ? ` WHERE ${idx.predicate}` : "";
      lines.push(
        `CREATE ${uniqueSql}INDEX ${quotePgIdent(idx.name)} ON ${qualified} USING ${idx.method} (${colsSql})${whereSql};`
      );
    }

    lines.push("");
  }

  return lines.join("\n");
}

export function exportPgDrizzle(snapshot: PgSnapshot): string {
  const lines: string[] = [
    `// ${EXPORT_HEADER_TEXT}`,
    `import { relations } from "drizzle-orm";`,
    `import {`,
    `  bigint, bigserial, boolean, customType, date, doublePrecision,`,
    `  integer, json, jsonb, numeric, pgEnum, pgSchema, pgTable,`,
    `  real, serial, smallint, text, timestamp, uuid, varchar,`,
    `} from "drizzle-orm/pg-core";`,
    "",
  ];

  const nonPublicSchemas = Array.from(
    new Set(
      snapshot.tables
        .map((t) => t.schema)
        .concat(snapshot.enums.map((e) => e.schema))
        .filter((s) => s !== "public")
    )
  ).sort((a, b) => a.localeCompare(b));

  for (const s of nonPublicSchemas) {
    lines.push(
      `export const ${toCamelCaseIdent(s)}Schema = pgSchema(${escapeTsString(s)});`
    );
  }
  if (nonPublicSchemas.length > 0) lines.push("");

  for (const e of [...snapshot.enums].sort((a, b) =>
    `${a.schema}.${a.name}`.localeCompare(`${b.schema}.${b.name}`)
  )) {
    const varName = `${toCamelCaseIdent(e.name)}Enum`;
    const vals = e.values.map(escapeTsString).join(", ");
    if (e.schema === "public") {
      lines.push(`export const ${varName} = pgEnum(${escapeTsString(e.name)}, [${vals}]);`);
    } else {
      lines.push(
        `export const ${varName} = ${toCamelCaseIdent(e.schema)}Schema.enum(${escapeTsString(e.name)}, [${vals}]);`
      );
    }
  }
  if (snapshot.enums.length > 0) lines.push("");

  const tableVarById = new Map<string, string>();
  for (const table of sortedTables(snapshot)) {
    const id = `${table.schema}.${table.name}`;
    const varName =
      table.schema === "public"
        ? toCamelCaseIdent(table.name)
        : `${toCamelCaseIdent(table.schema)}_${toCamelCaseIdent(table.name)}`;
    tableVarById.set(id, varName);

    const definer =
      table.schema === "public"
        ? `pgTable(${escapeTsString(table.name)}`
        : `${toCamelCaseIdent(table.schema)}Schema.table(${escapeTsString(table.name)}`;

    const pkCols = new Set(
      table.constraints
        .filter((c) => c.type === "PRIMARY KEY")
        .flatMap((c) => c.columns)
    );

    lines.push(`export const ${varName} = ${definer}, {`);
    for (const col of sortedColumns(table)) {
      const prop = toCamelCaseIdent(col.name);
      const { expr, unsupported } = mapPgTypeToDrizzleCall(col);
      const modifiers: string[] = [];
      if (!col.nullable) modifiers.push(".notNull()");
      if (pkCols.has(col.name) && pkCols.size === 1) {
        modifiers.push(".primaryKey()");
      }
      const comment = unsupported ? ` // unsupported: ${unsupported}` : "";
      lines.push(`  ${prop}: ${expr}${modifiers.join("")},${comment}`);
    }
    lines.push("});", "");
  }

  // Relations
  const relsByTable = new Map<string, typeof snapshot.relations>();
  for (const rel of [...snapshot.relations].sort((a, b) =>
    a.id.localeCompare(b.id)
  )) {
    const fromId = `${rel.fromSchema}.${rel.fromTable}`;
    const list = relsByTable.get(fromId) ?? [];
    list.push(rel);
    relsByTable.set(fromId, list);
  }

  for (const [fromId, rels] of relsByTable.entries()) {
    const fromVar = tableVarById.get(fromId);
    if (!fromVar) continue;
    lines.push(`export const ${fromVar}Relations = relations(${fromVar}, ({ one }) => ({`);
    for (const rel of rels) {
      const toVar = tableVarById.get(`${rel.toSchema}.${rel.toTable}`);
      if (!toVar) continue;
      const relProp = toCamelCaseIdent(rel.toTable);
      const firstFrom = rel.fromColumns[0] ?? "id";
      const firstTo = rel.toColumns[0] ?? "id";
      lines.push(
        `  ${relProp}: one(${toVar}, { fields: [${fromVar}.${toCamelCaseIdent(firstFrom)}], references: [${toVar}.${toCamelCaseIdent(firstTo)}] }),`
      );
    }
    lines.push("}));", "");
  }

  return lines.join("\n");
}

export function exportPgPrisma(snapshot: PgSnapshot): string {
  const lines: string[] = [
    `// ${EXPORT_HEADER_TEXT}`,
    "",
  ];

  for (const e of [...snapshot.enums].sort((a, b) =>
    `${a.schema}.${a.name}`.localeCompare(`${b.schema}.${b.name}`)
  )) {
    lines.push(`enum ${toPascalCaseIdent(e.name)} {`);
    for (const val of e.values) {
      lines.push(`  ${val}`);
    }
    lines.push("}", "");
  }

  for (const table of sortedTables(snapshot)) {
    if (table.kind === "view" || table.kind === "materialized_view") continue;
    const modelName = toPascalCaseIdent(
      table.schema === "public" ? table.name : `${table.schema}_${table.name}`
    );
    const pkCols = new Set(
      table.constraints
        .filter((c) => c.type === "PRIMARY KEY")
        .flatMap((c) => c.columns)
    );
    const uniqueCols = new Set(
      table.constraints
        .filter((c) => c.type === "UNIQUE" && c.columns.length === 1)
        .flatMap((c) => c.columns)
    );

    lines.push(`model ${modelName} {`);
    for (const col of sortedColumns(table)) {
      const fieldName = toCamelCaseIdent(col.name);
      const { prisma, unsupported } = mapPgTypeToPrisma(col.dataType);
      const optional = col.nullable ? "?" : "";
      const attrs: string[] = [];
      if (pkCols.has(col.name) && pkCols.size === 1) attrs.push("@id");
      if (uniqueCols.has(col.name)) attrs.push("@unique");
      if (fieldName !== col.name) attrs.push(`@map(${escapeTsString(col.name)})`);
      const comment = unsupported ? ` // unsupported: ${unsupported}` : "";
      lines.push(
        `  ${fieldName} ${prisma}${optional}${attrs.length > 0 ? ` ${attrs.join(" ")}` : ""}${comment}`
      );
    }

    if (pkCols.size > 1) {
      const pkFields = Array.from(pkCols).map(toCamelCaseIdent).join(", ");
      lines.push(`  @@id([${pkFields}])`);
    }
    lines.push(`  @@map(${escapeTsString(table.name)})`);
    lines.push("}", "");
  }

  return lines.join("\n");
}

export function exportPgTypeScript(snapshot: PgSnapshot): string {
  const lines: string[] = [`// ${EXPORT_HEADER_TEXT}`, ""];

  for (const e of [...snapshot.enums].sort((a, b) =>
    `${a.schema}.${a.name}`.localeCompare(`${b.schema}.${b.name}`)
  )) {
    const name = toPascalCaseIdent(e.name);
    const union = e.values.map(escapeTsString).join(" | ");
    lines.push(`export type ${name} = ${union};`, "");
  }

  for (const table of sortedTables(snapshot)) {
    const ifaceName = toPascalCaseIdent(
      table.schema === "public" ? table.name : `${table.schema}_${table.name}`
    );
    lines.push(`export interface ${ifaceName} {`);
    for (const col of sortedColumns(table)) {
      const prop = /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(col.name)
        ? col.name
        : escapeTsString(col.name);
      const { ts, unsupported } = mapPgTypeToTs(col.dataType);
      const nullUnion = col.nullable ? " | null" : "";
      const comment = unsupported ? ` // unsupported: ${unsupported}` : "";
      lines.push(`  ${prop}: ${ts}${nullUnion};${comment}`);
    }
    lines.push("}", "");
  }

  return lines.join("\n");
}
