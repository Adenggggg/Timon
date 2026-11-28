import { cn } from "@/lib/utils";
import { initials } from "@/lib/format";

const tones = [
  "bg-indigo-100 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-200",
  "bg-sky-100 text-sky-700 dark:bg-sky-500/20 dark:text-sky-200",
  "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-200",
  "bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200",
  "bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-200",
  "bg-violet-100 text-violet-700 dark:bg-violet-500/20 dark:text-violet-200",
];

function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

export function Avatar({
  name,
  className,
  solid = false,
}: {
  name: string;
  className?: string;
  /** Use the brand navy instead of a name-derived tint (e.g. for the signed-in user). */
  solid?: boolean;
}) {
  return (
    <span
      className={cn(
        "size-9 shrink-0 rounded-full flex items-center justify-center text-xs font-semibold select-none",
        solid ? "bg-primary text-primary-foreground" : tones[hash(name) % tones.length],
        className
      )}
      aria-hidden="true"
    >
      {initials(name)}
    </span>
  );
}
