import { Timer } from "lucide-react";
import { cn } from "@/lib/utils";
import { estimateLabel } from "@/lib/plan";

/** "⏱ 30 min" — renders nothing when the task has no estimate. */
export function EstimateChip({ minutes, className }: { minutes: number | null; className?: string }) {
  const label = estimateLabel(minutes);
  if (!label) return null;
  return (
    <span className={cn("inline-flex items-center gap-1 text-xs text-muted-foreground shrink-0", className)}>
      <Timer size={12} />
      {label}
    </span>
  );
}
