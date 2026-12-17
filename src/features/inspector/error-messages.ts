export interface CoarseErrorDisplay {
  code: string;
  title: string;
  guidance: string;
}

export function describeInspectorError(
  code: string,
  retryAfterSeconds?: number
): CoarseErrorDisplay {
  switch (code) {
    case "INVALID_URI":
    case "INVALID_REQUEST":
      return {
        code,
        title: "Invalid connection string",
        guidance:
          "Check the URI scheme, required credentials, database name, and allowed TLS query parameters.",
      };
    case "HOST_NOT_ALLOWED":
      return {
        code,
        title: "Host or port blocked by policy",
        guidance:
          "This host is on the local blocklist. Check Admin → Controls to manage blocked hosts.",
      };
    case "PG_TIMEOUT":
    case "CONNECTION_TIMEOUT":
      return {
        code,
        title: "Connection timed out",
        guidance:
          "The database did not respond in time. If using a serverless database waking from idle, retry once.",
      };
    case "PG_AUTH_FAILED":
    case "MONGO_AUTH_FAILED":
    case "AUTH_FAILED":
      return {
        code,
        title: "Authentication failed",
        guidance:
          "Verify the database username, password, and authSource (for MongoDB). Use a dedicated read-only user.",
      };
    case "PG_TLS_FAILED":
    case "TLS_FAILED":
      return {
        code,
        title: "TLS verification failed",
        guidance:
          "The server certificate could not be verified. For local databases without TLS, append ?sslmode=disable.",
      };
    case "QUOTA_EXCEEDED":
      return {
        code,
        title: "Daily quota exceeded",
        guidance:
          typeof retryAfterSeconds === "number" && retryAfterSeconds > 0
            ? `Wait ${retryAfterSeconds} seconds before trying again.`
            : "You have reached your daily introspection limit.",
      };
    case "KILL_SWITCH":
      return {
        code,
        title: "Introspection temporarily disabled",
        guidance:
          "An administrator has paused database introspection in Admin → Controls.",
      };
    default:
      return {
        code: code || "UNKNOWN",
        title: "Introspection failed",
        guidance:
          "An unexpected error occurred while reading metadata. Verify the connection and try again.",
      };
  }
}
