"use client";

import * as React from "react";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import type { MongoSnapshot } from "@/features/inspector/mongo/types";
import { formatCount } from "@/lib/format";
import { cn } from "@/lib/utils";

export function MongoSidebarTree({
  snapshot,
  selectedCollection,
  onSelectCollection,
  onSwitchDatabase,
  isBusy,
}: {
  snapshot: MongoSnapshot;
  selectedCollection: string | null;
  onSelectCollection: (collectionName: string) => void;
  onSwitchDatabase: (database: string) => void;
  isBusy: boolean;
}) {
  const [filter, setFilter] = React.useState("");
  const normalized = filter.trim().toLowerCase();

  const filtered = React.useMemo(
    () =>
      snapshot.collections.filter(
        (c) => !normalized || c.name.toLowerCase().includes(normalized)
      ),
    [normalized, snapshot.collections]
  );

  const handleKeyDown = React.useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      event.preventDefault();
      const idx = filtered.findIndex((c) => c.name === selectedCollection);
      const delta = event.key === "ArrowDown" ? 1 : -1;
      const nextIdx = Math.max(
        0,
        Math.min(filtered.length - 1, (idx === -1 ? 0 : idx) + delta)
      );
      const target = filtered.at(nextIdx);
      if (target) {
        onSelectCollection(target.name);
      }
    },
    [filtered, onSelectCollection, selectedCollection]
  );

  return (
    <div className="flex h-full flex-col">
      <div className="space-y-2 border-b border-border p-2.5">
        <div className="space-y-1">
          <label
            htmlFor="mongo-db-select"
            className="block text-[11px] font-medium text-muted-foreground"
          >
            Database
            {snapshot.listingRestricted ? " (listing restricted)" : ""}
          </label>
          <select
            id="mongo-db-select"
            disabled={isBusy || snapshot.databases.length <= 1}
            value={snapshot.database}
            onChange={(e) => onSwitchDatabase(e.target.value)}
            className="h-7 w-full rounded-[4px] border border-border bg-background px-2 font-mono text-xs text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none disabled:opacity-60"
          >
            {snapshot.databases.map((dbName) => (
              <option key={dbName} value={dbName}>
                {dbName}
              </option>
            ))}
          </select>
        </div>

        <div className="relative">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-2 left-2.5 size-3.5 text-muted-foreground"
          />
          <Input
            type="search"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter collections..."
            aria-label="Filter MongoDB collections"
            className="h-7 pl-8 text-xs"
          />
        </div>
      </div>

      <div
        role="tree"
        aria-label="MongoDB collections"
        tabIndex={0}
        onKeyDown={handleKeyDown}
        className="flex-1 overflow-y-auto p-2 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        {filtered.length === 0 ? (
          <p className="px-2 py-4 text-xs text-muted-foreground">
            No matching collections.
          </p>
        ) : (
          <div className="space-y-0.5">
            {filtered.map((col) => {
              const isSelected = col.name === selectedCollection;
              return (
                <button
                  key={col.name}
                  type="button"
                  role="treeitem"
                  aria-selected={isSelected}
                  onClick={() => onSelectCollection(col.name)}
                  className={cn(
                    "flex w-full cursor-pointer flex-col gap-0.5 rounded-[4px] px-2 py-1.5 text-left transition-colors focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none",
                    isSelected
                      ? "bg-accent/15 text-accent"
                      : "text-foreground hover:bg-muted"
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-mono text-xs font-medium">
                      {col.name}
                    </span>
                    {col.type !== "collection" ? (
                      <span className="shrink-0 font-mono text-[10px] uppercase text-muted-foreground">
                        {col.type === "timeseries" ? "ts" : col.type}
                      </span>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums text-muted-foreground">
                    <span>
                      {col.estimatedDocumentCount !== null
                        ? `~${formatCount(col.estimatedDocumentCount)} docs`
                        : "docs n/a"}
                    </span>
                    <span>·</span>
                    <span>{col.indexes.length} idx</span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
