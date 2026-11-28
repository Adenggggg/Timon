import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export type MenuEntry =
  | { type: "item"; label: string; icon?: LucideIcon; onSelect: () => void; danger?: boolean; hint?: string }
  | { type: "label"; label: string }
  | { type: "separator" };

const WIDTH = 208;

/**
 * Dropdown rendered in a portal with fixed positioning, so it isn't clipped by
 * `overflow-hidden` cards. Closes on outside click, Escape, scroll or resize.
 */
export function Menu({
  trigger,
  entries,
  label,
}: {
  trigger: (props: { onClick: () => void; "aria-expanded": boolean; "aria-haspopup": "menu"; "aria-label": string }) => ReactNode;
  entries: MenuEntry[];
  label: string;
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const anchorRef = useRef<HTMLSpanElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!open || !anchorRef.current) return;
    const r = anchorRef.current.getBoundingClientRect();
    const menuH = menuRef.current?.offsetHeight ?? 240;
    const flipUp = r.bottom + menuH + 8 > window.innerHeight && r.top > menuH + 8;
    setPos({
      top: flipUp ? r.top - menuH - 6 : r.bottom + 6,
      left: Math.max(8, Math.min(r.right - WIDTH, window.innerWidth - WIDTH - 8)),
    });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!menuRef.current?.contains(t) && !anchorRef.current?.contains(t)) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const items = Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>("[role=menuitem]") ?? []);
        const i = items.indexOf(document.activeElement as HTMLButtonElement);
        const next = e.key === "ArrowDown" ? (i + 1) % items.length : (i - 1 + items.length) % items.length;
        items[next]?.focus();
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", close);
    window.addEventListener("scroll", close, true);
    // Focus the first item for keyboard users.
    requestAnimationFrame(() => menuRef.current?.querySelector<HTMLButtonElement>("[role=menuitem]")?.focus());
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", close);
      window.removeEventListener("scroll", close, true);
    };
  }, [open]);

  return (
    <>
      <span ref={anchorRef} className="inline-flex">
        {trigger({ onClick: () => setOpen((o) => !o), "aria-expanded": open, "aria-haspopup": "menu", "aria-label": label })}
      </span>
      {open &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            aria-label={label}
            style={{ top: pos?.top ?? -9999, left: pos?.left ?? -9999, width: WIDTH }}
            className="fixed z-50 rounded-xl border bg-popover text-popover-foreground shadow-lg p-1 animate-in fade-in zoom-in-95 duration-100"
          >
            {entries.map((e, i) => {
              if (e.type === "separator") return <div key={i} className="h-px bg-border my-1 -mx-1" />;
              if (e.type === "label")
                return (
                  <p key={i} className="px-2.5 pt-1.5 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    {e.label}
                  </p>
                );
              const Icon = e.icon;
              return (
                <button
                  key={i}
                  role="menuitem"
                  onClick={() => {
                    setOpen(false);
                    e.onSelect();
                  }}
                  className={cn(
                    "w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-md text-sm text-left outline-none",
                    e.danger ? "text-destructive hover:bg-destructive/10 focus:bg-destructive/10" : "hover:bg-accent focus:bg-accent"
                  )}
                >
                  {Icon && <Icon size={15} className={e.danger ? "" : "text-muted-foreground"} />}
                  <span className="flex-1">{e.label}</span>
                  {e.hint && <span className="text-xs text-muted-foreground">{e.hint}</span>}
                </button>
              );
            })}
          </div>,
          document.body
        )}
    </>
  );
}
