import type { PgColumn, PgTable } from "@/features/inspector/postgres/types";

export interface SampleRow {
  rowIndex: number;
  values: Record<string, unknown>;
}

function sampleValueForColumn(
  col: PgColumn,
  rowIndex: number
): unknown {
  // Show an explicit NULL on row 4 for nullable non-PK columns without defaults
  if (col.nullable && !col.defaultValue && !col.identity && rowIndex === 3) {
    return null;
  }

  const name = col.name.toLowerCase();
  const dtype = col.dataType.toLowerCase();
  const n = rowIndex + 1;

  if (dtype.includes("bool")) {
    return rowIndex % 2 === 0;
  }

  if (dtype.includes("uuid")) {
    return `550e8400-e29b-41d4-a716-44665544000${n}`;
  }

  if (dtype.includes("json")) {
    return {
      id: n,
      source: rowIndex % 2 === 0 ? "web" : "api",
      active: rowIndex % 2 === 0,
    };
  }

  if (dtype.endsWith("[]") || dtype.startsWith("_") || dtype.includes("array")) {
    if (dtype.includes("int") || dtype.includes("num")) {
      return [n * 10, n * 10 + 5];
    }
    return [`tag_${n}`, "sample"];
  }

  if (
    dtype.includes("int") ||
    dtype.includes("serial")
  ) {
    if (name.includes("port")) return 5432;
    if (name.includes("limit") || name.includes("quota")) return 50;
    if (name.includes("count") || name.includes("total")) return n * 12;
    return n;
  }

  if (
    dtype.includes("numeric") ||
    dtype.includes("decimal") ||
    dtype.includes("real") ||
    dtype.includes("double") ||
    dtype.includes("float") ||
    dtype.includes("money")
  ) {
    return Number((n * 24.5).toFixed(2));
  }

  if (dtype.includes("timestamp") || dtype.includes("timestamptz")) {
    const day = String(10 + n).padStart(2, "0");
    return `2026-12-${day}T09:${String(n * 10).padStart(2, "0")}:00Z`;
  }

  if (dtype === "date") {
    const day = String(10 + n).padStart(2, "0");
    return `2026-12-${day}`;
  }

  if (dtype.includes("time")) {
    return `09:${String(n * 10).padStart(2, "0")}:00`;
  }

  if (dtype.includes("inet") || dtype.includes("cidr")) {
    return `203.0.113.${10 + n}`;
  }

  if (dtype.includes("bytea")) {
    return `\\x646273636f70650${n}`;
  }

  // Text / varchar / char / citext / enum semantics by column name
  if (name.includes("email")) {
    const names = ["alice", "bob", "carol", "dave", "erin"];
    return `${names[rowIndex % names.length]}@example.com`;
  }
  if (name === "role") {
    const roles = ["admin", "member", "member", "viewer", "member"];
    return roles[rowIndex % roles.length];
  }
  if (name === "status" || name.endsWith("_status")) {
    const statuses = ["active", "pending", "active", "completed", "active"];
    return statuses[rowIndex % statuses.length];
  }
  if (name.includes("password") || name.includes("secret") || name.includes("hash")) {
    return "$argon2id$v=19$…redacted";
  }
  if (name.includes("token")) {
    return `tok_sample_000${n}`;
  }
  if (name.includes("slug")) {
    return `sample-record-${n}`;
  }
  if (name.includes("url") || name.includes("uri")) {
    return `https://example.com/items/${n}`;
  }
  if (name.includes("phone")) {
    return `+1-555-010${n}`;
  }
  if (name === "name" || name.endsWith("_name") || name === "title") {
    const labels = ["Alpha", "Beta", "Gamma", "Delta", "Epsilon"];
    return `${labels[rowIndex % labels.length]} ${n}`;
  }
  if (name === "id" || name.endsWith("_id")) {
    return `rec_000${n}`;
  }

  return `sample_${col.name}_${n}`;
}

export function generateSampleRows(
  table: PgTable,
  rowCount = 5
): SampleRow[] {
  const rows: SampleRow[] = [];
  for (let i = 0; i < rowCount; i++) {
    const entries = table.columns.map(
      (col) => [col.name, sampleValueForColumn(col, i)] as const
    );
    rows.push({
      rowIndex: i,
      values: Object.fromEntries(entries),
    });
  }
  return rows;
}
