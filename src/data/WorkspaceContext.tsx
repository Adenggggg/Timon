import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AlertTriangle, Loader2 } from "lucide-react";
import type { Email, GmailStatus, Message, Project, Task, TaskSuggestion, Priority, DueLabel } from "./model";
import { plural } from "@/lib/format";
import * as api from "./api";
import { dueDateFor, dueLabelFor } from "@/lib/dates";
import { useToast } from "@/components/Toast";
import { Button } from "@/components/ui/button";

export interface TaskInput {
  title: string;
  project: string;
  priority?: Priority;
  due?: DueLabel;
}

export interface TaskPatch {
  title?: string;
  project?: string;
  priority?: Priority;
  /** Relative label from the UI; converted to a date. Ignored if unchanged. */
  due?: DueLabel;
  /** Exact date (wins over `due`), e.g. when undoing a snooze. */
  dueDate?: string | null;
  done?: boolean;
}

/** Everything needed to put a deleted task back exactly where it was. */
export interface RemovedTask {
  task: Task;
  project: string;
  index: number;
}

interface WorkspaceValue {
  emails: Email[];
  messages: Message[];
  projects: Project[];
  toggleTask: (taskId: number) => void;
  addTask: (task: TaskInput) => void;
  updateTask: (taskId: number, patch: TaskPatch) => void;
  deleteTask: (taskId: number) => RemovedTask | null;
  restoreTask: (removed: RemovedTask) => void;
  snoozeTask: (taskId: number, until: DueLabel) => void;
  setEmailUnread: (id: number, unread: boolean) => void;
  setMessageUnread: (id: number, unread: boolean) => void;
  markAllEmailsRead: () => void;
  markAllMessagesRead: () => void;
  resetDemoData: () => Promise<void>;

  /** null when Gmail isn't connected. */
  gmail: GmailStatus | null;
  gmailSyncing: boolean;
  /** Redirects the browser to Google's consent screen. */
  connectGmail: () => Promise<void>;
  /** Pull new mail. `silent` hides "up to date" toasts (used for background syncs). */
  syncGmail: (opts?: { silent?: boolean }) => Promise<void>;
  disconnectGmail: () => Promise<void>;

  /** Tasks Claude proposed from email, awaiting Accept / Dismiss. */
  suggestions: TaskSuggestion[];
  acceptSuggestion: (id: number) => Promise<void>;
  /** Dismiss with an Undo toast. */
  dismissSuggestion: (id: number) => void;
}

const WorkspaceContext = createContext<WorkspaceValue | undefined>(undefined);

const REFETCH_AFTER_MS = 30_000;
/** Background Gmail sync when the last one is older than this. */
const GMAIL_STALE_MS = 5 * 60_000;

function findTask(projects: Project[], taskId: number) {
  for (const p of projects) {
    const index = p.tasks.findIndex((t) => t.id === taskId);
    if (index !== -1) return { project: p, task: p.tasks[index], index };
  }
  return null;
}

/**
 * The signed-in user's workspace, loaded from Supabase.
 * Mutations update local state immediately (optimistic) and then persist;
 * if a write fails we show an error and re-sync from the server.
 */
