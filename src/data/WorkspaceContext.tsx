import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  emails as seedEmails,
  messages as seedMessages,
  projects as seedProjects,
  type Email,
  type Message,
  type Project,
  type Task,
  type Priority,
  type DueLabel,
} from "./mockData";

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
  due?: DueLabel;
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
  addTask: (task: TaskInput) => number;
  updateTask: (taskId: number, patch: TaskPatch) => void;
  deleteTask: (taskId: number) => RemovedTask | null;
  restoreTask: (removed: RemovedTask) => void;
  snoozeTask: (taskId: number, until: DueLabel) => void;
  setEmailUnread: (id: number, unread: boolean) => void;
  setMessageUnread: (id: number, unread: boolean) => void;
  markAllEmailsRead: () => void;
  markAllMessagesRead: () => void;
  resetDemoData: () => void;
}

interface Persisted {
  emails: Email[];
  messages: Message[];
  projects: Project[];
}

// Bump the version when the mock data shape changes so stale saves are ignored.
const STORAGE_KEY = "timon.workspace.v1";

function load(): Persisted | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as Persisted;
    return Array.isArray(data.projects) && Array.isArray(data.emails) && Array.isArray(data.messages) ? data : null;
  } catch {
    return null;
  }
}

function findTask(projects: Project[], taskId: number) {
  for (const p of projects) {
    const index = p.tasks.findIndex((t) => t.id === taskId);
    if (index !== -1) return { project: p, task: p.tasks[index], index };
  }
  return null;
}

const nextTaskId = (projects: Project[]) =>
  Math.max(0, ...projects.flatMap((p) => p.tasks.map((t) => t.id))) + 1;

const WorkspaceContext = createContext<WorkspaceValue | undefined>(undefined);

/**
 * Workspace state seeded from mock data and saved to localStorage.
 * Swap these setters for API calls once real integrations land.
 */
export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [initial] = useState(load);
  const [emails, setEmails] = useState(initial?.emails ?? seedEmails);
  const [messages, setMessages] = useState(initial?.messages ?? seedMessages);
  const [projects, setProjects] = useState(initial?.projects ?? seedProjects);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ emails, messages, projects }));
    } catch {
      // storage full or unavailable — state still works for this session
    }
  }, [emails, messages, projects]);

  const value = useMemo<WorkspaceValue>(() => {
    const mapTask = (taskId: number, fn: (t: Task) => Task) =>
      setProjects((ps) => ps.map((p) => ({ ...p, tasks: p.tasks.map((t) => (t.id === taskId ? fn(t) : t)) })));

    return {
      emails,
      messages,
      projects,

      toggleTask: (taskId) => mapTask(taskId, (t) => ({ ...t, done: !t.done })),

      addTask: ({ title, project, priority = "medium", due = "This week" }) => {
        const id = nextTaskId(projects);
        setProjects((ps) => {
          const target = ps.some((p) => p.name === project) ? project : ps[ps.length - 1]?.name;
          return ps.map((p) =>
            p.name === target ? { ...p, tasks: [...p.tasks, { id, title, priority, due, done: false }] } : p
          );
        });
        return id;
      },

      updateTask: (taskId, { project, ...fields }) =>
        setProjects((ps) => {
          const found = findTask(ps, taskId);
          if (!found) return ps;
          const updated = { ...found.task, ...fields };
          // Same project: update in place to keep ordering stable.
          if (!project || project === found.project.name) {
            return ps.map((p) =>
              p.id === found.project.id ? { ...p, tasks: p.tasks.map((t) => (t.id === taskId ? updated : t)) } : p
            );
          }
          // Moved: remove from the old project, append to the new one.
          return ps.map((p) => {
            if (p.id === found.project.id) return { ...p, tasks: p.tasks.filter((t) => t.id !== taskId) };
            if (p.name === project) return { ...p, tasks: [...p.tasks, updated] };
            return p;
          });
        }),

      deleteTask: (taskId) => {
        const found = findTask(projects, taskId);
        if (!found) return null;
        setProjects((ps) => ps.map((p) => ({ ...p, tasks: p.tasks.filter((t) => t.id !== taskId) })));
        return { task: found.task, project: found.project.name, index: found.index };
      },

      restoreTask: ({ task, project, index }) =>
        setProjects((ps) =>
          ps.map((p) => {
            if (p.name !== project || p.tasks.some((t) => t.id === task.id)) return p;
            const tasks = [...p.tasks];
            tasks.splice(Math.min(index, tasks.length), 0, task);
            return { ...p, tasks };
          })
        ),

      snoozeTask: (taskId, until) => mapTask(taskId, (t) => ({ ...t, due: until })),

      setEmailUnread: (id, unread) => setEmails((es) => es.map((e) => (e.id === id ? { ...e, unread } : e))),
      setMessageUnread: (id, unread) => setMessages((ms) => ms.map((m) => (m.id === id ? { ...m, unread } : m))),
      markAllEmailsRead: () => setEmails((es) => es.map((e) => ({ ...e, unread: false }))),
      markAllMessagesRead: () => setMessages((ms) => ms.map((m) => ({ ...m, unread: false }))),

      resetDemoData: () => {
        setEmails(seedEmails);
        setMessages(seedMessages);
        setProjects(seedProjects);
      },
    };
  }, [emails, messages, projects]);

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace() {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error("useWorkspace must be used within a WorkspaceProvider");
  return ctx;
}
