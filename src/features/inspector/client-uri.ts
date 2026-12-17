import { z } from "zod";
import type { DatabaseEngine } from "@/components/layout";

export const clientUriInputSchema = z
  .string()
  .trim()
  .min(1, "Paste a connection URI to inspect.")
  .max(2048, "Connection URI exceeds the 2,048-character limit.")
  .refine(
    (value) => !/[\x00-\x1f\x7f\s]/.test(value),
    "Connection URI must not contain spaces or control characters."
  );

export function preValidateClientUri(
  engine: DatabaseEngine,
  raw: string
): { ok: true; value: string } | { ok: false; message: string } {
  const parsed = clientUriInputSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Invalid connection URI.",
    };
  }

  const value = parsed.data;
  const lower = value.toLowerCase();
  if (engine === "postgres") {
    if (!lower.startsWith("postgres://") && !lower.startsWith("postgresql://")) {
      return {
        ok: false,
        message: "PostgreSQL URI must start with postgres:// or postgresql://.",
      };
    }
  } else if (!lower.startsWith("mongodb://") && !lower.startsWith("mongodb+srv://")) {
    return {
      ok: false,
      message: "MongoDB URI must start with mongodb:// or mongodb+srv://.",
    };
  }

  return { ok: true, value };
}

export function maskHostname(hostname: string): string {
  const clean = hostname.trim().toLowerCase();
  const labels = clean.split(".").filter(Boolean);
  if (labels.length <= 2) {
    return clean;
  }
  const first = labels[0] ?? "";
  const suffix = labels.slice(-2).join(".");
  const compactFirst =
    first.length > 14 ? `${first.slice(0, 6)}…${first.slice(-6)}` : first;
  return `${compactFirst}.….${suffix}`;
}

export interface MaskedConnectionSummary {
  engine: DatabaseEngine;
  maskedHost: string;
  database: string;
  durationMs: number;
}

export function extractMaskedHostFromUri(rawUri: string): string {
  try {
    const schemeEnd = rawUri.indexOf("://");
    if (schemeEnd === -1) return "unknown";
    const afterScheme = rawUri.slice(schemeEnd + 3);
    const slashIdx = afterScheme.indexOf("/");
    const queryIdx = afterScheme.indexOf("?");
    let end = afterScheme.length;
    if (slashIdx !== -1) end = Math.min(end, slashIdx);
    if (queryIdx !== -1) end = Math.min(end, queryIdx);
    const authority = afterScheme.slice(0, end);
    const atIdx = authority.lastIndexOf("@");
    const hostPort = (atIdx === -1 ? authority : authority.slice(atIdx + 1))
      .split(",")[0]
      ?.trim();
    if (!hostPort) return "unknown";
    const host = hostPort.split(":")[0] ?? hostPort;
    return maskHostname(host);
  } catch {
    return "unknown";
  }
}