export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const toast = useToast();
  const [data, setData] = useState<api.WorkspaceData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const lastFetch = useRef(0);
  // New tasks get a temporary negative id until the insert returns the real one.
  const pendingIds = useRef(new Map<number, Promise<number>>());
  const tempId = useRef(-1);

  const load = useCallback(async () => {
    lastFetch.current = Date.now();
    try {
      setData(await api.fetchWorkspace());
      setLoadError(null);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // ── Gmail ──
  const [gmailSyncing, setGmailSyncing] = useState(false);
  const syncInFlight = useRef(false);
  const lastAutoSync = useRef(0);

  const syncGmail = useCallback(
    async ({ silent = false }: { silent?: boolean } = {}) => {
      if (syncInFlight.current) return;
      syncInFlight.current = true;
      setGmailSyncing(true);
      try {
        const r = await api.syncGmail();
        await load();
        if (r.status === "needs_reauth") {
          toast({ message: "Gmail access expired. Reconnect it in Settings." });
        } else if (r.added > 0 || r.suggested) {
          const parts = [
            r.added > 0 && `${plural(r.added, "new email")} from Gmail`,
            r.suggested && `${plural(r.suggested, "suggested task")} on Focus`,
          ].filter(Boolean);
          toast({ message: parts.join(" · ") });
        } else if (!silent) {
          toast({ message: "Inbox is up to date" });
        }
      } catch (e) {
        if (silent) console.warn("Background Gmail sync failed:", e);
        else toast({ message: `Gmail sync failed: ${e instanceof Error ? e.message : "network error"}` });
      } finally {
        syncInFlight.current = false;
        setGmailSyncing(false);
      }
    },
    [load, toast]
  );

  // Auto-sync on load / tab focus when the last sync is stale (at most once per GMAIL_STALE_MS).
  const gmailStatus = data?.gmail;
  useEffect(() => {
    if (!gmailStatus || gmailStatus.status !== "active") return;
    const last = gmailStatus.lastSyncedAt ? Date.parse(gmailStatus.lastSyncedAt) : 0;
    const now = Date.now();
    if (now - last < GMAIL_STALE_MS || now - lastAutoSync.current < GMAIL_STALE_MS) return;
    lastAutoSync.current = now;
    syncGmail({ silent: true });
  }, [gmailStatus, syncGmail]);

  // Re-sync when the tab regains focus: picks up changes from other devices and
  // re-derives "Today"/"Overdue" labels if the date rolled over.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible" && Date.now() - lastFetch.current > REFETCH_AFTER_MS) load();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [load]);

  const value = useMemo<WorkspaceValue | null>(() => {
    if (!data) return null;
    const { projects, emails, messages, gmail, suggestions } = data;

    const setProjects = (fn: (ps: Project[]) => Project[]) => setData((d) => (d ? { ...d, projects: fn(d.projects) } : d));
    const setEmails = (fn: (es: Email[]) => Email[]) => setData((d) => (d ? { ...d, emails: fn(d.emails) } : d));
    const setMessages = (fn: (ms: Message[]) => Message[]) => setData((d) => (d ? { ...d, messages: fn(d.messages) } : d));

    /** Run a server write; on failure tell the user and reload the truth. */
    const persist = (write: () => Promise<unknown>) => {
      write().catch((e: unknown) => {
        toast({ message: `Couldn't save: ${e instanceof Error ? e.message : "network error"}` });
        load();
      });
    };
    const realId = async (id: number) => (id < 0 ? await pendingIds.current.get(id)! : id);
    const projectId = (name: string) => projects.find((p) => p.name === name)?.id;

    const patchTask = (taskId: number, patch: TaskPatch) => {
      const found = findTask(projects, taskId);
      if (!found) return;
      const { task } = found;

      const fields: api.TaskFields = {};
      if (patch.title !== undefined) fields.title = patch.title;
      if (patch.priority !== undefined) fields.priority = patch.priority;
      if (patch.done !== undefined) fields.done = patch.done;
      if (patch.dueDate !== undefined) fields.due_date = patch.dueDate;
      else if (patch.due !== undefined && patch.due !== task.due) fields.due_date = dueDateFor(patch.due);
      const target = patch.project && patch.project !== found.project.name ? projects.find((p) => p.name === patch.project) : undefined;
      if (target) fields.project_id = target.id;
      if (Object.keys(fields).length === 0) return;

      const updated: Task = {
        ...task,
        title: fields.title ?? task.title,
        priority: fields.priority ?? task.priority,
        done: fields.done ?? task.done,
        dueDate: fields.due_date !== undefined ? fields.due_date : task.dueDate,
      };
      updated.due = dueLabelFor(updated.dueDate);

      setProjects((ps) =>
        ps.map((p) => {
          if (target) {
            if (p.id === found.project.id) return { ...p, tasks: p.tasks.filter((t) => t.id !== taskId) };
            if (p.id === target.id) return { ...p, tasks: [...p.tasks, updated] };
            return p;
          }
          return p.id === found.project.id ? { ...p, tasks: p.tasks.map((t) => (t.id === taskId ? updated : t)) } : p;
        })
      );
      persist(async () => api.updateTask(await realId(taskId), fields));
    };

    return {
      emails,
      messages,
      projects,

      toggleTask: (taskId) => {
        const t = findTask(projects, taskId)?.task;
        if (t) patchTask(taskId, { done: !t.done });
      },

      addTask: ({ title, project, priority = "medium", due = "This week" }) => {
        const pid = projectId(project) ?? projects[projects.length - 1]?.id;
        if (pid === undefined) return;
        const id = tempId.current--;
        const dueDate = dueDateFor(due);
        const optimistic: Task = { id, title, priority, done: false, dueDate, due: dueLabelFor(dueDate), sourceEmailId: null };
        setProjects((ps) => ps.map((p) => (p.id === pid ? { ...p, tasks: [...p.tasks, optimistic] } : p)));

        const insert = api.insertTask({ project_id: pid, title, priority, due_date: dueDate });
        const idPromise = insert.then((t) => t.id);
        idPromise.catch(() => {}); // failure is reported below; this copy just must not be "unhandled"
        pendingIds.current.set(id, idPromise);
        insert
          .then((saved) =>
            setProjects((ps) => ps.map((p) => ({ ...p, tasks: p.tasks.map((t) => (t.id === id ? { ...t, id: saved.id } : t)) })))
          )
          .catch((e: unknown) => {
            toast({ message: `Couldn't add task: ${e instanceof Error ? e.message : "network error"}` });
            load();
          });
        // Entries are kept for the session so stale references (e.g. an undo toast) still resolve.
      },

      updateTask: patchTask,

      deleteTask: (taskId) => {
        const found = findTask(projects, taskId);
        if (!found) return null;
        setProjects((ps) => ps.map((p) => ({ ...p, tasks: p.tasks.filter((t) => t.id !== taskId) })));
        persist(async () => api.deleteTask(await realId(taskId)));
        return { task: found.task, project: found.project.name, index: found.index };
      },

      restoreTask: ({ task, project, index }) => {
        const pid = projectId(project);
        if (pid === undefined) return;
        setProjects((ps) =>
          ps.map((p) => {
            if (p.id !== pid || p.tasks.some((t) => t.id === task.id)) return p;
            const tasks = [...p.tasks];
            tasks.splice(Math.min(index, tasks.length), 0, task);
            return { ...p, tasks };
          })
        );
        persist(async () =>
          api.insertTask({
            id: await realId(task.id),
            project_id: pid,
            title: task.title,
            done: task.done,
            priority: task.priority,
            due_date: task.dueDate,
          })
        );
      },

      snoozeTask: (taskId, until) => patchTask(taskId, { due: until }),

      setEmailUnread: (id, unread) => {
        setEmails((es) => es.map((e) => (e.id === id ? { ...e, unread } : e)));
        persist(() => api.setEmailsUnread([id], unread));
      },
      setMessageUnread: (id, unread) => {
        setMessages((ms) => ms.map((m) => (m.id === id ? { ...m, unread } : m)));
        persist(() => api.setMessagesUnread([id], unread));
      },
      markAllEmailsRead: () => {
        const ids = emails.filter((e) => e.unread).map((e) => e.id);
        setEmails((es) => es.map((e) => ({ ...e, unread: false })));
        persist(() => api.setEmailsUnread(ids, false));
      },
      markAllMessagesRead: () => {
        const ids = messages.filter((m) => m.unread).map((m) => m.id);
        setMessages((ms) => ms.map((m) => ({ ...m, unread: false })));
        persist(() => api.setMessagesUnread(ids, false));
      },

      resetDemoData: async () => {
        await api.resetDemoData();
        await load();
      },

      gmail,
      gmailSyncing,
      syncGmail,
      connectGmail: async () => {
        window.location.assign(await api.startGmailConnect());
      },
      disconnectGmail: async () => {
        await api.disconnectGmail();
        await load();
      },

      suggestions,
      acceptSuggestion: async (id) => {
        const s = suggestions.find((x) => x.id === id);
        setData((d) => (d ? { ...d, suggestions: d.suggestions.filter((x) => x.id !== id) } : d));
        try {
          await api.acceptSuggestion(id);
          await load(); // pick up the new task with its real id
          if (s) toast({ message: `Added "${s.title}" to your tasks` });
        } catch (e) {
          toast({ message: `Couldn't add task: ${e instanceof Error ? e.message : "network error"}` });
          load();
        }
      },
      dismissSuggestion: (id) => {
        const s = suggestions.find((x) => x.id === id);
        if (!s) return;
        setData((d) => (d ? { ...d, suggestions: d.suggestions.filter((x) => x.id !== id) } : d));
        persist(() => api.setSuggestionStatus(id, "dismissed"));
        toast({
          message: "Suggestion dismissed",
          action: {
            label: "Undo",
            onClick: () => {
              setData((d) => (d ? { ...d, suggestions: [s, ...d.suggestions] } : d));
              persist(() => api.setSuggestionStatus(id, "pending"));
            },
          },
        });
      },
    };
  }, [data, load, toast, gmailSyncing, syncGmail]);

  if (!value) {
    return (
      <div className="h-dvh w-full bg-background flex items-center justify-center p-6">
        {loadError ? (
          <div className="max-w-sm text-center">
            <div className="size-11 rounded-full bg-destructive/10 text-destructive flex items-center justify-center mx-auto mb-3">
              <AlertTriangle size={20} />
            </div>
            <p className="font-medium">Couldn't load your workspace</p>
            <p className="text-sm text-muted-foreground mt-1 break-words">{loadError}</p>
            <Button className="mt-5" onClick={load}>
              Try again
            </Button>
          </div>
        ) : (
          <div className="flex items-center gap-2.5 text-sm text-muted-foreground">
            <Loader2 size={16} className="animate-spin" /> Loading your workspace…
          </div>
        )}
      </div>
    );
  }

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace() {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error("useWorkspace must be used within a WorkspaceProvider");
  return ctx;
}
