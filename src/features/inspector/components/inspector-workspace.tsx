import * as React from "react";
import { Link } from "react-router-dom";
import { Download, PanelLeft, Search, ShieldCheck } from "lucide-react";
import {
  EngineBadge,
  ErrorState,
  MongoIcon,
  NeonIcon,
  PostgresIcon,
  SupabaseIcon,
} from "@/components/layout";
import { Button } from "@/components/ui/button";
import { PasswordInput } from "@/components/ui/password-input";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { ExportDialog } from "@/features/export/components/export-dialog";
import { InspectorCommandPalette } from "@/features/inspector/components/inspector-command-palette";
import { useEphemeralConnection } from "@/features/inspector/hooks/use-ephemeral-connection";
import { MongoDetailView } from "@/features/inspector/mongo/components/mongo-detail-view";
import { MongoSidebarTree } from "@/features/inspector/mongo/components/mongo-sidebar-tree";
import { PgDetailView } from "@/features/inspector/postgres/components/pg-detail-view";
import { PgSidebarTree, type PgSelection } from "@/features/inspector/postgres/components/pg-sidebar-tree";
import { formatDurationMs } from "@/lib/format";
import { cn } from "@/lib/utils";

function formatCountdown(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function InspectorWorkspace() {
  const conn = useEphemeralConnection();
  const [uriInput, setUriInput] = React.useState("");
  const [showCountdown, setShowCountdown] = React.useState(true);
  const [paletteOpen, setPaletteOpen] = React.useState(false);
  const [exportOpen, setExportOpen] = React.useState(false);
  const [mobileTreeOpen, setMobileTreeOpen] = React.useState(false);

  const [pgSelection, setPgSelection] = React.useState<PgSelection>({ kind: "overview" });
  const [selectedMongoCollection, setSelectedMongoCollection] = React.useState<string | null>(null);

  const handleSubmit = React.useCallback(
    async (event: React.FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const raw = uriInput;
      setUriInput("");
      const ok = await conn.connect(raw);
      if (ok) {
        setPgSelection({ kind: "overview" });
        setSelectedMongoCollection(null);
      }
    },
    [conn, uriInput]
  );

  const handleSelectMongoCollection = React.useCallback(
    (collectionName: string) => {
      setSelectedMongoCollection(collectionName);
      if (!conn.mongoSnapshot) return;
      const key = `${conn.mongoSnapshot.database}.${collectionName}`;
      if (!Object.prototype.hasOwnProperty.call(conn.mongoCollectionSchemas, key)) {
        void conn.loadMongoCollectionSchema(conn.mongoSnapshot.database, collectionName, 200);
      }
    },
    [conn]
  );

  const activeMongoSchema =
    conn.mongoSnapshot && selectedMongoCollection
      ? ((Object.getOwnPropertyDescriptor(
          conn.mongoCollectionSchemas,
          `${conn.mongoSnapshot.database}.${selectedMongoCollection}`
        )?.value as (typeof conn.mongoCollectionSchemas)[string] | undefined) ?? null)
      : null;

  const warnings = conn.pgSnapshot?.warnings ?? conn.mongoSnapshot?.warnings ?? [];

  if (!conn.summary && !conn.isConnecting) {
    return (
      <div className="w-full space-y-6 px-5 py-7 sm:px-8 lg:px-10">
        <div className="flex flex-col gap-3 border-b border-border pb-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">
              Database Inspector
            </h1>
            <p className="text-sm text-muted-foreground">
              Connect to PostgreSQL or MongoDB in read-only mode. Connection strings live in memory for this session only and are never stored.
            </p>
          </div>
          <Link
            to="/read-only-setup"
            className="inline-flex h-9 shrink-0 items-center rounded-lg border border-border bg-surface px-4 text-xs font-medium text-foreground shadow-xs transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            Read-only setup guide →
          </Link>
        </div>

        <section aria-label="Database connection" className="rounded-2xl border border-border bg-surface p-6 shadow-sm sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div role="group" aria-label="Database engine" className="grid w-full grid-cols-2 rounded-xl border border-border bg-muted/60 p-1 sm:inline-flex sm:w-auto">
              <button
                type="button"
                aria-pressed={conn.engine === "postgres"}
                onClick={() => {
                  setUriInput("");
                  conn.setEngine("postgres");
                }}
                className={cn(
                  "flex cursor-pointer items-center justify-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-all focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none",
                  conn.engine === "postgres" ? "bg-surface text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"
                )}
              >
                <PostgresIcon className={cn("size-4", conn.engine === "postgres" ? "text-sky-600 dark:text-sky-400" : "text-muted-foreground")} />
                <span>PostgreSQL</span>
                <span className="hidden items-center gap-1 rounded border border-border bg-muted/60 px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground md:inline-flex">
                  <NeonIcon className="size-3 text-teal-600 dark:text-teal-400" />
                  <SupabaseIcon className="size-3 text-emerald-600 dark:text-emerald-400" />
                </span>
              </button>
              <button
                type="button"
                aria-pressed={conn.engine === "mongo"}
                onClick={() => {
                  setUriInput("");
                  conn.setEngine("mongo");
                }}
                className={cn(
                  "flex cursor-pointer items-center justify-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-all focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none",
                  conn.engine === "mongo" ? "bg-surface text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"
                )}
              >
                <MongoIcon className={cn("size-4", conn.engine === "mongo" ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground")} />
                <span>MongoDB</span>
              </button>
            </div>

            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <ShieldCheck className="size-4 shrink-0 text-accent" aria-hidden="true" />
              <span>Read-only transactions &amp; native TLS active</span>
            </span>
          </div>

          <form onSubmit={handleSubmit} className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center" noValidate>
            <PasswordInput
              autoComplete="off"
              spellCheck={false}
              aria-label="Database connection URI"
              showLabel="Show connection URI"
              hideLabel="Hide connection URI"
              placeholder={
                conn.engine === "postgres"
                  ? "postgresql://readonly_user:…@ep-….neon.tech/dbname?sslmode=require"
                  : "mongodb+srv://readonly_user:…@cluster.mongodb.net/dbname"
              }
              disabled={conn.isConnecting}
              value={uriInput}
              onChange={(e) => setUriInput(e.target.value)}
              className="h-11 font-mono text-sm"
            />
            <Button type="submit" size="lg" disabled={conn.isConnecting || uriInput.trim().length === 0} className="h-11 shrink-0 px-6">
              Inspect database
            </Button>
          </form>

          <p className="mt-3 text-xs text-muted-foreground">
            Use a dedicated least-privilege read-only user. Credentials are held only in memory and cleared automatically on idle.
          </p>
        </section>

        {conn.clearedReason ? (
          <div role="status" className="rounded-xl border border-border bg-surface px-4 py-3 text-sm text-muted-foreground shadow-xs">
            {conn.clearedReason}
          </div>
        ) : null}

        {conn.error ? <ErrorState title={`${conn.error.title} (${conn.error.code})`} message={conn.error.guidance} /> : null}

        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-2xl border border-border bg-surface p-6 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="flex size-9 items-center justify-center rounded-xl bg-sky-500/10 text-sky-600 ring-1 ring-sky-500/20 dark:text-sky-400">
                  <PostgresIcon className="size-4.5" />
                </span>
                <div>
                  <h2 className="text-base font-semibold text-foreground">PostgreSQL introspection</h2>
                  <p className="text-xs text-muted-foreground">Works with Neon, Supabase &amp; local Postgres</p>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <EngineBadge engine="neon" />
                <EngineBadge engine="supabase" />
              </div>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
              Schemas, tables, views, materialized views, columns, PK/FK/CHECK constraints, indexes, triggers, RLS policies, interactive ERD graph, and SQL DDL / Drizzle / Prisma / TypeScript exports.
            </p>
          </div>

          <div className="rounded-2xl border border-border bg-surface p-6 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="flex size-9 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 ring-1 ring-emerald-500/20 dark:text-emerald-400">
                  <MongoIcon className="size-4.5" />
                </span>
                <div>
                  <h2 className="text-base font-semibold text-foreground">MongoDB introspection</h2>
                  <p className="text-xs text-muted-foreground">Atlas, SRV &amp; local clusters</p>
                </div>
              </div>
              <EngineBadge engine="mongo" />
            </div>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
              Databases, collections, validators, indexes, estimated document counts, on-demand $sample field inference (types &amp; presence only), and TypeScript / Mongoose exports.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-[calc(100vh-3.5rem)] max-w-full flex-col overflow-x-hidden">
      <section aria-label="Database connection" className="border-b border-border bg-surface px-4 py-3 md:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {conn.summary ? (
            <>
              <div className="flex flex-wrap items-center gap-2.5 font-mono text-xs sm:text-sm">
                <Sheet open={mobileTreeOpen} onOpenChange={setMobileTreeOpen}>
                  <SheetTrigger
                    render={
                      <Button type="button" variant="outline" size="icon-sm" aria-label="Open schema sidebar" className="md:hidden" />
                    }
                  >
                    <PanelLeft className="size-4" aria-hidden="true" />
                  </SheetTrigger>
                  <SheetContent side="left" className="w-72 p-0">
                    <SheetHeader className="border-b border-border px-4 py-3">
                      <SheetTitle className="font-mono text-sm">{conn.summary.database}</SheetTitle>
                    </SheetHeader>
                    <div onClick={() => setMobileTreeOpen(false)} className="h-[calc(100%-3.5rem)]">
                      {conn.pgSnapshot ? (
                        <PgSidebarTree snapshot={conn.pgSnapshot} selection={pgSelection} onSelect={setPgSelection} />
                      ) : conn.mongoSnapshot ? (
                        <MongoSidebarTree
                          snapshot={conn.mongoSnapshot}
                          selectedCollection={selectedMongoCollection}
                          onSelectCollection={handleSelectMongoCollection}
                          onSwitchDatabase={(dbName) => {
                            setSelectedMongoCollection(null);
                            void conn.switchMongoDatabase(dbName);
                          }}
                          isBusy={conn.isConnecting}
                        />
                      ) : null}
                    </div>
                  </SheetContent>
                </Sheet>

                <EngineBadge engine={conn.summary.engine} />
                <div className="flex items-center gap-1.5 rounded-lg border border-border bg-muted/50 px-3 py-1">
                  <span className="text-muted-foreground">{conn.summary.maskedHost}</span>
                  <span className="text-muted-foreground/60">/</span>
                  <span className="font-semibold text-foreground">{conn.summary.database}</span>
                </div>
                <span className="rounded-md bg-muted px-2 py-0.5 text-xs text-muted-foreground tabular-nums">
                  {formatDurationMs(conn.summary.durationMs)}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setExportOpen(true)}>
                  <Download className="size-3.5" aria-hidden="true" />
                  <span>Export</span>
                </Button>

                <Button type="button" variant="outline" size="sm" onClick={() => setPaletteOpen(true)}>
                  <Search className="size-3.5" aria-hidden="true" />
                  <span>Search</span>
                  <kbd className="ml-1 rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                    ⌘K
                  </kbd>
                </Button>

                <button
                  type="button"
                  onClick={() => setShowCountdown((prev) => !prev)}
                  title="Toggle idle clear countdown"
                  className="h-8 cursor-pointer rounded-lg border border-border bg-surface px-3 font-mono text-xs text-muted-foreground tabular-nums transition-colors hover:bg-muted/60 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
                >
                  {showCountdown ? `Clears in ${formatCountdown(conn.idleSecondsRemaining)}` : "Auto-clear on"}
                </button>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setUriInput("");
                    conn.clearAll();
                  }}
                >
                  Clear session
                </Button>
              </div>
            </>
          ) : (
            <div className="flex items-center gap-2.5 text-sm text-muted-foreground">
              <EngineBadge engine={conn.engine} />
              <span>Connecting read-only and reading catalog metadata...</span>
            </div>
          )}
        </div>
      </section>

      <div className="flex min-h-0 flex-1">
        <aside aria-label="Schema navigation" className="hidden w-72 shrink-0 border-r border-border bg-surface md:sticky md:top-14 md:block md:h-[calc(100vh-3.5rem)] md:overflow-y-auto">
          {conn.pgSnapshot ? (
            <PgSidebarTree snapshot={conn.pgSnapshot} selection={pgSelection} onSelect={setPgSelection} />
          ) : conn.mongoSnapshot ? (
            <MongoSidebarTree
              snapshot={conn.mongoSnapshot}
              selectedCollection={selectedMongoCollection}
              onSelectCollection={handleSelectMongoCollection}
              onSwitchDatabase={(dbName) => {
                setSelectedMongoCollection(null);
                void conn.switchMongoDatabase(dbName);
              }}
              isBusy={conn.isConnecting}
            />
          ) : (
            <div className="space-y-3 p-4">
              <Skeleton className="h-8 w-full rounded-lg" />
              <Skeleton className="h-5 w-2/3 rounded-md" />
              <Skeleton className="h-5 w-4/5 rounded-md" />
              <Skeleton className="h-5 w-3/4 rounded-md" />
            </div>
          )}
        </aside>

        <div className="min-w-0 flex-1 space-y-5 p-5 md:p-7">
          {conn.error ? <ErrorState title={`${conn.error.title} (${conn.error.code})`} message={conn.error.guidance} /> : null}

          {warnings.length > 0 ? (
            <div role="status" className="rounded-xl border border-warning/35 bg-warning/8 px-4 py-3 text-sm text-warning">
              {warnings.join(" ")}
            </div>
          ) : null}

          {conn.isConnecting ? (
            <div className="space-y-4 rounded-xl border border-border bg-surface p-6 shadow-xs">
              <p className="font-mono text-sm text-muted-foreground">Connecting read-only and reading catalog metadata...</p>
              <div className="space-y-2.5">
                <Skeleton className="h-6 w-1/3 rounded-md" />
                <Skeleton className="h-10 w-full rounded-lg" />
                <Skeleton className="h-10 w-full rounded-lg" />
                <Skeleton className="h-10 w-5/6 rounded-lg" />
              </div>
            </div>
          ) : conn.pgSnapshot ? (
            <PgDetailView snapshot={conn.pgSnapshot} selection={pgSelection} onSelect={setPgSelection} />
          ) : conn.mongoSnapshot ? (
            <MongoDetailView
              snapshot={conn.mongoSnapshot}
              selectedCollectionName={selectedMongoCollection}
              collectionSchema={activeMongoSchema}
              isLoadingSchema={conn.isLoadingCollectionSchema}
              onLoadSchema={(collection, sampleSize) => {
                if (!conn.mongoSnapshot) return;
                void conn.loadMongoCollectionSchema(conn.mongoSnapshot.database, collection, sampleSize);
              }}
              onSelectCollection={handleSelectMongoCollection}
            />
          ) : null}
        </div>
      </div>

      <InspectorCommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        pgSnapshot={conn.pgSnapshot}
        mongoSnapshot={conn.mongoSnapshot}
        mongoCollectionSchemas={conn.mongoCollectionSchemas}
        onSelectPgTable={(tableId) => setPgSelection({ kind: "table", tableId })}
        onSelectMongoCollection={handleSelectMongoCollection}
      />

      <ExportDialog
        open={exportOpen}
        onOpenChange={setExportOpen}
        pgSnapshot={conn.pgSnapshot}
        mongoSnapshot={conn.mongoSnapshot}
        activeMongoSchema={activeMongoSchema}
      />
    </div>
  );
}
