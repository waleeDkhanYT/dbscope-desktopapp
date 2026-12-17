export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: string;
  banned: boolean;
  mustChangePassword: boolean;
  twoFactorEnabled: boolean;
  dailyIntrospectionLimit: number;
}

export interface AuthSession {
  sessionId: string;
  user: AuthUser;
}

export interface SignInResponse {
  twoFactorRedirect: boolean;
  user: AuthUser | null;
  sessionId: string | null;
}

export interface EnableTwoFactorResponse {
  totpURI: string;
  backupCodes: string[];
}
