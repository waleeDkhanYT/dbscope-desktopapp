import * as React from "react";
import { cn } from "@/lib/utils";

export type DatabaseEngine = "postgres" | "mongo";
export type DatabaseProvider = DatabaseEngine | "supabase" | "neon";

export function PostgresIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={cn("size-4 shrink-0", className)}>
      <ellipse cx="12" cy="6.5" rx="7.5" ry="3" stroke="currentColor" strokeWidth="1.8" />
      <path d="M4.5 6.5v5.5c0 1.66 3.36 3 7.5 3s7.5-1.34 7.5-3V6.5" stroke="currentColor" strokeWidth="1.8" />
      <path d="M4.5 12v5.5c0 1.66 3.36 3 7.5 3s7.5-1.34 7.5-3V12" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  );
}

export function MongoIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={cn("size-4 shrink-0", className)}>
      <path
        d="M12 2.5C9.2 6.1 7 9.6 7 13.4c0 3.3 2.1 5.9 5 7.1 2.9-1.2 5-3.8 5-7.1 0-3.8-2.2-7.3-5-10.9Z"
        fill="currentColor"
        fillOpacity="0.16"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path d="M12 8.5v13" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function SupabaseIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={cn("size-4 shrink-0", className)}>
      <path
        d="M13.3 2.8 5.2 13.4c-.5.7 0 1.6.8 1.6H12v6.2c0 .9 1.1 1.3 1.7.6l8.1-10.6c.5-.7 0-1.6-.8-1.6H15V3.4c0-.9-1.1-1.3-1.7-.6Z"
        fill="currentColor"
        fillOpacity="0.18"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function NeonIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={cn("size-4 shrink-0", className)}>
      <rect x="3.5" y="3.5" width="17" height="17" rx="4" fill="currentColor" fillOpacity="0.14" stroke="currentColor" strokeWidth="1.8" />
      <path d="M8.5 16V8l7 8V8" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function DatabaseEngineIcon({
  engine,
  className,
}: {
  engine: DatabaseProvider;
  className?: string;
}) {
  switch (engine) {
    case "postgres":
      return <PostgresIcon className={className} />;
    case "mongo":
      return <MongoIcon className={className} />;
    case "supabase":
      return <SupabaseIcon className={className} />;
    case "neon":
      return <NeonIcon className={className} />;
  }
}

export interface EngineBadgeProps {
  engine: DatabaseProvider;
  showLabel?: boolean;
  className?: string;
}

const ENGINE_META: Record<DatabaseProvider, { label: string; style: string }> = {
  postgres: {
    label: "PostgreSQL",
    style: "border-sky-500/25 bg-sky-500/10 text-sky-700 dark:text-sky-300",
  },
  mongo: {
    label: "MongoDB",
    style: "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  },
  supabase: {
    label: "Supabase",
    style: "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  },
  neon: {
    label: "Neon",
    style: "border-teal-500/25 bg-teal-500/10 text-teal-700 dark:text-teal-300",
  },
};

export function EngineBadge({ engine, showLabel = true, className }: EngineBadgeProps) {
  const meta =
    engine === "mongo"
      ? ENGINE_META.mongo
      : engine === "supabase"
        ? ENGINE_META.supabase
        : engine === "neon"
          ? ENGINE_META.neon
          : ENGINE_META.postgres;

  return (
    <span
      aria-label={meta.label}
      title={meta.label}
      className={cn(
        "inline-flex h-6 items-center gap-1.5 rounded-md border px-2 text-xs font-medium whitespace-nowrap",
        meta.style,
        className
      )}
    >
      <DatabaseEngineIcon engine={engine} className="size-3.5" />
      {showLabel ? <span>{meta.label}</span> : null}
    </span>
  );
}
