import { cn } from "@/lib/utils";

/** Timon compass mark. Inherits color from `currentColor`, so it adapts to light/dark. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" fill="none" aria-hidden="true" className={cn("size-6", className)}>
      <circle cx="16" cy="16" r="12.5" stroke="currentColor" strokeWidth="2.6" />
      <path d="M16 6.5 19 16l-3 9.5L13 16 16 6.5Z" fill="currentColor" />
      <path d="M16 6.5 19 16l-3 9.5V6.5Z" fill="currentColor" opacity=".55" />
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <span className="size-8 rounded-lg bg-primary text-primary-foreground flex items-center justify-center shadow-sm">
        <LogoMark className="size-5" />
      </span>
      <span className="font-semibold tracking-tight text-[15px]">Timon</span>
    </div>
  );
}
