import { NavLink } from "react-router-dom";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

interface NavItemProps {
  icon: LucideIcon;
  label: string;
  to: string;
  count?: number;
}

export default function NavItem({ icon: Icon, label, to, count = 0 }: NavItemProps) {
  return (
    <NavLink
      to={to}
      end={to === "/"}
      className={({ isActive }) =>
        cn(
          "group relative w-full flex items-center gap-3 px-3 h-9 rounded-lg text-sm font-medium transition-colors",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40",
          isActive
            ? "bg-accent text-foreground"
            : "text-muted-foreground hover:bg-accent/60 hover:text-foreground"
        )
      }
    >
      {({ isActive }) => (
        <>
          {isActive && (
            <span className="absolute -left-4 top-1/2 -translate-y-1/2 h-5 w-[3px] rounded-r-full bg-brand" />
          )}
          <Icon size={17} className={cn("shrink-0", isActive ? "text-brand" : "")} />
          <span className="flex-1 text-left">{label}</span>
          {count > 0 && (
            <span
              className={cn(
                "tabular text-[11px] min-w-5 h-5 px-1.5 rounded-full flex items-center justify-center",
                isActive ? "bg-brand text-white dark:text-primary-foreground" : "bg-muted text-muted-foreground"
              )}
            >
              {count}
            </span>
          )}
        </>
      )}
    </NavLink>
  );
}
