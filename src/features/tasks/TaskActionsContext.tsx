import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useWorkspace } from "@/data/WorkspaceContext";
import type { DueLabel, Task } from "@/data/model";
import { useToast } from "@/components/Toast";
import { TaskDialog, type TaskDraft } from "./TaskDialog";

interface TaskActions {
  /** Toggle done; completing shows an undo toast. */
  toggle: (task: Task) => void;
  remove: (task: Task) => void;
  snooze: (task: Task, until: DueLabel) => void;
  edit: (task: Task, project: string) => void;
  create: (defaults?: Partial<TaskDraft>) => void;
  /** Set or clear a task's time estimate (minutes). */
  setEstimate: (task: Task, estimate: number | null) => void;
}

const TaskActionsContext = createContext<TaskActions | undefined>(undefined);

const snoozeText: Record<DueLabel, string> = {
  Yesterday: "yesterday",
  Today: "today",
  Tomorrow: "tomorrow",
  Friday: "Friday",
  "This week": "later this week",
  "Next week": "next week",
  Later: "later",
};

function isTyping(el: EventTarget | null) {
  const t = el as HTMLElement | null;
  return !!t && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName));
}

/**
 * Task actions with undo toasts, plus the shared create/edit dialog.
 * Press "N" anywhere (outside a text field) to add a task.
 */
export function TaskActionsProvider({ children }: { children: ReactNode }) {
  const ws = useWorkspace();
  const toast = useToast();
  const [draft, setDraft] = useState<TaskDraft | null>(null);

  const defaultProject = ws.projects[0]?.name ?? "";

  const actions = useMemo<TaskActions>(
    () => ({
      toggle: (task) => {
        ws.toggleTask(task.id);
        if (!task.done) {
          toast({ message: `Done: ${task.title}`, action: { label: "Undo", onClick: () => ws.toggleTask(task.id) } });
        }
      },
      remove: (task) => {
        const removed = ws.deleteTask(task.id);
        if (removed) toast({ message: "Task deleted", action: { label: "Undo", onClick: () => ws.restoreTask(removed) } });
      },
      snooze: (task, until) => {
        const previous = task.dueDate;
        ws.snoozeTask(task.id, until);
        toast({
          message: `Snoozed until ${snoozeText[until]}`,
          action: { label: "Undo", onClick: () => ws.updateTask(task.id, { dueDate: previous }) },
        });
      },
      edit: (task, project) =>
        setDraft({ id: task.id, title: task.title, project, priority: task.priority, due: task.due, estimate: task.estimate }),
      create: (defaults) =>
        setDraft({ title: "", project: defaultProject, priority: "medium", due: "Today", estimate: null, ...defaults }),
      setEstimate: (task, estimate) => ws.updateTask(task.id, { estimate }),
    }),
    [ws, toast, defaultProject]
  );

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key.toLowerCase() !== "n" || e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target)) return;
      if (document.querySelector("dialog[open]")) return;
      e.preventDefault();
      actions.create();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [actions]);

  function save(d: TaskDraft) {
    if (d.id === undefined) {
      ws.addTask(d);
      toast({ message: `Added to ${d.project}` });
    } else {
      ws.updateTask(d.id, { title: d.title, project: d.project, priority: d.priority, due: d.due, estimate: d.estimate });
    }
    setDraft(null);
  }

  function removeFromDialog(id: number) {
    const task = ws.projects.flatMap((p) => p.tasks).find((t) => t.id === id);
    setDraft(null);
    if (task) actions.remove(task);
  }

  return (
    <TaskActionsContext.Provider value={actions}>
      {children}
      <TaskDialog draft={draft} onClose={() => setDraft(null)} onSave={save} onDelete={removeFromDialog} />
    </TaskActionsContext.Provider>
  );
}

export function useTaskActions() {
  const ctx = useContext(TaskActionsContext);
  if (!ctx) throw new Error("useTaskActions must be used within a TaskActionsProvider");
  return ctx;
}
