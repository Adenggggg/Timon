import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import {
  emails as seedEmails,
  messages as seedMessages,
  projects as seedProjects,
  type Email,
  type Message,
  type Project,
  type Priority,
  type DueLabel,
} from "./mockData";

interface NewTask {
  title: string;
  project: string;
  priority?: Priority;
  due?: DueLabel;
}

interface WorkspaceValue {
  emails: Email[];
  messages: Message[];
  projects: Project[];
  toggleTask: (taskId: number) => void;
  addTask: (task: NewTask) => void;
  setEmailUnread: (id: number, unread: boolean) => void;
  setMessageUnread: (id: number, unread: boolean) => void;
  markAllEmailsRead: () => void;
  markAllMessagesRead: () => void;
}

const WorkspaceContext = createContext<WorkspaceValue | undefined>(undefined);

/**
 * In-memory workspace state seeded from mock data.
 * Swap these setters for API calls once real integrations land.
 */
export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [emails, setEmails] = useState(seedEmails);
  const [messages, setMessages] = useState(seedMessages);
  const [projects, setProjects] = useState(seedProjects);

  const value = useMemo<WorkspaceValue>(
    () => ({
      emails,
      messages,
      projects,
      toggleTask: (taskId) =>
        setProjects((ps) =>
          ps.map((p) => ({
            ...p,
            tasks: p.tasks.map((t) => (t.id === taskId ? { ...t, done: !t.done } : t)),
          }))
        ),
      addTask: ({ title, project, priority = "medium", due = "This week" }) =>
        setProjects((ps) => {
          const nextId = Math.max(0, ...ps.flatMap((p) => p.tasks.map((t) => t.id))) + 1;
          const target = ps.some((p) => p.name === project) ? project : ps[ps.length - 1]?.name;
          return ps.map((p) =>
            p.name === target
              ? { ...p, tasks: [...p.tasks, { id: nextId, title, priority, due, done: false }] }
              : p
          );
        }),
      setEmailUnread: (id, unread) =>
        setEmails((es) => es.map((e) => (e.id === id ? { ...e, unread } : e))),
      setMessageUnread: (id, unread) =>
        setMessages((ms) => ms.map((m) => (m.id === id ? { ...m, unread } : m))),
      markAllEmailsRead: () => setEmails((es) => es.map((e) => ({ ...e, unread: false }))),
      markAllMessagesRead: () => setMessages((ms) => ms.map((m) => ({ ...m, unread: false }))),
    }),
    [emails, messages, projects]
  );

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace() {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error("useWorkspace must be used within a WorkspaceProvider");
  return ctx;
}
