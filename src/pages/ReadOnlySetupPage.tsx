import { Link } from "react-router-dom";
import { ShieldCheck } from "lucide-react";
import { AppShell, CodeBlock, EngineBadge, PageHeader } from "@/components/layout";

const PG_READONLY_SNIPPET = `-- Example to adapt: replace database, schema, role name, and password.
-- Rotate or drop this role after completing your inspection if temporary.

CREATE ROLE dbscope_readonly WITH LOGIN PASSWORD 'replace-with-strong-random-password';

GRANT CONNECT ON DATABASE your_database TO dbscope_readonly;

-- Repeat for each schema you want to inspect (e.g. public, app):
GRANT USAGE ON SCHEMA public TO dbscope_readonly;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO dbscope_readonly;

-- Optional: grant metadata/read access on future tables created by the owner role:
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT ON TABLES TO dbscope_readonly;`;

const MONGO_READONLY_SNIPPET = `// Example to adapt in mongosh: replace database name, username, and password.
// Rotate or drop this user after completing your inspection if temporary.

use("your_database");

db.createUser({
  user: "dbscope_readonly",
  pwd: "replace-with-strong-random-password",
  roles: [
    { role: "read", db: "your_database" }
  ]
});`;

export function ReadOnlySetupPage() {
  return (
    <AppShell className="w-full space-y-6 px-5 py-7 sm:px-8 lg:px-10">
      <PageHeader
        title="Read-only database setup"
        description="Least-privilege role templates to adapt before connecting a target database to dbscope."
        actions={
          <Link
            to="/inspector"
            className="inline-flex h-9 items-center rounded-lg border border-border bg-surface px-4 text-xs font-medium text-foreground shadow-xs transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            ← Back to Inspector
          </Link>
        }
      />

      <div className="flex items-start gap-3 rounded-xl border border-border bg-surface p-4 text-sm text-muted-foreground shadow-xs">
        <ShieldCheck className="mt-0.5 size-5 shrink-0 text-accent" aria-hidden="true" />
        <p>
          Always create a dedicated, least-privilege read-only user for introspection. Never paste an admin or owner connection string, and rotate the password (or drop the temporary user) afterward.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="space-y-3 rounded-2xl border border-border bg-surface p-6 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <EngineBadge engine="postgres" />
              <h2 className="text-base font-semibold text-foreground">PostgreSQL</h2>
            </div>
            <div className="flex items-center gap-1.5">
              <EngineBadge engine="neon" />
              <EngineBadge engine="supabase" />
            </div>
          </div>
          <p className="text-sm text-muted-foreground">
            Example snippet to adapt. Grants login, connect, schema usage, and table select so system catalogs and table metadata can be read read-only.
          </p>
          <CodeBlock language="sql" code={PG_READONLY_SNIPPET} />
          <div className="rounded-xl border border-border bg-muted/40 p-4 text-xs text-muted-foreground">
            <p className="font-semibold text-foreground">Supabase connection &amp; Supavisor pooler note</p>
            <p className="mt-1 leading-relaxed">
              Run the SQL snippet in the Supabase SQL Editor, then copy the{" "}
              <span className="font-mono text-foreground">Session Pooler (port 5432)</span> or{" "}
              <span className="font-mono text-foreground">Transaction Pooler (port 6543)</span> URI (using{" "}
              <span className="font-mono text-foreground">dbscope_readonly.&lt;project-ref&gt;</span> as the username).
            </p>
          </div>
        </section>

        <section className="space-y-3 rounded-2xl border border-border bg-surface p-6 shadow-xs">
          <div className="flex items-center gap-2.5">
            <EngineBadge engine="mongo" />
            <h2 className="text-base font-semibold text-foreground">MongoDB (Atlas or self-managed)</h2>
          </div>
          <p className="text-sm text-muted-foreground">
            Example snippet to adapt. Grants the built-in <code className="font-mono text-foreground">read</code> role scoped to a single database.
          </p>
          <CodeBlock language="javascript" code={MONGO_READONLY_SNIPPET} />
          <div className="rounded-xl border border-border bg-muted/40 p-4 text-xs text-muted-foreground">
            <p className="font-semibold text-foreground">MongoDB Atlas UI path</p>
            <p className="mt-1 leading-relaxed">
              Project → Security → Database Access → Add New Database User → Password authentication → Built-in Role:{" "}
              <span className="font-mono text-foreground">Only read any database</span> or Specific Privileges →{" "}
              <span className="font-mono text-foreground">read</span> on a single target database.
            </p>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
