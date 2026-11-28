import { useMemo } from "react";
import { useWorkspace } from "@/data/WorkspaceContext";
import type { Task, ProjectColor, DueLabel } from "@/data/mockData";

export interface FocusTask extends Task {
  project: string;
  color: ProjectColor;
}

const PRIORITY_ORDER: Record<Task["priority"], number> = { high: 0, medium: 1, low: 2 };
export const DUE_ORDER: Record<DueLabel, number> = {
  Yesterday: -1,
  Today: 0,
  Tomorrow: 1,
  "This week": 2,
  Friday: 2,
  "Next week": 3,
};

const byUrgency = (a: FocusTask, b: FocusTask) =>
  DUE_ORDER[a.due] - DUE_ORDER[b.due] || PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority];

/** Open tasks across all projects, most urgent first, plus completed ones for the "done" list. */
export function useFocusPlan(): { open: FocusTask[]; done: FocusTask[] } {
  const { projects } = useWorkspace();
  return useMemo(() => {
    const all: FocusTask[] = projects.flatMap((p) =>
      p.tasks.map((t) => ({ ...t, project: p.name, color: p.color }))
    );
    return {
      open: all.filter((t) => !t.done).sort(byUrgency),
      done: all.filter((t) => t.done),
    };
  }, [projects]);
}
