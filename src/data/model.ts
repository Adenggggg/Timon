// Domain types and display styles shared across the app.
// Data now lives in Supabase (see supabase/migrations and src/data/api.ts).

export type Priority = "high" | "medium" | "low";
export type ProjectColor = "coral" | "blue" | "amber" | "teal" | "violet" | "rose" | "emerald" | "slate";
export const PROJECT_COLORS: ProjectColor[] = ["coral", "amber", "emerald", "teal", "blue", "violet", "rose", "slate"];
/** Friendly, relative due label derived from a task's real due date (see lib/dates.ts). "Yesterday" means overdue. */
export type DueLabel = "Yesterday" | "Today" | "Tomorrow" | "Friday" | "This week" | "Next week" | "Later";
export type Channel = "Slack" | "SMS" | "WhatsApp";

export type EmailSource = "demo" | "gmail";

export interface Email {
  id: number;
  source: EmailSource;
  /** Gmail message / thread ids (null for demo emails). */
  externalId: string | null;
  threadId: string | null;
  from: string;
  address: string;
  subject: string;
  preview: string;
  body: string;
  /** ISO timestamp */
  receivedAt: string;
  /** Display label derived from receivedAt, e.g. "9:14 AM", "Yesterday", "Mon". */
  time: string;
  unread: boolean;
  priority: Priority;
  project: string | null;
}

export interface Message {
  id: number;
  from: string;
  channel: Channel;
  text: string;
  receivedAt: string;
  time: string;
  unread: boolean;
  project: string | null;
}

export interface Task {
  id: number;
  title: string;
  done: boolean;
  priority: Priority;
  /** YYYY-MM-DD, or null for no due date */
  dueDate: string | null;
  /** Derived from dueDate */
  due: DueLabel;
  /** Rough minutes needed (15/30/60/120), or null if not estimated. */
  estimate: number | null;
}

/** The user's Gmail connection as visible to the browser (never includes tokens). */
export interface GmailStatus {
  email: string;
  status: "active" | "needs_reauth";
  lastSyncedAt: string | null;
  lastError: string | null;
  /** Read-only Calendar access granted (false for connections made before Calendar existed). */
  calendar: boolean;
  /** Permission to send the morning brief from your Gmail to yourself. */
  send: boolean;
}

export interface BriefSettings {
  enabled: boolean;
  /** "HH:MM" local time */
  time: string;
  timeZone: string;
  lastSentOn: string | null;
  lastError: string | null;
}

/** A Google Calendar event, fetched live (never stored). */
export interface CalendarEvent {
  id: string;
  title: string;
  start: string;
  end: string;
  allDay: boolean;
  location: string | null;
  meetingUrl: string | null;
  htmlLink: string | null;
  attendees: { email: string; name: string | null }[];
  declined: boolean;
  free: boolean;
}

export interface Project {
  id: number;
  name: string;
  color: ProjectColor;
  tasks: Task[];
}

export const colorMap: Record<
  ProjectColor,
  { bg: string; text: string; border: string; dot: string; bar: string }
> = {
  coral: {
    bg: "bg-orange-50 dark:bg-orange-500/10",
    text: "text-orange-700 dark:text-orange-300",
    border: "border-orange-200 dark:border-orange-500/25",
    dot: "bg-orange-500",
    bar: "bg-orange-500",
  },
  blue: {
    bg: "bg-blue-50 dark:bg-blue-500/10",
    text: "text-blue-700 dark:text-blue-300",
    border: "border-blue-200 dark:border-blue-500/25",
    dot: "bg-blue-500",
    bar: "bg-blue-500",
  },
  amber: {
    bg: "bg-amber-50 dark:bg-amber-500/10",
    text: "text-amber-700 dark:text-amber-300",
    border: "border-amber-200 dark:border-amber-500/25",
    dot: "bg-amber-500",
    bar: "bg-amber-500",
  },
  teal: {
    bg: "bg-teal-50 dark:bg-teal-500/10",
    text: "text-teal-700 dark:text-teal-300",
    border: "border-teal-200 dark:border-teal-500/25",
    dot: "bg-teal-500",
    bar: "bg-teal-500",
  },
  violet: {
    bg: "bg-violet-50 dark:bg-violet-500/10",
    text: "text-violet-700 dark:text-violet-300",
    border: "border-violet-200 dark:border-violet-500/25",
    dot: "bg-violet-500",
    bar: "bg-violet-500",
  },
  rose: {
    bg: "bg-rose-50 dark:bg-rose-500/10",
    text: "text-rose-700 dark:text-rose-300",
    border: "border-rose-200 dark:border-rose-500/25",
    dot: "bg-rose-500",
    bar: "bg-rose-500",
  },
  emerald: {
    bg: "bg-emerald-50 dark:bg-emerald-500/10",
    text: "text-emerald-700 dark:text-emerald-300",
    border: "border-emerald-200 dark:border-emerald-500/25",
    dot: "bg-emerald-500",
    bar: "bg-emerald-500",
  },
  slate: {
    bg: "bg-slate-100 dark:bg-slate-500/15",
    text: "text-slate-700 dark:text-slate-300",
    border: "border-slate-200 dark:border-slate-500/30",
    dot: "bg-slate-500",
    bar: "bg-slate-500",
  },
};

/** A project is "due soon" when it has an open task due within 2 days (or overdue). */
export function isDueSoon(p: Project, today: string): boolean {
  const [y, m, d] = today.split("-").map(Number);
  const limit = new Date(Date.UTC(y, m - 1, d + 2)).toISOString().slice(0, 10);
  return p.tasks.some((t) => !t.done && t.dueDate !== null && t.dueDate <= limit);
}

export const priorityStyle: Record<Priority, string> = {
  high: "text-red-700 bg-red-50 ring-red-600/15 dark:text-red-300 dark:bg-red-500/10 dark:ring-red-400/20",
  medium: "text-amber-700 bg-amber-50 ring-amber-600/20 dark:text-amber-300 dark:bg-amber-500/10 dark:ring-amber-400/20",
  low: "text-muted-foreground bg-muted ring-border",
};

export const priorityLabel: Record<Priority, string> = { high: "High", medium: "Medium", low: "Low" };
