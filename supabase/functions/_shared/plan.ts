// Time-aware planning shared by the app (Focus) and the morning brief (Edge Function).
// Pure, dependency-free TypeScript so both Vite and Deno can import it.

export type Estimate = 15 | 30 | 60 | 120;
export const ESTIMATES: Estimate[] = [15, 30, 60, 120];
/** Assumed duration for tasks without an estimate. */
export const DEFAULT_ESTIMATE = 30;

export interface PlanTask {
  id: number | string;
  title: string;
  priority: "high" | "medium" | "low";
  /** YYYY-MM-DD or null */
  dueDate: string | null;
  estimate: number | null;
}

export interface PlanEvent {
  start: string;
  end: string;
  allDay: boolean;
  declined: boolean;
  free: boolean;
}

export interface Block {
  start: number; // ms
  end: number; // ms
}

export const minutesOf = (t: PlanTask) => t.estimate ?? DEFAULT_ESTIMATE;

const RANK = { high: 0, medium: 1, low: 2 } as const;

/** Most urgent first: earliest due date (none last), then priority. Stable for ties. */
export function urgencyOrder<T extends PlanTask>(tasks: T[]): T[] {
  return tasks
    .map((t, i) => ({ t, i }))
    .sort((a, b) => {
      const da = a.t.dueDate ?? "9999-12-31";
      const db = b.t.dueDate ?? "9999-12-31";
      if (da !== db) return da < db ? -1 : 1;
      return RANK[a.t.priority] - RANK[b.t.priority] || a.i - b.i;
    })
    .map((x) => x.t);
}

/** Free gaps of at least `minMinutes` within [from, to), around busy (timed, accepted, not "free") events. */
export function freeBlocks(events: PlanEvent[], from: number, to: number, minMinutes = 15): Block[] {
  const busy = events
    .filter((e) => !e.allDay && !e.declined && !e.free)
    .map((e) => [Math.max(from, Date.parse(e.start)), Math.min(to, Date.parse(e.end))] as const)
    .filter(([a, b]) => b > a)
    .sort((a, b) => a[0] - b[0]);
  const out: Block[] = [];
  let cursor = from;
  for (const [a, b] of busy) {
    if (a - cursor >= minMinutes * 60_000) out.push({ start: cursor, end: a });
    cursor = Math.max(cursor, b);
  }
  if (to - cursor >= minMinutes * 60_000) out.push({ start: cursor, end: to });
  return out;
}

export interface NowPick<T extends PlanTask> {
  task: T;
  /**
   * "fits": the most urgent task fits the free time (or time is unlimited).
   * "swapped": the most urgent task is too big, so a smaller one that fits was chosen.
   * "too-big": nothing fits; the most urgent task is shown anyway.
   */
  kind: "fits" | "swapped" | "too-big";
  /** For "swapped": the bigger, more urgent task that has to wait. */
  deferred?: T;
}

/**
 * What to do now given `freeMinutes` until the next meeting (Infinity if none).
 * Prefers a fitting task due today/overdue, then any fitting task.
 */
export function pickNow<T extends PlanTask>(tasks: T[], freeMinutes: number, today: string): NowPick<T> | null {
  const ordered = urgencyOrder(tasks);
  const top = ordered[0];
  if (!top) return null;
  if (!Number.isFinite(freeMinutes) || minutesOf(top) <= freeMinutes) return { task: top, kind: "fits" };

  const fits = (t: T) => minutesOf(t) <= freeMinutes;
  const dueNow = (t: T) => t.dueDate !== null && t.dueDate <= today;
  const pick = ordered.find((t) => dueNow(t) && fits(t)) ?? ordered.find(fits);
  return pick ? { task: pick, kind: "swapped", deferred: top } : { task: top, kind: "too-big" };
}

export interface PlanItem<T extends PlanTask> {
  task: T;
  start: number;
  end: number;
}

/**
 * Greedy day plan: tasks in urgency order, each into the earliest free block with room.
 * Tasks that don't fit anywhere are left out (they're still on the task list).
 */
export function planDay<T extends PlanTask>(tasks: T[], blocks: Block[], maxItems = 8): PlanItem<T>[] {
  const cursors = blocks.map((b) => ({ ...b, at: b.start })).sort((a, b) => a.start - b.start);
  const plan: PlanItem<T>[] = [];
  for (const task of urgencyOrder(tasks)) {
    if (plan.length >= maxItems) break;
    const ms = minutesOf(task) * 60_000;
    const slot = cursors.find((c) => c.end - c.at >= ms);
    if (!slot) continue;
    plan.push({ task, start: slot.at, end: slot.at + ms });
    slot.at += ms;
  }
  return plan.sort((a, b) => a.start - b.start);
}

/** "15 min", "1 h", "2 h+" */
export function estimateLabel(min: number | null) {
  if (min === null) return null;
  if (min >= 120) return "2 h+";
  if (min >= 60) return `${min / 60} h`;
  return `${min} min`;
}
