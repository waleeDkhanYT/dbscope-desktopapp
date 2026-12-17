import type { DatabaseEngine } from "@/components/layout";
import { tauriInvoke } from "@/lib/tauri";

export type ClientActivityEvent =
  | "inspector.uri.invalid"
  | "inspector.export.downloaded"
  | "inspector.session.cleared";

export type ClientActivityReason =
  | "scheme_mismatch"
  | "missing_scheme"
  | "whitespace_or_control"
  | "too_long"
  | "malformed_uri"
  | "manual_clear"
  | "idle_timeout"
  | "hidden_tab_timeout"
  | "export_download";

export interface ClientActivityPayload {
  event: ClientActivityEvent;
  engine?: DatabaseEngine;
  reason?: ClientActivityReason;
  format?:
    | "sql"
    | "drizzle"
    | "prisma"
    | "typescript"
    | "mongoose"
    | "markdown"
    | "json";
}

export function classifyClientUriError(
  engine: DatabaseEngine,
  raw: string
): ClientActivityReason {
  const trimmed = raw.trim();
  const lower = trimmed.toLowerCase();
  if (trimmed.length > 2048) return "too_long";
  if (/[\x00-\x1f\x7f\s]/.test(trimmed)) return "whitespace_or_control";
  if (
    engine === "postgres" &&
    (lower.startsWith("mongodb://") || lower.startsWith("mongodb+srv://"))
  ) {
    return "scheme_mismatch";
  }
  if (
    engine === "mongo" &&
    (lower.startsWith("postgres://") || lower.startsWith("postgresql://"))
  ) {
    return "scheme_mismatch";
  }
  if (!trimmed.includes("://")) return "missing_scheme";
  return "malformed_uri";
}

export function reportClientActivity(payload: ClientActivityPayload): void {
  try {
    void tauriInvoke("audit_report_activity", {
      event: payload.event,
      engine: payload.engine ?? null,
      reason: payload.reason ?? null,
      format: payload.format ?? null,
    }).catch(() => {});
  } catch {
    // Audit telemetry must never break user interaction.
  }
}
