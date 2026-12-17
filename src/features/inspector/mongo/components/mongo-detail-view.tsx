"use client";

import * as React from "react";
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
import type {
  MongoCollectionInfo,
  MongoCollectionSchema,
  MongoIndexInfo,
  MongoInferredField,
  MongoSnapshot,
} from "@/features/inspector/mongo/types";
import { formatBytes, formatCount } from "@/lib/format";

const PAGE_SIZE = 50;

export function MongoDetailView({
  snapshot,
  selectedCollectionName,
  collectionSchema,
  isLoadingSchema,
  onLoadSchema,
  onSelectCollection,
}: {
  snapshot: MongoSnapshot;
  selectedCollectionName: string | null;
  collectionSchema: MongoCollectionSchema | null;
  isLoadingSchema: boolean;
  onLoadSchema: (collection: string, sampleSize: number) => void;
  onSelectCollection: (collection: string) => void;
}) {
  const [sampleSize, setSampleSize] = React.useState<number>(200);
  const [pageState, setPageState] = React.useState<{
    key: string;
    page: number;
  }>({ key: "", page: 0 });

  const selectedCollection = React.useMemo<MongoCollectionInfo | null>(
    () =>
      snapshot.collections.find((c) => c.name === selectedCollectionName) ??
      null,
    [selectedCollectionName, snapshot.collections]
  );

  const currentKey = selectedCollectionName ?? "";
  const fieldPage = pageState.key === currentKey ? pageState.page : 0;
  const setFieldPage = React.useCallback(
    (updater: (prev: number) => number) => {
      setPageState((prev) => ({
        key: currentKey,
        page: updater(prev.key === currentKey ? prev.page : 0),
      }));
    },
    [currentKey]
  );

  if (!selectedCollection) {
    return (
      <EmptyState
        title="Select a collection"
        description="Choose a collection from the left sidebar to inspect indexes, validators, and inferred fields."
      />
    );
  }

  const fields = collectionSchema?.fields ?? [];
  const pagedFields = fields.slice(
    fieldPage * PAGE_SIZE,
    (fieldPage + 1) * PAGE_SIZE
  );
  const totalFieldPages = Math.max(1, Math.ceil(fields.length / PAGE_SIZE));

  const inferredReferences = fields.filter((f) => Boolean(f.inferredReference));

  const fieldCols: DataTableColumn<MongoInferredField>[] = [
    {
      key: "path",
      header: "Field path",
      render: (row) => {
        const depth = Math.max(0, row.path.split(".").length - 1);
        return (
          <div
            className="flex items-center gap-1.5 font-mono text-xs"
            style={{ paddingLeft: `${depth * 14}px` }}
          >
            <span className="font-medium text-foreground">{row.path}</span>
            <CopyIdentButton value={row.path} />
          </div>
        );
      },
    },
    {
      key: "types",
      header: "Types",
      render: (row) => (
        <div className="flex flex-wrap items-center gap-1">
          {row.types.map((t) => (
            <TypeBadge
              key={t.type}
              label={`${t.type} ${t.percentage}%`}
            />
          ))}
          {row.arrayElementTypes.length > 0 ? (
            <span className="font-mono text-[11px] text-muted-foreground">
              [
              {row.arrayElementTypes
                .map((e) => `${e.type} ${e.percentage}%`)
                .join(", ")}
              ]
            </span>
          ) : null}
        </div>
      ),
    },
    {
      key: "presence",
      header: "Presence",
      render: (row) => (
        <div className="flex items-center gap-2">
          <div
            aria-hidden="true"
            className="h-1.5 w-20 overflow-hidden rounded-[2px] bg-muted"
          >
            <div
              className="h-full bg-foreground/70"
              style={{ width: `${row.presencePercentage}%` }}
            />
          </div>
          <span className="font-mono text-xs tabular-nums text-muted-foreground">
            {row.presencePercentage}%
          </span>
        </div>
      ),
    },
    {
      key: "req",
      header: "Status",
      render: (row) => (
        <span className="font-mono text-xs text-muted-foreground">
          {row.required ? "required" : "optional"}
        </span>
      ),
    },
  ];

  const indexCols: DataTableColumn<MongoIndexInfo>[] = [
    {
      key: "name",
      header: "Index",
      render: (idx) => <span className="font-mono text-xs">{idx.name}</span>,
    },
    {
      key: "keys",
      header: "Keys",
      render: (idx) => (
        <span className="font-mono text-xs">
          {idx.keys.map((k) => `${k.field}: ${k.direction}`).join(", ")}
        </span>
      ),
    },
    {
      key: "flags",
      header: "Options",
      render: (idx) => (
        <span className="font-mono text-xs text-muted-foreground">
          {[
            idx.unique ? "unique" : "",
            idx.sparse ? "sparse" : "",
            idx.expireAfterSeconds !== null
              ? `TTL ${idx.expireAfterSeconds}s`
              : "",
            idx.partialFilterKeys.length > 0
              ? `partial(${idx.partialFilterKeys.join(", ")})`
              : "",
          ]
            .filter(Boolean)
            .join(" · ") || "—"}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
        <div className="flex items-center gap-2">
          <h2 className="font-mono text-base font-semibold text-foreground">
            {snapshot.database}.{selectedCollection.name}
          </h2>
          <CopyIdentButton value={selectedCollection.name} />
          <TypeBadge label={selectedCollection.type} category="other" />
          {selectedCollection.capped ? (
            <TypeBadge label="capped" category="other" />
          ) : null}
        </div>
        <div className="flex items-center gap-3 font-mono text-xs tabular-nums text-muted-foreground">
          {selectedCollection.estimatedDocumentCount !== null ? (
            <span>
              ~{formatCount(selectedCollection.estimatedDocumentCount)} docs
            </span>
          ) : null}
          {selectedCollection.storageSizeBytes !== null ? (
            <span>{formatBytes(selectedCollection.storageSizeBytes)}</span>
          ) : null}
          {selectedCollection.avgObjSizeBytes !== null ? (
            <span>avg {formatBytes(selectedCollection.avgObjSizeBytes)}</span>
          ) : null}
        </div>
      </div>

      <Tabs defaultValue="fields">
        <TabsList>
          <TabsTrigger value="fields">
            Inferred fields ({fields.length})
          </TabsTrigger>
          <TabsTrigger value="indexes">
            Indexes ({selectedCollection.indexes.length})
          </TabsTrigger>
          <TabsTrigger value="validator">Validator</TabsTrigger>
          <TabsTrigger value="references">
            Possible references ({inferredReferences.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="fields" className="mt-3 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[6px] border border-border bg-surface px-3 py-2 text-xs">
            <p className="text-muted-foreground">
              {collectionSchema ? (
                <>
                  Inferred from{" "}
                  <span className="font-mono font-medium text-foreground tabular-nums">
                    {formatCount(collectionSchema.sampled)}
                  </span>{" "}
                  documents
                  {collectionSchema.totalEstimate !== null ? (
                    <>
                      {" "}
                      (of ~
                      <span className="font-mono tabular-nums">
                        {formatCount(collectionSchema.totalEstimate)}
                      </span>{" "}
                      estimated)
                    </>
                  ) : null}
                  . Results are probabilistic; no document values are returned.
                </>
              ) : (
                "Sample documents on demand to infer field paths, types, and presence."
              )}
            </p>
            <div className="flex items-center gap-2">
              <label className="flex items-center gap-1.5 text-muted-foreground">
                <span>Sample</span>
                <select
                  aria-label="Sample document count"
                  value={sampleSize}
                  onChange={(e) => setSampleSize(Number(e.target.value))}
                  className="h-7 rounded-[4px] border border-border bg-background px-2 font-mono text-xs text-foreground"
                >
                  <option value={200}>200</option>
                  <option value={500}>500</option>
                  <option value={1000}>1,000</option>
                </select>
              </label>
              <Button
                type="button"
                variant="outline"
                size="xs"
                disabled={isLoadingSchema}
                onClick={() => onLoadSchema(selectedCollection.name, sampleSize)}
              >
                {isLoadingSchema ? "Sampling..." : "Sample schema"}
              </Button>
            </div>
          </div>

          {collectionSchema?.warnings.length ? (
            <div className="rounded-[4px] border border-warning/40 bg-surface px-3 py-2 text-xs text-warning">
              {collectionSchema.warnings.join(" ")}
            </div>
          ) : null}

          <DataTable
            columns={fieldCols}
            rows={pagedFields}
            getRowKey={(f) => f.path}
            isLoading={isLoadingSchema}
            emptyTitle="No inferred fields"
            emptyDescription="Run sampling or verify the collection contains documents."
          />

          {totalFieldPages > 1 ? (
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span className="font-mono tabular-nums">
                Page {fieldPage + 1} of {totalFieldPages}
              </span>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  disabled={fieldPage === 0}
                  onClick={() => setFieldPage((p) => Math.max(0, p - 1))}
                >
                  Previous
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  disabled={fieldPage + 1 >= totalFieldPages}
                  onClick={() => setFieldPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          ) : null}
        </TabsContent>

        <TabsContent value="indexes" className="mt-3">
          <DataTable
            columns={indexCols}
            rows={selectedCollection.indexes}
            getRowKey={(i) => i.name}
            emptyTitle="No indexes"
            emptyDescription="No indexes were returned for this collection."
          />
        </TabsContent>

        <TabsContent value="validator" className="mt-3 space-y-3">
          {selectedCollection.options.validator ? (
            <>
              <div className="flex gap-4 font-mono text-xs text-muted-foreground">
                <span>
                  Level: {selectedCollection.options.validationLevel ?? "default"}
                </span>
                <span>
                  Action: {selectedCollection.options.validationAction ?? "default"}
                </span>
              </div>
              <CodeBlock
                language="json"
                code={JSON.stringify(selectedCollection.options.validator, null, 2)}
              />
            </>
          ) : (
            <EmptyState
              title="No validator configured"
              description="This collection does not define a $jsonSchema or document validator."
            />
          )}
        </TabsContent>

        <TabsContent value="references" className="mt-3">
          {inferredReferences.length === 0 ? (
            <EmptyState
              title="No possible references detected"
              description="No ObjectId fields matched naming heuristics (*Id / *_id) against existing collections."
            />
          ) : (
            <div className="divide-y divide-border rounded-[6px] border border-border bg-surface">
              {inferredReferences.map((field) => (
                <div
                  key={field.path}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 font-mono text-xs"
                >
                  <div>
                    <span className="font-medium text-foreground">
                      {field.path}
                    </span>
                    <span className="mx-2 text-muted-foreground">→</span>
                    <button
                      type="button"
                      onClick={() =>
                        onSelectCollection(
                          field.inferredReference?.targetCollection ?? ""
                        )
                      }
                      className="text-accent underline-offset-4 hover:underline"
                    >
                      {field.inferredReference?.targetCollection}
                    </button>
                  </div>
                  <TypeBadge
                    label={
                      field.inferredReference?.confidence ??
                      "inferred, unverified"
                    }
                    category="other"
                  />
                </div>
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
