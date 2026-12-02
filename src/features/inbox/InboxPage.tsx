import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Search, Inbox as InboxIcon, MailOpen, Mail, ListPlus, Check, CheckCheck, RefreshCw, ExternalLink, Info, AlertTriangle, Loader2 } from "lucide-react";
import { useWorkspace } from "@/data/WorkspaceContext";
import type { ProjectColor } from "@/data/model";
import { cn } from "@/lib/utils";
import { plural, timeAgo } from "@/lib/format";
import { gmailThreadUrl } from "@/data/api";
import { useToast } from "@/components/Toast";
import { Button } from "@/components/ui/button";
import { Avatar } from "@/components/Avatar";
import { PriorityBadge } from "@/components/PriorityBadge";
import { ProjectTag } from "@/components/ProjectTag";
import { PageHeader, EmptyState } from "@/components/PageHeader";
import { SplitView } from "@/components/SplitView";
import { Tabs } from "@/components/Tabs";

type Filter = "all" | "action" | "unread" | "important";

function NeedsActionBadge() {
  return (
    <span className="inline-flex items-center text-[11px] font-medium px-2 py-0.5 rounded-full ring-1 ring-inset bg-brand-soft text-brand ring-brand/20">
      Needs action
    </span>
  );
}

export default function InboxPage() {
  const { emails, projects, setEmailUnread, markAllEmailsRead, addTask, gmail, gmailSyncing, syncGmail, connectGmail } = useWorkspace();
  const toast = useToast();
  const [connecting, setConnecting] = useState(false);
  const needsReauth = gmail?.status === "needs_reauth";

  async function connect() {
    setConnecting(true);
    try {
      await connectGmail(); // navigates to Google
    } catch (e) {
      toast({ message: `Couldn't start Gmail sign-in: ${e instanceof Error ? e.message : "network error"}` });
      setConnecting(false);
    }
  }
  const [params, setParams] = useSearchParams();
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const [tasked, setTasked] = useState<Set<number>>(new Set());

  const openId = Number(params.get("open")) || null;
  const selected = emails.find((e) => e.id === openId) ?? null;
  const projectColor = (name: string | null): ProjectColor | undefined =>
    projects.find((p) => p.name === name)?.color;

  // Opening an email marks it read.
  useEffect(() => {
    if (selected?.unread) setEmailUnread(selected.id, false);
  }, [selected, setEmailUnread]);

  const unreadCount = emails.filter((e) => e.unread).length;
  const importantCount = emails.filter((e) => e.priority === "high").length;
  const actionCount = emails.filter((e) => e.needsAction).length;

  const visible = useMemo(() => {
    const term = q.trim().toLowerCase();
    return emails.filter((e) => {
      if (filter === "action" && !e.needsAction) return false;
      if (filter === "unread" && !e.unread) return false;
      if (filter === "important" && e.priority !== "high") return false;
      if (term && ![e.from, e.subject, e.preview].some((s) => s.toLowerCase().includes(term))) return false;
      return true;
    });
  }, [emails, filter, q]);

  const open = (id: number | null) => setParams(id ? { open: String(id) } : {}, { replace: true });

  return (
    <div className="max-w-6xl mx-auto">
      <PageHeader
        title="Inbox"
        description={
          <>
            {unreadCount ? `${plural(unreadCount, "unread email")} · ${importantCount} marked important` : "You're all caught up."}
            {gmail && (
              <span className="block text-xs mt-0.5">
                {gmail.email}
                {gmail.lastSyncedAt && ` · synced ${timeAgo(gmail.lastSyncedAt)}`}
              </span>
            )}
          </>
        }
        actions={
          <>
            {gmail && !needsReauth && (
              <Button variant="outline" size="sm" onClick={() => syncGmail()} disabled={gmailSyncing}>
                <RefreshCw className={gmailSyncing ? "animate-spin" : ""} /> {gmailSyncing ? "Syncing…" : "Sync"}
              </Button>
            )}
            {unreadCount > 0 && (
              <Button variant="outline" size="sm" onClick={markAllEmailsRead}>
                <CheckCheck /> Mark all read
              </Button>
            )}
          </>
        }
      />

      {(!gmail || needsReauth) && (
        <div
          className={cn(
            "flex flex-col sm:flex-row sm:items-center gap-3 rounded-xl border px-4 py-3 mb-4 text-sm",
            needsReauth ? "bg-amber-50 border-amber-200 dark:bg-amber-500/10 dark:border-amber-500/25" : "bg-brand-soft border-brand/20"
          )}
        >
          {needsReauth ? (
            <AlertTriangle size={16} className="text-amber-600 dark:text-amber-300 shrink-0" />
          ) : (
            <Info size={16} className="text-brand shrink-0" />
          )}
          <p className="flex-1">
            {needsReauth
              ? "Gmail access expired, so new mail isn't syncing. Reconnect to pick up where you left off."
              : "These are sample emails. Connect Gmail to see your real inbox (read-only: Timon never sends or deletes mail)."}
          </p>
          <Button size="sm" onClick={connect} disabled={connecting} className="self-start sm:self-auto">
            {connecting ? <Loader2 className="animate-spin" /> : <Mail />} {needsReauth ? "Reconnect" : "Connect Gmail"}
          </Button>
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center gap-3 mb-4">
        <Tabs
          label="Filter email"
          value={filter}
          onChange={setFilter}
          options={[
            { value: "all", label: "All" },
            ...(actionCount > 0 || filter === "action"
              ? [{ value: "action" as const, label: "Needs action", count: actionCount }]
              : []),
            { value: "unread", label: "Unread", count: unreadCount },
            { value: "important", label: "Important", count: importantCount },
          ]}
        />
        <div className="sm:ml-auto flex items-center gap-2 h-9 rounded-lg border bg-card px-3 sm:w-64 shadow-xs focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/15">
          <Search size={14} className="text-muted-foreground" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Filter inbox"
            aria-label="Filter inbox"
            className="bg-transparent text-sm outline-none flex-1 min-w-0 placeholder:text-muted-foreground/80"
          />
        </div>
      </div>

      <SplitView
        hasSelection={!!selected}
        onBack={() => open(null)}
        placeholder={<EmptyState icon={<MailOpen size={20} />} title="Select an email" description="Pick a message from the list to read it here." />}
        list={
          visible.length === 0 ? (
            <EmptyState
              icon={<InboxIcon size={20} />}
              title="Nothing here"
              description={
                emails.length === 0 && gmail
                  ? "No inbox mail from the last 30 days (Promotions and Social are skipped)."
                  : "No emails match this view."
              }
            />
          ) : (
            <ul className="divide-y">
              {visible.map((e) => (
                <li key={e.id}>
                  <button
                    onClick={() => open(e.id)}
                    className={cn(
                      "relative w-full flex items-start gap-3 px-4 py-3.5 text-left transition-colors",
                      e.id === openId ? "bg-accent" : "hover:bg-accent/50"
                    )}
                  >
                    {e.unread && <span className="absolute left-1.5 top-1/2 -translate-y-1/2 size-1.5 rounded-full bg-brand" />}
                    <Avatar name={e.from} />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <p className={cn("text-sm truncate", e.unread ? "font-semibold" : "font-medium text-muted-foreground")}>
                          {e.from}
                        </p>
                        <span className="text-[11px] text-muted-foreground shrink-0">{e.time}</span>
                      </div>
                      <p className={cn("text-sm truncate", e.unread ? "text-foreground" : "text-muted-foreground")}>{e.subject}</p>
                      <p className="text-xs text-muted-foreground truncate mt-0.5">{e.preview}</p>
                      {(e.project || e.priority === "high" || e.needsAction) && (
                        <div className="flex items-center gap-1.5 mt-2 flex-wrap">
                          {e.needsAction && <NeedsActionBadge />}
                          {e.priority === "high" && <PriorityBadge priority="high" />}
                          {e.project && <ProjectTag name={e.project} color={projectColor(e.project)} />}
                        </div>
                      )}
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )
        }
        detail={
          selected && (
            <article className="p-5 sm:p-7 animate-in fade-in duration-200">
              <div className="flex flex-wrap items-center gap-2 mb-3">
                {selected.needsAction && <NeedsActionBadge />}
                <PriorityBadge priority={selected.priority} />
                {selected.project && <ProjectTag name={selected.project} color={projectColor(selected.project)} />}
              </div>
              <h2 className="text-xl font-semibold tracking-tight">{selected.subject}</h2>
              <div className="flex items-center gap-3 mt-4 pb-5 border-b">
                <Avatar name={selected.from} />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium">{selected.from}</p>
                  <p className="text-xs text-muted-foreground truncate">{selected.address}</p>
                </div>
                <span className="text-xs text-muted-foreground shrink-0">{selected.time}</span>
              </div>
              <div className="py-6 text-sm leading-relaxed whitespace-pre-line text-foreground/90">{selected.body}</div>
              <div className="flex flex-wrap gap-2 pt-5 border-t">
                <Button
                  size="sm"
                  disabled={tasked.has(selected.id)}
                  onClick={() => {
                    addTask({
                      title: `Follow up: ${selected.subject.replace(/^Re:\s*/i, "")}`,
                      project: selected.project ?? "Personal",
                      priority: selected.priority,
                      due: selected.priority === "high" ? "Today" : "This week",
                    });
                    setTasked((s) => new Set(s).add(selected.id));
                  }}
                >
                  {tasked.has(selected.id) ? <><Check /> Added to tasks</> : <><ListPlus /> Add to tasks</>}
                </Button>
                <Button size="sm" variant="outline" onClick={() => { setEmailUnread(selected.id, true); open(null); }}>
                  <Mail /> Mark as unread
                </Button>
                {selected.source === "gmail" && selected.threadId && gmail && (
                  <Button size="sm" variant="ghost" asChild>
                    <a href={gmailThreadUrl(gmail.email, selected.threadId)} target="_blank" rel="noopener noreferrer">
                      <ExternalLink /> Open in Gmail
                    </a>
                  </Button>
                )}
              </div>
            </article>
          )
        }
      />
    </div>
  );
}
