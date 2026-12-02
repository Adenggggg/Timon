import { useEffect, useState } from "react";
import { AlertTriangle, Check, Loader2, Send, Sun } from "lucide-react";
import * as api from "@/data/api";
import type { BriefSettings } from "@/data/model";
import { useWorkspace } from "@/data/WorkspaceContext";
import { useToast } from "@/components/Toast";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Settings → Morning brief: on/off, time, test send, last delivery. */
export function MorningBrief() {
  const { gmail, connectGmail } = useWorkspace();
  const toast = useToast();
  const [settings, setSettings] = useState<BriefSettings | null | "loading">("loading");
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [connecting, setConnecting] = useState(false);

  useEffect(() => {
    api.fetchBriefSettings().then(setSettings);
  }, []);

  if (settings === "loading") return <div className="h-24 rounded-xl bg-muted animate-pulse" aria-busy="true" />;
  if (settings === null)
    return <p className="text-sm text-muted-foreground">Run the morning-brief migration in Supabase to enable this.</p>;

  if (!gmail)
    return <p className="text-sm text-muted-foreground">Connect Gmail above first. The brief is sent from your Gmail to yourself.</p>;

  async function connect() {
    setConnecting(true);
    try {
      await connectGmail(); // to Google's consent screen
    } catch (e) {
      toast({ message: `Couldn't start Google sign-in: ${e instanceof Error ? e.message : "network error"}` });
      setConnecting(false);
    }
  }

  async function save(next: { enabled: boolean; time: string }) {
    const prev = settings as BriefSettings;
    setSettings({ ...prev, ...next });
    setSaving(true);
    try {
      await api.saveBriefSettings(next);
    } catch (e) {
      setSettings(prev);
      toast({ message: `Couldn't save: ${e instanceof Error ? e.message : "network error"}` });
    } finally {
      setSaving(false);
    }
  }

  async function sendTest() {
    setTesting(true);
    try {
      const r = await api.sendTestBrief();
      toast({ message: r.status === "sent" ? `Sent to ${gmail!.email}. Check your inbox.` : "Google access expired. Reconnect first." });
    } catch (e) {
      const code = e instanceof api.GoogleServiceError ? e.code : null;
      toast({ message: code === "send_not_granted" ? "Allow sending first (button above)." : `Couldn't send: ${e instanceof Error ? e.message : "error"}` });
    } finally {
      setTesting(false);
    }
  }

  const s = settings;
  const tz = api.browserTimeZone() ?? s.timeZone;

  return (
    <div className="space-y-4">
      {!gmail.send && (
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 rounded-xl border px-4 py-3 text-sm bg-brand-soft border-brand/20">
          <Send size={16} className="text-brand shrink-0" />
          <p className="flex-1">
            The brief is emailed from your Gmail to yourself, so Timon needs permission to <em>send</em> (it can't read or
            delete anything with it).
          </p>
          <Button size="sm" onClick={connect} disabled={connecting} className="self-start sm:self-auto">
            {connecting && <Loader2 className="animate-spin" />} Allow sending
          </Button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          role="switch"
          aria-checked={s.enabled}
          aria-label="Send a morning brief"
          disabled={saving}
          onClick={() => save({ enabled: !s.enabled, time: s.time })}
          className={cn(
            "relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30",
            s.enabled ? "bg-brand" : "bg-muted-foreground/30"
          )}
        >
          <span className={cn("absolute top-0.5 left-0.5 size-5 rounded-full bg-white shadow transition-transform", s.enabled && "translate-x-5")} />
        </button>
        <span className="text-sm font-medium">Email me a brief every morning at</span>
        <input
          type="time"
          aria-label="Brief time"
          value={s.time}
          disabled={saving}
          onChange={(e) => e.target.value && save({ enabled: s.enabled, time: e.target.value })}
          className="h-9 rounded-lg border border-input bg-card px-2.5 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/20"
        />
        {saving && <Loader2 size={14} className="animate-spin text-muted-foreground" />}
      </div>

      <p className="text-xs text-muted-foreground flex items-start gap-1.5">
        <Sun size={13} className="shrink-0 mt-px" />
        Today's meetings and free time, tasks due or overdue, and who's waiting on you. Times are in {tz}. Gmail is also
        synced in the background every 15 minutes.
      </p>

      <div className="flex flex-wrap items-center gap-3">
        <Button variant="outline" size="sm" onClick={sendTest} disabled={testing || !gmail.send}>
          {testing ? <Loader2 className="animate-spin" /> : <Send />} Send test brief now
        </Button>
        {s.lastSentOn && !s.lastError && (
          <span className="text-xs text-muted-foreground inline-flex items-center gap-1">
            <Check size={12} className="text-success" /> Last sent{" "}
            {new Date(`${s.lastSentOn}T12:00:00`).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}
          </span>
        )}
      </div>

      {s.lastError && (
        <p className="text-xs text-amber-700 dark:text-amber-300 flex items-start gap-1.5">
          <AlertTriangle size={13} className="shrink-0 mt-px" /> Last brief failed: {s.lastError}
        </p>
      )}
    </div>
  );
}
