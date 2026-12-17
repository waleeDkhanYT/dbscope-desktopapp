import {
  escapeTsString,
  EXPORT_HEADER_TEXT,
  toPascalCaseIdent,
} from "./identifiers";
import type {
  MongoCollectionSchema,
  MongoInferredField,
  MongoSnapshot,
} from "@/features/inspector/mongo/types";

function mapBsonTypeToTs(
  bsonType: string,
  elementTypes: ReadonlyArray<{ type: string }>
): { ts: string; unsupported?: string } {
  switch (bsonType) {
    case "String":
    case "ObjectId":
    case "Decimal128":
      return { ts: "string" };
    case "Int32":
    case "Double":
    case "Long":
    case "Number":
      return { ts: "number" };
    case "Boolean":
      return { ts: "boolean" };
    case "Date":
      return { ts: "Date" };
    case "Null":
      return { ts: "null" };
    case "Binary":
      return { ts: "Uint8Array" };
    case "RegExp":
      return { ts: "RegExp" };
    case "Object":
      return { ts: "Record<string, unknown>" };
    case "Array": {
      if (elementTypes.length === 0) return { ts: "unknown[]" };
      const mapped = elementTypes.map(
        (e) => mapBsonTypeToTs(e.type, []).ts
      );
      const unique = Array.from(new Set(mapped));
      const union = unique.length > 1 ? `(${unique.join(" | ")})` : (unique[0] ?? "unknown");
      return { ts: `${union}[]` };
    }
    default:
      return { ts: "unknown", unsupported: bsonType };
  }
}

function mapBsonTypeToMongoose(bsonType: string): {
  mongooseType: string;
  unsupported?: string;
} {
  switch (bsonType) {
    case "String":
      return { mongooseType: "String" };
    case "Int32":
    case "Double":
    case "Long":
    case "Number":
      return { mongooseType: "Number" };
    case "Boolean":
      return { mongooseType: "Boolean" };
    case "Date":
      return { mongooseType: "Date" };
    case "ObjectId":
      return { mongooseType: "Schema.Types.ObjectId" };
    case "Decimal128":
      return { mongooseType: "Schema.Types.Decimal128" };
    case "Binary":
      return { mongooseType: "Buffer" };
    case "Object":
      return { mongooseType: "Schema.Types.Mixed" };
    case "Array":
      return { mongooseType: "[Schema.Types.Mixed]" };
    default:
      return { mongooseType: "Schema.Types.Mixed", unsupported: bsonType };
  }
}

export function exportMongoJson(
  snapshot: MongoSnapshot,
  collectionSchema?: MongoCollectionSchema | null
): string {
  return JSON.stringify(
    {
      notice: EXPORT_HEADER_TEXT,
      overview: snapshot,
      ...(collectionSchema ? { collectionSchema } : {}),
    },
    null,
    2
  );
}

export function exportMongoMarkdown(
  snapshot: MongoSnapshot,
  collectionSchema?: MongoCollectionSchema | null
): string {
  const lines: string[] = [
    `<!-- ${EXPORT_HEADER_TEXT} -->`,
    `# MongoDB Database: ${snapshot.database}`,
    "",
    `- Collections: ${snapshot.collections.length}`,
    `- Listing restricted: ${snapshot.listingRestricted ? "yes" : "no"}`,
    "",
  ];

  const sortedCols = [...snapshot.collections].sort((a, b) =>
    a.name.localeCompare(b.name)
  );

  for (const col of sortedCols) {
    lines.push(`## ${col.name} (${col.type})`, "");
    if (col.estimatedDocumentCount !== null) {
      lines.push(`- Estimated documents: ${col.estimatedDocumentCount}`);
    }
    if (col.indexes.length > 0) {
      lines.push("- Indexes:");
      for (const idx of [...col.indexes].sort((a, b) =>
        a.name.localeCompare(b.name)
      )) {
        const keys = idx.keys.map((k) => `${k.field}: ${k.direction}`).join(", ");
        lines.push(`  - \`${idx.name}\`: { ${keys} }${idx.unique ? " (unique)" : ""}`);
      }
    }
    lines.push("");
  }

  if (collectionSchema) {
    lines.push(
      `## Inferred Schema: ${collectionSchema.collection}`,
      "",
      `Sampled ${collectionSchema.sampled} documents (probabilistic).`,
      "",
      "| Path | Types | Presence | Required |",
      "| --- | --- | --- | --- |"
    );
    for (const field of [...collectionSchema.fields].sort((a, b) =>
      a.path.localeCompare(b.path)
    )) {
      const typesStr = field.types
        .map((t) => `${t.type} (${t.percentage}%)`)
        .join(", ");
      lines.push(
        `| \`${field.path}\` | ${typesStr} | ${field.presencePercentage}% | ${field.required ? "yes" : "no"} |`
      );
    }
    lines.push("");
  }

  return lines.join("\n");
}

