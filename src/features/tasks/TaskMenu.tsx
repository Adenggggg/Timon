import { MoreHorizontal, Pencil, Trash2, AlarmClock, CalendarClock, CalendarArrowUp, Undo2, Timer } from "lucide-react";
import type { DueLabel, Task } from "@/data/model";
import { Menu, type MenuEntry } from "@/components/Menu";
import { ESTIMATES, estimateLabel } from "@/lib/plan";
import { cn } from "@/lib/utils";
import { useTaskActions } from "./TaskActionsContext";

const SNOOZE: { due: DueLabel; label: string; icon: typeof AlarmClock }[] = [
  { due: "Tomorrow", label: "Tomorrow", icon: AlarmClock },
  { due: "This week", label: "Later this week", icon: CalendarClock },
  { due: "Next week", label: "Next week", icon: CalendarArrowUp },
];

/** "…" menu for a task: edit, snooze, reopen, delete. */
export function TaskMenu({ task, project, className }: { task: Task; project: string; className?: string }) {
  const actions = useTaskActions();

  const entries: MenuEntry[] = [
    { type: "item", label: "Edit", icon: Pencil, onSelect: () => actions.edit(task, project) },
  ];
  if (task.done) {
    entries.push({ type: "item", label: "Mark not done", icon: Undo2, onSelect: () => actions.toggle(task) });
  } else {
    entries.push({ type: "separator" }, { type: "label", label: "Snooze until" });
    for (const s of SNOOZE) {
      if (s.due !== task.due) {
        entries.push({ type: "item", label: s.label, icon: s.icon, onSelect: () => actions.snooze(task, s.due) });
      }
    }
    entries.push({ type: "separator" }, { type: "label", label: "Time needed" });
    for (const min of ESTIMATES) {
      entries.push({
        type: "item",
        label: estimateLabel(min)!,
        icon: Timer,
        hint: task.estimate === min ? "✓" : undefined,
        onSelect: () => actions.setEstimate(task, task.estimate === min ? null : min),
      });
    }
  }
  entries.push({ type: "separator" }, { type: "item", label: "Delete", icon: Trash2, danger: true, onSelect: () => actions.remove(task) });

  return (
    <Menu
      label={`Actions for ${task.title}`}
      entries={entries}
      trigger={(props) => (
        <button
          type="button"
          {...props}
          className={cn(
            "size-8 flex items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground transition-all",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40",
            // Quiet until hovered on devices with a mouse; always visible on touch.
            "[@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 focus-visible:opacity-100 aria-expanded:opacity-100",
            className
          )}
        >
          <MoreHorizontal size={16} />
        </button>
      )}
    />
  );
}
