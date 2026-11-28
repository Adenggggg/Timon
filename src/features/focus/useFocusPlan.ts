import { useMemo } from "react";
import { useWorkspace } from "@/data/WorkspaceContext";
import type { Task, ProjectColor } from "@/data/model";

export interface FocusTask extends Task {
  project: string;
  color: ProjectColor;
}

const PRIORITY_ORDER: Record<Task["priority"], number> = { high: 0, medium: 1, low: 2 };
/** Earliest due date first (no date last), then priority. Dates are YYYY-MM-DD so string compare works. */
export function byUrgency(a: Task, b: Task) {
  const da = a.dueDate ?? "9999-12-31";
  const dbb = b.dueDate ?? "9999-12-31";
  return da < dbb ? -1 : da > dbb ? 1 : PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority];
}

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
