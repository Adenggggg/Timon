import { cn } from "@/lib/utils";
import { colorMap, type ProjectColor } from "@/data/mockData";

export function ProjectTag({
  name,
  color,
  className,
}: {
  name: string;
  color?: ProjectColor;
  className?: string;
}) {
  const c = color ? colorMap[color] : null;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-[11px] font-medium px-2 py-0.5 rounded-md border",
        c ? `${c.bg} ${c.text} ${c.border}` : "bg-muted text-muted-foreground border-border",
        className
      )}
    >
      <span className={cn("size-1.5 rounded-full", c ? c.dot : "bg-muted-foreground")} />
      {name}
    </span>
  );
}
