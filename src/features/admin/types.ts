export interface AdminUserRow {
  id: string;
  name: string;
  email: string;
  role: string;
  banned: boolean;
  mustChangePassword: boolean;
  twoFactorEnabled: boolean;
  dailyIntrospectionLimit: number;
  createdAt: string;
  activeSessions: number;
}

export interface AdminAuditEntry {
  id: string;
  createdAt: string;
  actorUserId: string | null;
  actorEmail: string | null;
  action: string;
  targetUserId: string | null;
  metadata: Record<string, unknown>;
}

export interface AdminAuditPage {
  entries: AdminAuditEntry[];
  loginFailuresCount: number;
  loginLockoutsCount: number;
}

export interface UsageDayBucket {
  date: string;
  total: number;
  success: number;
  error: number;
}

export interface UsageUserCount {
  userId: string;
  email: string;
  total: number;
  success: number;
  error: number;
}

export interface UsageErrorBreakdown {
  errorCode: string;
  count: number;
}

export interface UsageRecentEvent {
  id: string;
  createdAt: string;
  userEmail: string;
  engine: "pg" | "mongo";
  hostHashPrefix: string;
  status: "success" | "error";
  errorCode: string | null;
  durationMs: number;
  objectCount: number;
}

export interface UsageSummary {
  totalRuns: number;
  successRuns: number;
  errorRuns: number;
  engineSplit: { pg: number; mongo: number };
  daily: UsageDayBucket[];
  perUser: UsageUserCount[];
  errorCodes: UsageErrorBreakdown[];
  recentEvents: UsageRecentEvent[];
}

export interface BlockedHostEntry {
  hostHashPrefix: string;
  hostHash: string;
  createdAt: string;
  createdBy: string;
}

export interface AdminControlsState {
  killSwitchEnabled: boolean;
  defaultDailyQuota: number;
  allowPrivateHosts: boolean;
  blockedHosts: BlockedHostEntry[];
  allowedPgSuffixes: string[];
  allowedMongoSuffixes: string[];
  allowedPgPorts: number[];
  allowedMongoPorts: number[];
}

export interface ActiveSessionRow {
  id: string;
  deviceName: string;
  createdAt: string;
  expiresAt: string;
  isCurrent: boolean;
}

export interface CreateUserResponse {
  userId: string;
  email: string;
  tempPassword: string;
}
