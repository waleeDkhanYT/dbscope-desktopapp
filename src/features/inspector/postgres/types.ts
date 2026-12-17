export interface PgColumn {
  name: string;
  ordinal: number;
  dataType: string;
  nullable: boolean;
  defaultValue: string | null;
  identity: "always" | "by_default" | null;
  generated: "stored" | null;
  collation: string | null;
  comment: string | null;
}

export interface PgConstraint {
  name: string;
  type: "PRIMARY KEY" | "FOREIGN KEY" | "UNIQUE" | "CHECK" | "EXCLUSION";
  columns: string[];
  definition: string;
  foreignTableSchema: string | null;
  foreignTableName: string | null;
  foreignColumns: string[];
  onUpdate: string | null;
  onDelete: string | null;
}

export interface PgIndex {
  name: string;
  method: string;
  columns: string[];
  isUnique: boolean;
  isPrimary: boolean;
  predicate: string | null;
  sizeBytes: number;
}

export interface PgTrigger {
  name: string;
  timing: string;
  events: string[];
  functionName: string;
}

export interface PgPolicy {
  name: string;
  command: string;
  permissive: boolean;
  roles: string[];
}

export interface PgTable {
  schema: string;
  name: string;
  kind: "table" | "view" | "materialized_view" | "partitioned_table";
  comment: string | null;
  rowEstimate: number;
  tableBytes: number;
  indexBytes: number;
  totalBytes: number;
  rlsEnabled: boolean;
  columns: PgColumn[];
  constraints: PgConstraint[];
  indexes: PgIndex[];
  triggers: PgTrigger[];
  policies: PgPolicy[];
}

export interface PgRelation {
  id: string;
  constraintName: string;
  fromSchema: string;
  fromTable: string;
  fromColumns: string[];
  toSchema: string;
  toTable: string;
  toColumns: string[];
  onUpdate: string | null;
  onDelete: string | null;
}

export interface PgSchemaInfo {
  name: string;
  comment: string | null;
}

export interface PgEnum {
  schema: string;
  name: string;
  values: string[];
}

export interface PgDomain {
  schema: string;
  name: string;
  dataType: string;
  nullable: boolean;
  defaultValue: string | null;
}

export interface PgExtension {
  schema: string;
  name: string;
  version: string;
}

export interface PgSequence {
  schema: string;
  name: string;
  dataType: string;
  ownedByTable: string | null;
  ownedByColumn: string | null;
}

export interface PgSnapshot {
  engine: "postgres";
  database: string;
  schemas: PgSchemaInfo[];
  tables: PgTable[];
  relations: PgRelation[];
  enums: PgEnum[];
  domains: PgDomain[];
  extensions: PgExtension[];
  sequences: PgSequence[];
  caps: {
    maxTables: number;
    maxColumns: number;
    tableCount: number;
    columnCount: number;
    truncated: boolean;
  };
  warnings: string[];
  durationMs: number;
}
