import * as React from "react";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { CodeBlock } from "@/components/layout";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  exportMongoJson,
  exportMongoMarkdown,
  exportMongoMongoose,
  exportMongoTypeScript,
  exportPgDrizzle,
  exportPgJson,
  exportPgMarkdown,
  exportPgPrisma,
  exportPgSqlDdl,
  exportPgTypeScript,
} from "@/features/export";
import { reportClientActivity } from "@/features/inspector/report-activity";
import type {
  MongoCollectionSchema,
  MongoSnapshot,
} from "@/features/inspector/mongo/types";
import type { PgSnapshot } from "@/features/inspector/postgres/types";
import { saveTextFileNative } from "@/lib/tauri";

type PgExportFormat = "json" | "markdown" | "sql" | "drizzle" | "prisma" | "typescript";
type MongoExportFormat = "json" | "markdown" | "typescript" | "mongoose";

const PREVIEW_CHAR_LIMIT = 100_000;

const PG_FORMATS: ReadonlyArray<{ id: PgExportFormat; label: string; ext: string; lang: string }> = [
  { id: "sql", label: "SQL DDL", ext: "sql", lang: "sql" },
  { id: "drizzle", label: "Drizzle (pg-core)", ext: "ts", lang: "typescript" },
  { id: "prisma", label: "Prisma schema", ext: "prisma", lang: "prisma" },
  { id: "typescript", label: "TypeScript", ext: "ts", lang: "typescript" },
  { id: "markdown", label: "Markdown + ERD", ext: "md", lang: "markdown" },
  { id: "json", label: "JSON snapshot", ext: "json", lang: "json" },
];

const MONGO_FORMATS: ReadonlyArray<{ id: MongoExportFormat; label: string; ext: string; lang: string }> = [
  { id: "typescript", label: "TypeScript", ext: "ts", lang: "typescript" },
  { id: "mongoose", label: "Mongoose schema", ext: "ts", lang: "typescript" },
  { id: "markdown", label: "Markdown", ext: "md", lang: "markdown" },
  { id: "json", label: "JSON snapshot", ext: "json", lang: "json" },
];

export function ExportDialog({
  open,
  onOpenChange,
  pgSnapshot,
  mongoSnapshot,
  activeMongoSchema,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pgSnapshot: PgSnapshot | null;
  mongoSnapshot: MongoSnapshot | null;
  activeMongoSchema: MongoCollectionSchema | null;
}) {
  const [pgFormat, setPgFormat] = React.useState<PgExportFormat>("sql");
  const [mongoFormat, setMongoFormat] = React.useState<MongoExportFormat>("typescript");
  const [generated, setGenerated] = React.useState<{ key: string; text: string }>({ key: "", text: "" });

  const targetKey = pgSnapshot
    ? `pg:${pgFormat}:${pgSnapshot.database}:${pgSnapshot.durationMs}`
    : mongoSnapshot
      ? `mongo:${mongoFormat}:${mongoSnapshot.database}:${activeMongoSchema?.collection ?? ""}:${mongoSnapshot.durationMs}`
      : "";

  const isGenerating = open && targetKey !== "" && generated.key !== targetKey;
  const output = generated.key === targetKey ? generated.text : "";

  React.useEffect(() => {
    if (!open || !targetKey) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      let text = "";
      if (pgSnapshot) {
        switch (pgFormat) {
          case "json": text = exportPgJson(pgSnapshot); break;
          case "markdown": text = exportPgMarkdown(pgSnapshot); break;
          case "sql": text = exportPgSqlDdl(pgSnapshot); break;
          case "drizzle": text = exportPgDrizzle(pgSnapshot); break;
          case "prisma": text = exportPgPrisma(pgSnapshot); break;
          case "typescript": text = exportPgTypeScript(pgSnapshot); break;
        }
      } else if (mongoSnapshot) {
        switch (mongoFormat) {
          case "json": text = exportMongoJson(mongoSnapshot, activeMongoSchema); break;
          case "markdown": text = exportMongoMarkdown(mongoSnapshot, activeMongoSchema); break;
          case "typescript":
            text = activeMongoSchema
              ? exportMongoTypeScript(activeMongoSchema)
              : "// Select and sample a MongoDB collection first to generate TypeScript interfaces.";
            break;
          case "mongoose":
            text = activeMongoSchema
              ? exportMongoMongoose(activeMongoSchema)
              : "// Select and sample a MongoDB collection first to generate Mongoose schemas.";
            break;
        }
      }
      setGenerated({ key: targetKey, text });
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [activeMongoSchema, mongoFormat, mongoSnapshot, open, pgFormat, pgSnapshot, targetKey]);

  const activeMeta = pgSnapshot
    ? PG_FORMATS.find((f) => f.id === pgFormat)!
    : MONGO_FORMATS.find((f) => f.id === mongoFormat)!;

  const previewTruncated = output.length > PREVIEW_CHAR_LIMIT;
  const previewText = previewTruncated ? `${output.slice(0, PREVIEW_CHAR_LIMIT)}\n\n… (preview truncated; download full file)` : output;

  const handleDownload = React.useCallback(async () => {
    const dbName = pgSnapshot?.database ?? mongoSnapshot?.database ?? "schema";
    const filename = `${dbName}-${activeMeta.id}.${activeMeta.ext}`;
    const saved = await saveTextFileNative(filename, output);
    if (saved) {
      toast.success(`Saved ${filename}`);
      reportClientActivity({
        event: "inspector.export.downloaded",
        engine: pgSnapshot ? "postgres" : "mongo",
        reason: "export_download",
        format: activeMeta.id,
      });
    }
  }, [activeMeta.ext, activeMeta.id, mongoSnapshot?.database, output, pgSnapshot]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[85vh] flex-col sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Export schema</DialogTitle>
          <DialogDescription>
            Generate code or documentation directly from the introspected metadata snapshot.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
          <div className="flex flex-wrap gap-1.5">
            {pgSnapshot
              ? PG_FORMATS.map((fmt) => (
                  <Button
                    key={fmt.id}
                    type="button"
                    size="xs"
                    variant={pgFormat === fmt.id ? "default" : "outline"}
                    onClick={() => setPgFormat(fmt.id)}
                  >
                    {fmt.label}
                  </Button>
                ))
              : MONGO_FORMATS.map((fmt) => (
                  <Button
                    key={fmt.id}
                    type="button"
                    size="xs"
                    variant={mongoFormat === fmt.id ? "default" : "outline"}
                    onClick={() => setMongoFormat(fmt.id)}
                  >
                    {fmt.label}
                  </Button>
                ))}
          </div>
          <Button type="button" size="sm" disabled={isGenerating || !output} onClick={() => void handleDownload()}>
            <Download className="size-3.5" aria-hidden="true" />
            <span>Save file</span>
          </Button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {isGenerating ? (
            <p className="py-8 text-center font-mono text-xs text-muted-foreground">Generating export...</p>
          ) : (
            <CodeBlock language={activeMeta.lang} code={previewText} />
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
