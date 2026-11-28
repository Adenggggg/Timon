import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { MessageSquare, MessagesSquare, ListPlus, Check, CheckCheck, MailWarning } from "lucide-react";
import { useWorkspace } from "@/data/WorkspaceContext";
import type { Channel, ProjectColor } from "@/data/mockData";
import { cn } from "@/lib/utils";
import { plural } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Avatar } from "@/components/Avatar";
import { ProjectTag } from "@/components/ProjectTag";
import { PageHeader, EmptyState } from "@/components/PageHeader";
import { SplitView } from "@/components/SplitView";
import { Tabs } from "@/components/Tabs";

const channelStyle: Record<Channel, string> = {
  Slack: "bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300",
  SMS: "bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300",
  WhatsApp: "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300",
};

function ChannelBadge({ channel }: { channel: Channel }) {
  return (
    <span className={cn("text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded", channelStyle[channel])}>
      {channel}
    </span>
  );
}

type Filter = "all" | "unread";

export default function MessagesPage() {
  const { messages, projects, setMessageUnread, markAllMessagesRead, addTask } = useWorkspace();
  const [params, setParams] = useSearchParams();
  const [filter, setFilter] = useState<Filter>("all");
  const [tasked, setTasked] = useState<Set<number>>(new Set());

  const openId = Number(params.get("open")) || null;
  const selected = messages.find((m) => m.id === openId) ?? null;
  const projectColor = (name: string | null): ProjectColor | undefined =>
    projects.find((p) => p.name === name)?.color;

  useEffect(() => {
    if (selected?.unread) setMessageUnread(selected.id, false);
  }, [selected, setMessageUnread]);

  const unreadCount = messages.filter((m) => m.unread).length;
  const visible = messages.filter((m) => filter === "all" || m.unread);
  const open = (id: number | null) => setParams(id ? { open: String(id) } : {}, { replace: true });

  return (
    <div className="max-w-6xl mx-auto">
      <PageHeader
        title="Messages"
        description={unreadCount ? `${plural(unreadCount, "conversation")} waiting on a reply` : "No one's waiting on you."}
        actions={
          unreadCount > 0 && (
            <Button variant="outline" size="sm" onClick={markAllMessagesRead}>
              <CheckCheck /> Mark all read
            </Button>
          )
        }
      />

      <div className="mb-4">
        <Tabs
          label="Filter messages"
          value={filter}
          onChange={setFilter}
          options={[
            { value: "all", label: "All" },
            { value: "unread", label: "Unread", count: unreadCount },
          ]}
        />
      </div>

      <SplitView
        hasSelection={!!selected}
        onBack={() => open(null)}
        placeholder={<EmptyState icon={<MessagesSquare size={20} />} title="Select a conversation" description="Messages from Slack, SMS and more land here." />}
        list={
          visible.length === 0 ? (
            <EmptyState icon={<MessageSquare size={20} />} title="Nothing unread" description="You've read every message." />
          ) : (
            <ul className="divide-y">
              {visible.map((m) => (
                <li key={m.id}>
                  <button
                    onClick={() => open(m.id)}
                    className={cn(
                      "relative w-full flex items-start gap-3 px-4 py-3.5 text-left transition-colors",
                      m.id === openId ? "bg-accent" : "hover:bg-accent/50"
                    )}
                  >
                    {m.unread && <span className="absolute left-1.5 top-1/2 -translate-y-1/2 size-1.5 rounded-full bg-brand" />}
                    <Avatar name={m.from} />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <p className={cn("text-sm truncate", m.unread ? "font-semibold" : "font-medium text-muted-foreground")}>
                          {m.from}
                        </p>
                        <ChannelBadge channel={m.channel} />
                        <span className="ml-auto text-[11px] text-muted-foreground shrink-0">{m.time}</span>
                      </div>
                      <p className={cn("text-sm truncate mt-0.5", m.unread ? "text-foreground" : "text-muted-foreground")}>{m.text}</p>
                      {m.project && (
                        <div className="mt-2">
                          <ProjectTag name={m.project} color={projectColor(m.project)} />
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
            <div className="flex flex-col h-full animate-in fade-in duration-200">
              <div className="flex items-center gap-3 px-5 sm:px-7 py-4 border-b">
                <Avatar name={selected.from} />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="font-medium truncate">{selected.from}</p>
                    <ChannelBadge channel={selected.channel} />
                  </div>
                  {selected.project && <p className="text-xs text-muted-foreground">Linked to {selected.project}</p>}
                </div>
              </div>

              <div className="flex-1 px-5 sm:px-7 py-6 space-y-2 bg-muted/30">
                <p className="text-center text-[11px] text-muted-foreground mb-4">Today</p>
                <div className="flex items-end gap-2 max-w-md">
                  <Avatar name={selected.from} className="size-7 text-[10px]" />
                  <div>
                    <div className="rounded-2xl rounded-bl-md bg-card border px-4 py-2.5 text-sm shadow-xs">{selected.text}</div>
                    <p className="text-[11px] text-muted-foreground mt-1 ml-1">{selected.time}</p>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 px-5 sm:px-7 py-4 border-t">
                <Button
                  size="sm"
                  disabled={tasked.has(selected.id)}
                  onClick={() => {
                    addTask({
                      title: `Reply to ${selected.from}`,
                      project: selected.project ?? "Personal",
                      priority: "medium",
                      due: "Today",
                    });
                    setTasked((s) => new Set(s).add(selected.id));
                  }}
                >
                  {tasked.has(selected.id) ? <><Check /> Added to tasks</> : <><ListPlus /> Remind me to reply</>}
                </Button>
                <Button size="sm" variant="outline" onClick={() => { setMessageUnread(selected.id, true); open(null); }}>
                  <MailWarning /> Mark as unread
                </Button>
              </div>
            </div>
          )
        }
      />
    </div>
  );
}
