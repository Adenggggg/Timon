import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

export function TaskCheck({
  done,
  onToggle,
  label,
  className,
}: {
  done: boolean;
  onToggle: () => void;
  label: string;
  className?: string;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={done}
      aria-label={done ? `Mark "${label}" as not done` : `Mark "${label}" as done`}
      onClick={onToggle}
      className={cn(
        "group/check size-5 shrink-0 rounded-full border-[1.5px] flex items-center justify-center transition-all",
        "focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40",
        done
          ? "bg-success border-success text-white"
          : "border-muted-foreground/40 text-transparent hover:border-success hover:text-success/70",
        className
      )}
    >
      <Check size={12} strokeWidth={3} />
    </button>
  );
}
