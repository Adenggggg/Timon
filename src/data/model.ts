// Domain types and display styles shared across the app.
// Data now lives in Supabase (see supabase/migrations and src/data/api.ts).

export type Priority = "high" | "medium" | "low";
export type ProjectColor = "coral" | "blue" | "amber" | "teal";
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
  dueSoon: boolean;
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
};

export const priorityStyle: Record<Priority, string> = {
  high: "text-red-700 bg-red-50 ring-red-600/15 dark:text-red-300 dark:bg-red-500/10 dark:ring-red-400/20",
  medium: "text-amber-700 bg-amber-50 ring-amber-600/20 dark:text-amber-300 dark:bg-amber-500/10 dark:ring-amber-400/20",
  low: "text-muted-foreground bg-muted ring-border",
};

export const priorityLabel: Record<Priority, string> = { high: "High", medium: "Medium", low: "Low" };
