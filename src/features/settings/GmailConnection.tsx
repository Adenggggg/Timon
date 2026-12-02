import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { AlertTriangle, CalendarDays, Check, Loader2, Mail, RefreshCw } from "lucide-react";
import { useWorkspace } from "@/data/WorkspaceContext";
import { useToast } from "@/components/Toast";
import { Button } from "@/components/ui/button";
import { timeAgo } from "@/lib/format";

const ERRORS: Record<string, string> = {
  denied: "Gmail wasn't connected. You cancelled on Google's screen.",
  scope: "Timon needs permission to read Gmail. Tick the Gmail box on Google's screen and try again.",
  expired: "That connect link expired. Please try again.",
};

/** Gmail row in Settings → Connected sources. Also handles Google's redirect back (?gmail=…). */
export function GmailConnection() {
  const { gmail, gmailSyncing, connectGmail, syncGmail, disconnectGmail } = useWorkspace();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [busy, setBusy] = useState<"connect" | "disconnect" | null>(null);
  const handled = useRef(false);

  // Result of the OAuth round-trip.
  useEffect(() => {
    const result = params.get("gmail");
    if (!result || handled.current) return;
    handled.current = true;
    if (result === "connected") toast({ message: "Gmail connected. Your inbox is syncing." });
    else toast({ message: ERRORS[params.get("reason") ?? ""] ?? "Couldn't connect Gmail. Please try again." });
    setParams({}, { replace: true });
  }, [params, setParams, toast]);

  async function connect() {
    setBusy("connect");
    try {
      await connectGmail(); // navigates away on success
    } catch (e) {
      toast({ message: `Couldn't start Gmail sign-in: ${e instanceof Error ? e.message : "network error"}` });
      setBusy(null);
    }
  }

  async function disconnect() {
    if (!window.confirm("Disconnect Gmail? Synced emails will be removed from Timon and Timon's access to your Google account is revoked. Your Gmail itself is not touched.")) return;
    setBusy("disconnect");
    try {
      await disconnectGmail();
      toast({ message: "Gmail disconnected" });
    } catch (e) {
      toast({ message: `Couldn't disconnect: ${e instanceof Error ? e.message : "network error"}` });
    } finally {
      setBusy(null);
    }
  }

  const needsReauth = gmail?.status === "needs_reauth";

  return (
    <li className="px-4 py-3">
      <div className="flex items-center gap-3">
        <span className="size-9 rounded-lg flex items-center justify-center shrink-0 bg-red-100 text-red-600 dark:bg-red-500/15 dark:text-red-300">
          <Mail size={17} />
        </span>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium flex items-center gap-2">
            Gmail
            {gmail && !needsReauth && (
              <span className="text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                Connected
              </span>
            )}
            {needsReauth && (
              <span className="text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
                Reconnect needed
              </span>
            )}
          </p>
          <p className="text-xs text-muted-foreground truncate">
            {gmail
              ? `${gmail.email}${gmail.lastSyncedAt ? ` · synced ${timeAgo(gmail.lastSyncedAt)}` : ""}`
              : "Read-only access to your inbox and calendar"}
          </p>
        </div>

        {!gmail && (
          <Button size="sm" onClick={connect} disabled={busy === "connect"}>
            {busy === "connect" && <Loader2 className="animate-spin" />} Connect
          </Button>
        )}
        {needsReauth && (
          <Button size="sm" onClick={connect} disabled={busy === "connect"}>
            {busy === "connect" && <Loader2 className="animate-spin" />} Reconnect
          </Button>
        )}
        {gmail && !needsReauth && (
          <Button size="sm" variant="outline" onClick={() => syncGmail()} disabled={gmailSyncing} aria-label="Sync Gmail now">
            <RefreshCw className={gmailSyncing ? "animate-spin" : ""} />
            <span className="hidden sm:inline">Sync now</span>
          </Button>
        )}
      </div>

      {needsReauth && (
        <p className="mt-2.5 ml-12 text-xs text-muted-foreground">
          Google stopped accepting Timon's access (it was revoked, or expired while the Google app is in testing mode).
          Reconnect to resume syncing. Your synced emails are kept.
        </p>
      )}
      {gmail && !needsReauth && gmail.lastError && (
        <p className="mt-2.5 ml-12 text-xs text-amber-700 dark:text-amber-300 flex items-start gap-1.5">
          <AlertTriangle size={13} className="shrink-0 mt-px" /> Last sync failed: {gmail.lastError}
        </p>
      )}
      {gmail && !needsReauth && (
        <div className="mt-2.5 ml-12 flex items-center gap-2 text-xs text-muted-foreground flex-wrap">
          <CalendarDays size={13} className="shrink-0" />
          {gmail.calendar ? (
            <span className="inline-flex items-center gap-1">
              Calendar connected (read-only) <Check size={12} className="text-success" />
            </span>
          ) : (
            <>
              <span>Calendar not connected.</span>
              <button onClick={connect} disabled={busy === "connect"} className="font-medium text-brand hover:underline disabled:opacity-50">
                {busy === "connect" ? "Opening Google…" : "Add Calendar"}
              </button>
            </>
          )}
        </div>
      )}
      {gmail && (
        <button
          onClick={disconnect}
          disabled={busy === "disconnect"}
          className="mt-2 ml-12 text-xs text-muted-foreground hover:text-destructive disabled:opacity-50"
        >
          {busy === "disconnect" ? "Disconnecting…" : "Disconnect Gmail"}
        </button>
      )}
    </li>
  );
}
