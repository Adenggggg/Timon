import type { CalendarEvent } from "@/data/model";

/** Local midnight of `d`'s day, shifted by `days`. */
export function dayStart(d: Date, days = 0) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);
}

const t = (iso: string) => new Date(iso).getTime();

/** Events overlapping [from, to). All-day events use their local date. */
export function eventsBetween(events: CalendarEvent[], from: Date, to: Date) {
  return events.filter((e) => t(e.start) < to.getTime() && t(e.end) > from.getTime());
}

/** Busy = a timed event you haven't declined and that isn't marked "free". */
export function isBusy(e: CalendarEvent) {
  return !e.allDay && !e.declined && !e.free;
}

export interface NowState {
  /** Busy event happening right now (the one ending soonest if several overlap). */
  current: CalendarEvent | null;
  /** Next busy event starting later today. */
  next: CalendarEvent | null;
  /** When free time ends: next busy start today, or null if the rest of today is free. Null while busy. */
  freeUntil: Date | null;
  /** Minutes of free time from now (Infinity if the rest of the day is free; 0 while busy). */
  freeMinutes: number;
}

export function nowState(events: CalendarEvent[], now: Date): NowState {
  const n = now.getTime();
  const endOfDay = dayStart(now, 1).getTime();
  const busy = events.filter(isBusy);
  const current = busy.filter((e) => t(e.start) <= n && t(e.end) > n).sort((a, b) => t(a.end) - t(b.end))[0] ?? null;
  const next = busy.filter((e) => t(e.start) > n && t(e.start) < endOfDay).sort((a, b) => t(a.start) - t(b.start))[0] ?? null;
  if (current) return { current, next, freeUntil: null, freeMinutes: 0 };
  return {
    current: null,
    next,
    freeUntil: next ? new Date(next.start) : null,
    freeMinutes: next ? Math.round((t(next.start) - n) / 60_000) : Infinity,
  };
}

/** "45 min", "1 h 40 min", "2 h" */
export function formatDuration(minutes: number) {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

export function formatTime(iso: string | Date) {
  return new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

/** "in 25 min", "in 1 h 5 min", "now" */
export function startsIn(iso: string, now: Date) {
  const min = Math.round((t(iso) - now.getTime()) / 60_000);
  return min <= 0 ? "now" : `in ${formatDuration(min)}`;
}

function escapeRegExp(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Best project for a meeting: the project name appears in the title (whole words), or an
 * attendee has emailed you about that project. Returns null when nothing clearly matches.
 */
export function matchProject(
  event: CalendarEvent,
  projects: { name: string }[],
  emails: { address: string; project: string | null }[]
): string | null {
  const title = event.title.toLowerCase();
  const byTitle = projects
    .filter((p) => new RegExp(`(^|[^a-z0-9])${escapeRegExp(p.name.toLowerCase())}($|[^a-z0-9])`).test(title))
    .sort((a, b) => b.name.length - a.name.length)[0];
  if (byTitle) return byTitle.name;

  const attendees = new Set(event.attendees.map((a) => a.email));
  const counts = new Map<string, number>();
  for (const e of emails) {
    if (e.project && attendees.has(e.address.toLowerCase())) counts.set(e.project, (counts.get(e.project) ?? 0) + 1);
  }
  const best = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  return best ? best[0] : null;
}