export function exportMongoTypeScript(schema: MongoCollectionSchema): string {
  const ifaceName = toPascalCaseIdent(schema.collection);
  const lines: string[] = [
    `// ${EXPORT_HEADER_TEXT}`,
    `// Inferred from ${schema.sampled} sampled documents.`,
    "",
    `export interface ${ifaceName}Document {`,
  ];

  const topLevelFields = [...schema.fields]
    .filter((f) => !f.path.includes("."))
    .sort((a, b) => a.path.localeCompare(b.path));

  for (const field of topLevelFields) {
    const prop = /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(field.path)
      ? field.path
      : escapeTsString(field.path);
    const optional = field.required ? "" : "?";
    const unsupportedTypes: string[] = [];
    const mapped = field.types.map((t) => {
      const res = mapBsonTypeToTs(t.type, field.arrayElementTypes);
      if (res.unsupported) unsupportedTypes.push(res.unsupported);
      return res.ts;
    });
    const union = Array.from(new Set(mapped)).join(" | ") || "unknown";
    const comment =
      unsupportedTypes.length > 0
        ? ` // unsupported: ${unsupportedTypes.join(", ")}`
        : field.inferredReference
          ? ` // ref: ${field.inferredReference.targetCollection} (${field.inferredReference.confidence})`
          : "";
    lines.push(`  ${prop}${optional}: ${union};${comment}`);
  }

  lines.push("}", "");
  return lines.join("\n");
}

function renderMongooseField(field: MongoInferredField): string {
  const prop = /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(field.path)
    ? field.path
    : escapeTsString(field.path);

  const nonNullTypes = field.types.filter((t) => t.type !== "Null");
  const isMixed = nonNullTypes.length > 1;
  const primary = nonNullTypes[0]?.type ?? "Unknown";

  let mongooseType = "Schema.Types.Mixed";
  let unsupported: string | undefined;

  if (!isMixed) {
    const mapped = mapBsonTypeToMongoose(primary);
    mongooseType = mapped.mongooseType;
    unsupported = mapped.unsupported;
  }

  const refComment = field.inferredReference
    ? ` /* ref: ${field.inferredReference.targetCollection} (${field.inferredReference.confidence}) */`
    : "";
  const mixedComment = isMixed
    ? ` /* mixed: ${nonNullTypes.map((t) => t.type).join(" | ")} */`
    : "";
  const unsupportedComment = unsupported
    ? ` /* unsupported: ${unsupported} */`
    : "";

  return `  ${prop}: { type: ${mongooseType}, required: ${field.required} },${refComment}${mixedComment}${unsupportedComment}`;
}

export function exportMongoMongoose(schema: MongoCollectionSchema): string {
  const modelName = toPascalCaseIdent(schema.collection);
  const lines: string[] = [
    `// ${EXPORT_HEADER_TEXT}`,
    `// Inferred from ${schema.sampled} sampled documents.`,
    `import { Schema, model } from "mongoose";`,
    "",
    `export const ${modelName}Schema = new Schema({`,
  ];

  const topLevelFields = [...schema.fields]
    .filter((f) => !f.path.includes("."))
    .sort((a, b) => a.path.localeCompare(b.path));

  for (const field of topLevelFields) {
    lines.push(renderMongooseField(field));
  }

  lines.push(
    "});",
    "",
    `export const ${modelName}Model = model(${escapeTsString(schema.collection)}, ${modelName}Schema);`,
    ""
  );
  return lines.join("\n");
}
