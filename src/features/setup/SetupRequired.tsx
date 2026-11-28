import { Database } from "lucide-react";
import { Logo } from "@/components/Logo";

/** Shown in place of the app when the Supabase env vars are missing. */
export default function SetupRequired() {
  return (
    <div className="min-h-dvh bg-background flex items-center justify-center p-6">
      <div className="w-full max-w-lg">
        <Logo className="mb-8" />
        <div className="rounded-2xl border bg-card shadow-sm p-6 sm:p-8">
          <div className="size-10 rounded-lg bg-brand-soft text-brand flex items-center justify-center mb-4">
            <Database size={19} />
          </div>
          <h1 className="text-xl font-semibold tracking-tight">Connect Timon to Supabase</h1>
          <p className="text-sm text-muted-foreground mt-1.5">
            Timon stores your account and data in Supabase. Add your project's keys to finish setup.
          </p>
          <ol className="mt-6 space-y-3 text-sm list-decimal pl-5 marker:text-muted-foreground">
            <li>
              Run every file in <code className="px-1.5 py-0.5 rounded bg-muted text-xs">supabase/migrations/</code>, in order, in your
              project's SQL editor.
            </li>
            <li>
              Create <code className="px-1.5 py-0.5 rounded bg-muted text-xs">.env.local</code> in the project root:
              <pre className="mt-2 rounded-lg bg-muted p-3 text-xs overflow-x-auto">
{`VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=<publishable or anon key>`}
              </pre>
            </li>
            <li>Restart the dev server.</li>
          </ol>
          <p className="text-xs text-muted-foreground mt-6">See README.md for the full walkthrough.</p>
        </div>
      </div>
    </div>
  );
}
