import { cn } from "@/lib/utils";
import { priorityLabel, priorityStyle, type Priority } from "@/data/mockData";

export function PriorityBadge({ priority, className }: { priority: Priority; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full ring-1 ring-inset shrink-0",
        priorityStyle[priority],
        className
      )}
    >
      {priority === "high" && <span className="size-1.5 rounded-full bg-current" />}
      {priorityLabel[priority]}
    </span>
  );
}
