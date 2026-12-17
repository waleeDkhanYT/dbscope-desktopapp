export interface MongoIndexKey {
  field: string;
  direction: string;
}

export interface MongoIndexInfo {
  name: string;
  keys: MongoIndexKey[];
  unique: boolean;
  sparse: boolean;
  partialFilterKeys: string[];
  expireAfterSeconds: number | null;
}

export interface MongoCollectionOptions {
  validator: Record<string, unknown> | null;
  validationLevel: string | null;
  validationAction: string | null;
  timeField: string | null;
  metaField: string | null;
  granularity: string | null;
}

export interface MongoCollectionInfo {
  name: string;
  type: "collection" | "view" | "timeseries";
  capped: boolean;
  options: MongoCollectionOptions;
  indexes: MongoIndexInfo[];
  estimatedDocumentCount: number | null;
  storageSizeBytes: number | null;
  avgObjSizeBytes: number | null;
}

export interface MongoSnapshot {
  engine: "mongo";
  database: string;
  databases: string[];
  listingRestricted: boolean;
  collections: MongoCollectionInfo[];
  warnings: string[];
  durationMs: number;
}

export interface MongoTypeShare {
  type: string;
  percentage: number;
}

export interface MongoInferredRef {
  targetCollection: string;
  confidence: "inferred, unverified";
}

export interface MongoInferredField {
  path: string;
  types: MongoTypeShare[];
  presencePercentage: number;
  required: boolean;
  arrayElementTypes: MongoTypeShare[];
  inferredReference?: MongoInferredRef;
}

export interface MongoCollectionSchema {
  database: string;
  collection: string;
  sampled: number;
  totalEstimate: number | null;
  truncated: boolean;
  maxDepth: number;
  maxFields: number;
  fields: MongoInferredField[];
  warnings: string[];
  durationMs: number;
}
