import type { DueLabel } from "@/data/model";

// All due-date math is in the user's local time zone, with weeks running Monday–Sunday.

const DAY = 86_400_000;

function startOfDay(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function addDays(d: Date, n: number) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}

/** Monday of the week containing `d`. */
function startOfWeek(d: Date) {
  const day = (d.getDay() + 6) % 7; // Mon=0 … Sun=6
  return addDays(startOfDay(d), -day);
}

/** Local date → "YYYY-MM-DD" */
export function toISODate(d: Date) {
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

/** "YYYY-MM-DD" → local Date at midnight */
export function fromISODate(s: string) {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function daysBetween(a: Date, b: Date) {
  return Math.round((startOfDay(b).getTime() - startOfDay(a).getTime()) / DAY);
}

/** Real due date → the relative label the UI shows. */
export function dueLabelFor(dueDate: string | null, now = new Date()): DueLabel {
  if (!dueDate) return "Later";
  const due = fromISODate(dueDate);
  const diff = daysBetween(now, due);
  if (diff < 0) return "Yesterday";
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  const thisWeek = startOfWeek(now);
  const nextWeek = addDays(thisWeek, 7);
  if (due < nextWeek) return due.getDay() === 5 ? "Friday" : "This week";
  if (due < addDays(nextWeek, 7)) return "Next week";
  return "Later";
}

/**
 * Relative label picked in the UI (dialog, snooze) → a concrete due date.
 * "Yesterday" (overdue) has no forward meaning, so it maps to today.
 */
export function dueDateFor(label: DueLabel, now = new Date()): string {
  const today = startOfDay(now);
  switch (label) {
    case "Yesterday":
    case "Today":
      return toISODate(today);
    case "Tomorrow":
      return toISODate(addDays(today, 1));
    case "Friday": {
      const ahead = (5 - today.getDay() + 7) % 7; // 0 if today is Friday
      return toISODate(addDays(today, ahead));
    }
    case "This week": {
      // Two days out, capped at Sunday; on weekends this rolls to tomorrow at the latest.
      const sunday = addDays(startOfWeek(today), 6);
      const target = addDays(today, 2);
      return toISODate(target <= sunday ? target : addDays(today, 1));
    }
    case "Next week":
      return toISODate(addDays(startOfWeek(today), 7));
    case "Later":
      return toISODate(addDays(today, 14));
  }
}

/** Inbox-style timestamp: "9:14 AM" today, "Yesterday", weekday this week, else "Nov 3". */
export function receivedLabel(iso: string, now = new Date()) {
  const d = new Date(iso);
  const diff = daysBetween(d, now);
  if (diff <= 0) return d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  if (diff === 1) return "Yesterday";
  if (diff < 7) return d.toLocaleDateString(undefined, { weekday: "short" });
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
