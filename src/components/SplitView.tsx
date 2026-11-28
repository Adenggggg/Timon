import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * List + reading pane. Side by side on large screens; on small screens the
 * detail replaces the list when something is selected.
 */
export function SplitView({
  list,
  detail,
  placeholder,
  hasSelection,
  onBack,
}: {
  list: ReactNode;
  detail: ReactNode;
  placeholder: ReactNode;
  hasSelection: boolean;
  onBack: () => void;
}) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-[minmax(20rem,24rem)_minmax(0,1fr)] gap-4 lg:h-[calc(100dvh-15rem)] lg:min-h-[28rem]">
      <div
        className={cn(
          "rounded-xl border bg-card shadow-xs overflow-hidden lg:overflow-y-auto scrollbar-thin",
          hasSelection && "hidden lg:block"
        )}
      >
        {list}
      </div>
      <div
        className={cn(
          "rounded-xl border bg-card shadow-xs overflow-hidden lg:overflow-y-auto scrollbar-thin",
          !hasSelection && "hidden lg:flex lg:items-center lg:justify-center"
        )}
      >
        {hasSelection ? (
          <>
            <button
              onClick={onBack}
              className="lg:hidden flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground px-5 pt-4"
            >
              <ArrowLeft size={15} /> Back
            </button>
            {detail}
          </>
        ) : (
          placeholder
        )}
      </div>
    </div>
  );
}
