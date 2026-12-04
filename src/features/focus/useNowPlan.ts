import { useMemo } from "react";
import type { CalendarState } from "@/features/calendar/useCalendar";
import type { FocusTask } from "./useFocusPlan";
import { toISODate } from "@/lib/dates";
import { dayStart, eventsBetween, nowState } from "@/lib/schedule";
import { freeBlocks, minutesOf, pickNow, planDay, type NowPick, type PlanItem } from "@/lib/plan";

/** Plans cover free time from now until this local hour (or end of day, if later now). */
const WORKDAY_END_HOUR = 18;

export interface NowPlan {
  /** What Up next should show, and why. Null when there are no open tasks. */
  pick: NowPick<FocusTask> | null;
  /** Minutes free until the next meeting (Infinity if none / no calendar); 0 while in a meeting. */
  freeMinutes: number;
  /** Title of the meeting that ends the free time, if any. */
  nextMeeting: { title: string; start: string } | null;
  /** In a meeting right now. */
  current: { title: string; end: string } | null;
  /** Start of the next free gap long enough for `minutes`, later today. */
  nextGapFor: (minutes: number) => Date | null;
  /** Suggested schedule for today's remaining free time. */
  plan: PlanItem<FocusTask>[];
  /** False when Calendar isn't available, so time-fitting is off. */
  calendarAware: boolean;
}

/** Combines open tasks with calendar free time: what to do now, and a plan for the rest of today. */
export function useNowPlan(open: FocusTask[], calendar: CalendarState, now: Date): NowPlan {
  return useMemo(() => {
    const today = toISODate(now);
    if (calendar.kind !== "ok") {
      return {
        pick: pickNow(open, Infinity, today),
        freeMinutes: Infinity,
        nextMeeting: null,
        current: null,
        nextGapFor: () => null,
        plan: [],
        calendarAware: false,
      };
    }

    const events = eventsBetween(calendar.events, dayStart(now), dayStart(now, 1));
    const s = nowState(events, now);
    // Start planning from the next 5-minute mark.
    const from = Math.ceil(now.getTime() / 300_000) * 300_000;
    const workdayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), WORKDAY_END_HOUR).getTime();
    const to = Math.max(workdayEnd, from); // nothing to plan after hours
    const blocks = freeBlocks(events, from, to);

    // While in a meeting, suggest what to do right after it.
    const pick = s.current ? pickNow(open, Infinity, today) : pickNow(open, s.freeMinutes, today);

    return {
      pick,
      freeMinutes: s.freeMinutes,
      nextMeeting: s.next ? { title: s.next.title, start: s.next.start } : null,
      current: s.current ? { title: s.current.title, end: s.current.end } : null,
      nextGapFor: (minutes: number) => {
        const nowFreeEnd = s.freeUntil ? s.freeUntil.getTime() : from;
        const gap = blocks.find((b) => b.start >= nowFreeEnd && b.end - b.start >= minutes * 60_000);
        return gap ? new Date(gap.start) : null;
      },
      plan: planDay(open, blocks, 6),
      calendarAware: true,
    };
  }, [open, calendar, now]);
}

export { minutesOf };
