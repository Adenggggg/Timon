import { Clock } from "lucide-react";
import { cn } from "@/lib/utils";
import type { DueLabel } from "@/data/model";

const text: Record<DueLabel, string> = {
  Yesterday: "Overdue",
  Today: "Due today",
  Tomorrow: "Tomorrow",
  Friday: "Friday",
  "This week": "This week",
  "Next week": "Next week",
  Later: "Later",
};

export function DueChip({ due, done = false, className }: { due: DueLabel; done?: boolean; className?: string }) {
  const urgent = !done && (due === "Today" || due === "Yesterday");
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 text-xs shrink-0",
        urgent ? "text-red-600 dark:text-red-400 font-medium" : "text-muted-foreground",
        className
      )}
    >
      <Clock size={12} />
      {text[due]}
    </span>
  );
}
