import { Timer } from "lucide-react";
import type { FocusTask } from "./useFocusPlan";
import type { NowPlan } from "./useNowPlan";
import { useTaskActions } from "@/features/tasks/TaskActionsContext";
import { ESTIMATES, estimateLabel, minutesOf } from "@/lib/plan";
import { formatDuration, formatTime } from "@/lib/schedule";

/** Why this task is Up next given your calendar, plus a one-click estimate if it has none. */
export function FitLine({ task, plan }: { task: FocusTask; plan: NowPlan }) {
  const actions = useTaskActions();
  const pick = plan.pick;
  const est = minutesOf(task);
  const estText = task.estimate ? estimateLabel(task.estimate) : `~${est} min (est.)`;

  let text: string | null = null;
  if (plan.calendarAware && pick) {
    if (plan.current) {
      text = `Right after “${plan.current.title}” (ends ${formatTime(plan.current.end)}).`;
    } else if (plan.nextMeeting && Number.isFinite(plan.freeMinutes)) {
      const before = `before “${plan.nextMeeting.title}” at ${formatTime(plan.nextMeeting.start)}`;
      if (pick.kind === "fits" || pick.kind === "swapped") {
        text = `${estText}. Fits your ${formatDuration(plan.freeMinutes)} ${before}.`;
        if (pick.kind === "swapped" && pick.deferred) {
          const gap = plan.nextGapFor(minutesOf(pick.deferred));
          text += ` “${pick.deferred.title}” (${estimateLabel(minutesOf(pick.deferred))}) ${
            gap ? `waits for your ${formatTime(gap)} gap` : "needs a longer gap than you have left today"
          }.`;
        }
      } else {
        const gap = plan.nextGapFor(est);
        text = `Needs ${estText}; you have ${formatDuration(plan.freeMinutes)} ${before}. ${
          gap ? `Next long-enough gap: ${formatTime(gap)}.` : "No long-enough gap left today."
        }`;
      }
    } else {
      text = `${estText}. No more meetings today.`;
    }
  }

  return (
    <div className="mt-3 space-y-2">
      {text && (
        <p className="text-sm text-muted-foreground flex items-start gap-1.5">
          <Timer size={14} className="text-brand shrink-0 mt-0.5" />
          <span>{text}</span>
        </p>
      )}
      {task.estimate === null && (
        <div className="flex items-center gap-1.5 flex-wrap text-xs">
          <span className="text-muted-foreground">How long will this take?</span>
          {ESTIMATES.map((m) => (
            <button
              key={m}
              onClick={() => actions.setEstimate(task, m)}
              className="px-2 py-0.5 rounded-md border bg-card hover:bg-accent hover:border-ring/40 transition-colors"
            >
              {estimateLabel(m)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
