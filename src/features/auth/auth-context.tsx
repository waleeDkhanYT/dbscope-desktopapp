import * as React from "react";
import { tauriInvoke } from "@/lib/tauri";
import type {
  AuthSession,
  AuthUser,
  EnableTwoFactorResponse,
  SignInResponse,
} from "./types";

interface AuthContextValue {
  session: AuthSession | null;
  hasTwoFactorChallenge: boolean;
  isLoading: boolean;
  isSigningOut: boolean;
  refreshSession: () => Promise<AuthSession | null>;
  signIn: (email: string, password: string) => Promise<SignInResponse>;
  verifyTwoFactor: (code: string, method: "totp" | "backup_code") => Promise<AuthSession>;
  signOut: () => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<AuthUser>;
  enableTwoFactor: (password: string) => Promise<EnableTwoFactorResponse>;
  confirmTwoFactor: (code: string) => Promise<AuthUser>;
  disableTwoFactor: () => Promise<AuthUser>;
}

const AuthContext = React.createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = React.useState<AuthSession | null>(null);
  const [hasTwoFactorChallenge, setHasTwoFactorChallenge] = React.useState(false);
  const [isLoading, setIsLoading] = React.useState(true);
  const [isSigningOut, setIsSigningOut] = React.useState(false);

  const refreshSession = React.useCallback(async () => {
    try {
      const res = await tauriInvoke<AuthSession | null>("auth_get_session");
      setSession(res);
      return res;
    } catch {
      setSession(null);
      return null;
    } finally {
      setIsLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  const signIn = React.useCallback(async (email: string, password: string) => {
    const res = await tauriInvoke<SignInResponse>("auth_sign_in", { email, password });
    if (res.twoFactorRedirect) {
      setHasTwoFactorChallenge(true);
      setSession(null);
    } else if (res.user && res.sessionId) {
      setHasTwoFactorChallenge(false);
      setSession({ sessionId: res.sessionId, user: res.user });
    }
    return res;
  }, []);

  const verifyTwoFactor = React.useCallback(
    async (code: string, method: "totp" | "backup_code") => {
      const res = await tauriInvoke<AuthSession>("auth_verify_two_factor", { code, method });
      setHasTwoFactorChallenge(false);
      setSession(res);
      return res;
    },
    []
  );

  const signOut = React.useCallback(async () => {
    setIsSigningOut(true);
    try {
      await tauriInvoke("auth_sign_out");
      setHasTwoFactorChallenge(false);
      setSession(null);
    } finally {
      setIsSigningOut(false);
    }
  }, []);

  const changePassword = React.useCallback(
    async (currentPassword: string, newPassword: string) => {
      const user = await tauriInvoke<AuthUser>("auth_change_password", {
        currentPassword,
        newPassword,
      });
      setSession((prev) => (prev ? { ...prev, user } : prev));
      return user;
    },
    []
  );

  const enableTwoFactor = React.useCallback(async (password: string) => {
    return tauriInvoke<EnableTwoFactorResponse>("auth_enable_two_factor", { password });
  }, []);

  const confirmTwoFactor = React.useCallback(async (code: string) => {
    const user = await tauriInvoke<AuthUser>("auth_confirm_two_factor", { code });
    setSession((prev) => (prev ? { ...prev, user } : prev));
    return user;
  }, []);

  const disableTwoFactor = React.useCallback(async () => {
    const user = await tauriInvoke<AuthUser>("auth_disable_two_factor");
    setSession((prev) => (prev ? { ...prev, user } : prev));
    return user;
  }, []);

  const value = React.useMemo<AuthContextValue>(
    () => ({
      session,
      hasTwoFactorChallenge,
      isLoading,
      isSigningOut,
      refreshSession,
      signIn,
      verifyTwoFactor,
      signOut,
      changePassword,
      enableTwoFactor,
      confirmTwoFactor,
      disableTwoFactor,
    }),
    [
      changePassword,
      confirmTwoFactor,
      disableTwoFactor,
      enableTwoFactor,
      hasTwoFactorChallenge,
      isLoading,
      isSigningOut,
      refreshSession,
      session,
      signIn,
      signOut,
      verifyTwoFactor,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = React.useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
