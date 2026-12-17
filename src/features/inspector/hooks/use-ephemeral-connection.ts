import * as React from "react";
import { useMutation } from "@tanstack/react-query";
import type { DatabaseEngine } from "@/components/layout";
import {
  extractMaskedHostFromUri,
  preValidateClientUri,
  type MaskedConnectionSummary,
} from "@/features/inspector/client-uri";
import {
  describeInspectorError,
  type CoarseErrorDisplay,
} from "@/features/inspector/error-messages";
import {
  classifyClientUriError,
  reportClientActivity,
} from "@/features/inspector/report-activity";
import type {
  MongoCollectionSchema,
  MongoSnapshot,
} from "@/features/inspector/mongo/types";
import type { PgSnapshot } from "@/features/inspector/postgres/types";
import { tauriInvoke } from "@/lib/tauri";

const IDLE_TIMEOUT_SECONDS = 15 * 60;
const HIDDEN_TAB_TIMEOUT_MS = 5 * 60 * 1000;

export function useEphemeralConnection() {
  const uriRef = React.useRef<string>("");
  const hiddenAtRef = React.useRef<number | null>(null);

  const [engine, setEngineState] = React.useState<DatabaseEngine>("postgres");
  const [summary, setSummary] = React.useState<MaskedConnectionSummary | null>(null);
  const [pgSnapshot, setPgSnapshot] = React.useState<PgSnapshot | null>(null);
  const [mongoSnapshot, setMongoSnapshot] = React.useState<MongoSnapshot | null>(null);
  const [mongoCollectionSchemas, setMongoCollectionSchemas] = React.useState<
    Record<string, MongoCollectionSchema>
  >({});
  const [error, setError] = React.useState<CoarseErrorDisplay | null>(null);
  const [idleSecondsRemaining, setIdleSecondsRemaining] =
    React.useState<number>(IDLE_TIMEOUT_SECONDS);
  const [clearedReason, setClearedReason] = React.useState<string | null>(null);

  const isConnected = summary !== null;

  const clearAll = React.useCallback(
    (reason?: string) => {
      if (summary !== null) {
        reportClientActivity({
          event: "inspector.session.cleared",
          engine,
          reason: reason?.includes("tab")
            ? "hidden_tab_timeout"
            : reason?.includes("inactivity")
              ? "idle_timeout"
              : "manual_clear",
        });
      }
      uriRef.current = "";
      hiddenAtRef.current = null;
      setSummary(null);
      setPgSnapshot(null);
      setMongoSnapshot(null);
      setMongoCollectionSchemas({});
      setError(null);
      setIdleSecondsRemaining(IDLE_TIMEOUT_SECONDS);
      setClearedReason(reason ?? null);
    },
    [engine, summary]
  );

  const setEngine = React.useCallback(
    (next: DatabaseEngine) => {
      if (next === engine) return;
      clearAll();
      setEngineState(next);
    },
    [clearAll, engine]
  );

  React.useEffect(() => {
    return () => {
      uriRef.current = "";
    };
  }, []);

  React.useEffect(() => {
    if (!isConnected) return;

    const resetIdle = () => setIdleSecondsRemaining(IDLE_TIMEOUT_SECONDS);
    window.addEventListener("pointerdown", resetIdle, { passive: true });
    window.addEventListener("keydown", resetIdle, { passive: true });

    const interval = window.setInterval(() => {
      setIdleSecondsRemaining((prev) => {
        if (prev <= 1) {
          clearAll("Session cleared after 15 minutes of inactivity.");
          return IDLE_TIMEOUT_SECONDS;
        }
        return prev - 1;
      });
    }, 1000);

    return () => {
      window.removeEventListener("pointerdown", resetIdle);
      window.removeEventListener("keydown", resetIdle);
      window.clearInterval(interval);
    };
  }, [clearAll, isConnected]);

  React.useEffect(() => {
    if (!isConnected) return;

    const handleVisibility = () => {
      if (document.visibilityState === "hidden") {
        hiddenAtRef.current = Date.now();
      } else if (hiddenAtRef.current !== null) {
        const hiddenMs = Date.now() - hiddenAtRef.current;
        hiddenAtRef.current = null;
        if (hiddenMs > HIDDEN_TAB_TIMEOUT_MS) {
          clearAll("Session cleared after window was hidden for over 5 minutes.");
        }
      }
    };

    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [clearAll, isConnected]);

  const pgMutation = useMutation({
    gcTime: 0,
    retry: false,
    mutationFn: async (uri: string) =>
      tauriInvoke<PgSnapshot>("inspect_postgres", { uri }),
  });

  const mongoOverviewMutation = useMutation({
    gcTime: 0,
    retry: false,
    mutationFn: async (params: { uri: string; database?: string }) =>
      tauriInvoke<MongoSnapshot>("inspect_mongo_overview", {
        uri: params.uri,
        database: params.database ?? null,
      }),
  });

  const mongoSchemaMutation = useMutation({
    gcTime: 0,
    retry: false,
    mutationFn: async (params: {
      uri: string;
      database: string;
      collection: string;
      sampleSize: number;
    }) =>
      tauriInvoke<MongoCollectionSchema>("inspect_mongo_collection_schema", {
        uri: params.uri,
        database: params.database,
        collection: params.collection,
        sampleSize: params.sampleSize,
      }),
  });

  const connect = React.useCallback(
    async (rawUri: string): Promise<boolean> => {
      setError(null);
      setClearedReason(null);

      const precheck = preValidateClientUri(engine, rawUri);
      if (!precheck.ok) {
        reportClientActivity({
          event: "inspector.uri.invalid",
          engine,
          reason: classifyClientUriError(engine, rawUri),
        });
        setError({
          code: "INVALID_URI",
          title: "Invalid connection string",
          guidance: precheck.message,
        });
        return false;
      }

      const validUri = precheck.value;
      const maskedHost = extractMaskedHostFromUri(validUri);

      try {
        if (engine === "postgres") {
          const snapshot = await pgMutation.mutateAsync(validUri);
          uriRef.current = "";
          setPgSnapshot(snapshot);
          setMongoSnapshot(null);
          setMongoCollectionSchemas({});
          setSummary({
            engine: "postgres",
            maskedHost,
            database: snapshot.database,
            durationMs: snapshot.durationMs,
          });
        } else {
          const snapshot = await mongoOverviewMutation.mutateAsync({ uri: validUri });
          uriRef.current = validUri;
          setMongoSnapshot(snapshot);
          setMongoCollectionSchemas({});
          setPgSnapshot(null);
          setSummary({
            engine: "mongo",
            maskedHost,
            database: snapshot.database,
            durationMs: snapshot.durationMs,
          });
        }
        setIdleSecondsRemaining(IDLE_TIMEOUT_SECONDS);
        return true;
      } catch (err) {
        uriRef.current = "";
        const code = typeof err === "string" ? err : err instanceof Error ? err.message : "UNKNOWN";
        setError(describeInspectorError(code));
        return false;
      }
    },
    [engine, mongoOverviewMutation, pgMutation]
  );

  const switchMongoDatabase = React.useCallback(
    async (database: string) => {
      if (!uriRef.current) return;
      setError(null);
      try {
        const snapshot = await mongoOverviewMutation.mutateAsync({
          uri: uriRef.current,
          database,
        });
        setMongoSnapshot(snapshot);
        setMongoCollectionSchemas({});
        setSummary((prev) =>
          prev ? { ...prev, database: snapshot.database, durationMs: snapshot.durationMs } : prev
        );
      } catch (err) {
        const code = typeof err === "string" ? err : err instanceof Error ? err.message : "UNKNOWN";
        setError(describeInspectorError(code));
      }
    },
    [mongoOverviewMutation]
  );

  const loadMongoCollectionSchema = React.useCallback(
    async (database: string, collection: string, sampleSize = 200) => {
      if (!uriRef.current) return;
      setError(null);
      try {
        const schema = await mongoSchemaMutation.mutateAsync({
          uri: uriRef.current,
          database,
          collection,
          sampleSize,
        });
        const key = `${database}.${collection}`;
        setMongoCollectionSchemas((prev) => ({ ...prev, [key]: schema }));
      } catch (err) {
        const code = typeof err === "string" ? err : err instanceof Error ? err.message : "UNKNOWN";
        setError(describeInspectorError(code));
      }
    },
    [mongoSchemaMutation]
  );

  return {
    engine,
    setEngine,
    summary,
    isConnected,
    pgSnapshot,
    mongoSnapshot,
    mongoCollectionSchemas,
    error,
    clearedReason,
    idleSecondsRemaining,
    isConnecting: pgMutation.isPending || mongoOverviewMutation.isPending,
    isLoadingCollectionSchema: mongoSchemaMutation.isPending,
    connect,
    clearAll,
    switchMongoDatabase,
    loadMongoCollectionSchema,
  };
}
