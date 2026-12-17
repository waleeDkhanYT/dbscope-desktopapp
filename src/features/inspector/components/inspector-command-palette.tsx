"use client";

import * as React from "react";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import type {
  MongoCollectionSchema,
  MongoSnapshot,
} from "@/features/inspector/mongo/types";
import type { PgSnapshot } from "@/features/inspector/postgres/types";

export function InspectorCommandPalette({
  open,
  onOpenChange,
  pgSnapshot,
  mongoSnapshot,
  mongoCollectionSchemas,
  onSelectPgTable,
  onSelectMongoCollection,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pgSnapshot: PgSnapshot | null;
  mongoSnapshot: MongoSnapshot | null;
  mongoCollectionSchemas: Record<string, MongoCollectionSchema>;
  onSelectPgTable: (tableId: string) => void;
  onSelectMongoCollection: (collectionName: string) => void;
}) {
  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        onOpenChange(!open);
        return;
      }
      if (event.key === "/" && !event.metaKey && !event.ctrlKey && !event.altKey) {
        const active = document.activeElement;
        const tag = active?.tagName.toLowerCase();
        if (
          tag === "input" ||
          tag === "textarea" ||
          tag === "select" ||
          (active instanceof HTMLElement && active.isContentEditable)
        ) {
          return;
        }
        event.preventDefault();
        onOpenChange(true);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onOpenChange, open]);

  return (
    <CommandDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Search schema"
      description="Search tables, columns, collections, or inferred fields."
    >
      <CommandInput placeholder="Search tables, columns, collections, fields..." />
      <CommandList>
        <CommandEmpty>No matching objects found.</CommandEmpty>

        {pgSnapshot ? (
          <>
            <CommandGroup heading="PostgreSQL Tables">
              {pgSnapshot.tables.map((t) => {
                const tableId = `${t.schema}.${t.name}`;
                return (
                  <CommandItem
                    key={tableId}
                    value={`table ${tableId}`}
                    onSelect={() => {
                      onSelectPgTable(tableId);
                      onOpenChange(false);
                    }}
                  >
                    <span className="font-mono text-xs">{tableId}</span>
                    <span className="ml-auto font-mono text-[11px] text-muted-foreground">
                      {t.kind}
                    </span>
                  </CommandItem>
                );
              })}
            </CommandGroup>

            <CommandGroup heading="PostgreSQL Columns">
              {pgSnapshot.tables.flatMap((t) => {
                const tableId = `${t.schema}.${t.name}`;
                return t.columns.slice(0, 40).map((col) => (
                  <CommandItem
                    key={`${tableId}.${col.name}`}
                    value={`column ${tableId}.${col.name} ${col.dataType}`}
                    onSelect={() => {
                      onSelectPgTable(tableId);
                      onOpenChange(false);
                    }}
                  >
                    <span className="font-mono text-xs">
                      {tableId}.{col.name}
                    </span>
                    <span className="ml-auto font-mono text-[11px] text-muted-foreground">
                      {col.dataType}
                    </span>
                  </CommandItem>
                ));
              })}
            </CommandGroup>
          </>
        ) : null}

        {mongoSnapshot ? (
          <>
            <CommandGroup heading="MongoDB Collections">
              {mongoSnapshot.collections.map((c) => (
                <CommandItem
                  key={c.name}
                  value={`collection ${c.name}`}
                  onSelect={() => {
                    onSelectMongoCollection(c.name);
                    onOpenChange(false);
                  }}
                >
                  <span className="font-mono text-xs">{c.name}</span>
                  <span className="ml-auto font-mono text-[11px] text-muted-foreground">
                    {c.type}
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>

            <CommandGroup heading="Inferred MongoDB Fields">
              {Object.values(mongoCollectionSchemas).flatMap((schema) =>
                schema.fields.slice(0, 60).map((f) => (
                  <CommandItem
                    key={`${schema.collection}.${f.path}`}
                    value={`field ${schema.collection}.${f.path}`}
                    onSelect={() => {
                      onSelectMongoCollection(schema.collection);
                      onOpenChange(false);
                    }}
                  >
                    <span className="font-mono text-xs">
                      {schema.collection}.{f.path}
                    </span>
                    <span className="ml-auto font-mono text-[11px] text-muted-foreground">
                      {f.presencePercentage}%
                    </span>
                  </CommandItem>
                ))
              )}
            </CommandGroup>
          </>
        ) : null}
      </CommandList>
    </CommandDialog>
  );
}
