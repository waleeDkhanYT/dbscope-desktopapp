import * as React from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { Braces, Loader2, LockKeyhole, ShieldCheck } from "lucide-react";
import { AppShell, BrandLogo, EngineBadge } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-input";
import { useAuth } from "@/features/auth/auth-context";
import { resolveAuthFlowStep } from "@/features/auth/flow";
import { loginSchema } from "@/features/auth/schemas";

export function LoginPage() {
  const navigate = useNavigate();
  const { session, hasTwoFactorChallenge, isLoading, signIn } = useAuth();
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [isPending, setIsPending] = React.useState(false);

  if (!isLoading && session) {
    const next = resolveAuthFlowStep({
      isAuthenticated: true,
      hasTwoFactorChallenge,
      banned: session.user.banned,
      mustChangePassword: session.user.mustChangePassword,
      twoFactorEnabled: session.user.twoFactorEnabled,
      email: session.user.email,
      role: session.user.role,
    });
    if (next.redirectTo !== "/login") {
      return <Navigate to={next.redirectTo} replace />;
    }
  }

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) {
      setError("Invalid credentials");
      return;
    }

    setIsPending(true);
    try {
      const res = await signIn(parsed.data.email, parsed.data.password);
      setPassword("");
      if (res.twoFactorRedirect) {
        navigate("/two-factor", { replace: true });
        return;
      }
      const user = res.user;
      const nextStep = resolveAuthFlowStep({
        isAuthenticated: Boolean(user),
        hasTwoFactorChallenge: false,
        banned: Boolean(user?.banned),
        mustChangePassword: Boolean(user?.mustChangePassword),
        twoFactorEnabled: Boolean(user?.twoFactorEnabled),
        email: user?.email,
        role: user?.role,
      });
      navigate(nextStep.redirectTo, { replace: true });
    } catch (err) {
      setPassword("");
      setError(typeof err === "string" && err.length > 0 ? err : "Invalid credentials");
    } finally {
      setIsPending(false);
    }
  };

  return (
    <AppShell className="p-0 md:p-0">
      <div className="grid min-h-[calc(100dvh-57px)] grid-cols-1 lg:grid-cols-2">
        <section
          aria-label="About dbscope"
          className="relative flex flex-col justify-center overflow-hidden border-b border-border bg-gradient-to-br from-surface via-surface to-accent/[0.07] px-6 py-8 sm:px-10 lg:border-r lg:border-b-0 lg:px-12 lg:py-8 xl:px-16"
        >
          <div className="mx-auto w-full max-w-lg space-y-5 lg:space-y-6">
            <div className="flex flex-wrap items-center gap-2">
              <EngineBadge engine="postgres" />
              <EngineBadge engine="neon" />
              <EngineBadge engine="supabase" />
              <EngineBadge engine="mongo" />
            </div>

            <div className="space-y-2">
              <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                Inspect schemas safely, without storing credentials.
              </h1>
              <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
                Explore PostgreSQL catalogs and MongoDB collections in read-only
                mode with automatic ERD graphs, field inference, and clean schema
                exports.
              </p>
            </div>

            <div className="grid gap-2.5 sm:gap-3">
              <div className="flex items-start gap-3 rounded-xl border border-border bg-background/80 p-3.5 shadow-xs">
                <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent/12 text-accent">
                  <LockKeyhole className="size-4" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-foreground">
                    Ephemeral in-memory URIs
                  </p>
                  <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground sm:text-sm">
                    Connection strings are used for a single request, never
                    persisted to disk, and auto-cleared on idle.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3 rounded-xl border border-border bg-background/80 p-3.5 shadow-xs">
                <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent/12 text-accent">
                  <ShieldCheck className="size-4" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-foreground">
                    Read-only &amp; native TLS
                  </p>
                  <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground sm:text-sm">
                    Rust-native TLS verification, read-only transactions, and
                    local TOTP 2FA support on every account.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3 rounded-xl border border-border bg-background/80 p-3.5 shadow-xs">
                <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent/12 text-accent">
                  <Braces className="size-4" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-foreground">
                    Instant developer exports
                  </p>
                  <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground sm:text-sm">
                    Generate SQL DDL, Drizzle, Prisma, TypeScript, and Mongoose
                    definitions directly from live metadata.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section
          aria-label="Sign in"
          className="flex items-center justify-center bg-background px-6 py-8 sm:px-10 lg:py-8"
        >
          <div className="w-full max-w-[420px] rounded-2xl border border-border bg-surface p-7 shadow-sm sm:p-8">
            <form onSubmit={handleSubmit} className="space-y-5" noValidate>
              <div className="space-y-3">
                <BrandLogo size="md" subtitle="Read-only database inspector" />
                <div className="space-y-1">
                  <h2 className="text-xl font-semibold tracking-tight text-foreground">
                    Sign in to your account
                  </h2>
                  <p className="text-sm text-muted-foreground">
                    Enter your workspace email and password to continue.
                  </p>
                </div>
              </div>

              {error ? (
                <div
                  role="alert"
                  aria-live="polite"
                  className="rounded-lg border border-danger/35 bg-danger/8 px-3.5 py-2.5 text-sm text-danger"
                >
                  {error}
                </div>
              ) : null}

              <div className="space-y-2">
                <Label htmlFor="login-email">Email</Label>
                <Input
                  id="login-email"
                  name="email"
                  type="email"
                  autoComplete="username"
                  required
                  disabled={isPending}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@company.com"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="login-password">Password</Label>
                <PasswordInput
                  id="login-password"
                  name="password"
                  autoComplete="current-password"
                  required
                  disabled={isPending}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                />
              </div>

              <Button type="submit" size="lg" disabled={isPending} className="w-full">
                {isPending ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
                <span>{isPending ? "Signing in..." : "Sign in"}</span>
              </Button>

              <p className="text-center text-xs text-muted-foreground">
                Need a password or 2FA reset? Contact your administrator.
              </p>
            </form>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
