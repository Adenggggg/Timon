// Supabase data access. The rest of the app talks to WorkspaceContext, which calls these.
// Row-level security scopes every query to the signed-in user, so no user_id filters are needed.
import { db } from "@/lib/supabase";
import { dueLabelFor, receivedLabel } from "@/lib/dates";
import type { Channel, Email, EmailSource, GmailStatus, Message, Priority, Project, ProjectColor, Task, TaskSuggestion } from "./model";

interface ProjectRow {
  id: number;
  name: string;
  color: ProjectColor;
  due_soon: boolean;
}

interface TaskRow {
  id: number;
  project_id: number;
  title: string;
  done: boolean;
  priority: Priority;
  due_date: string | null;
  source_email_id: number | null;
}

interface EmailRow {
  id: number;
  source: EmailSource;
  external_id: string | null;
  thread_id: string | null;
  project_id: number | null;
  from_name: string;
  address: string;
  subject: string;
  preview: string;
  body: string;
  unread: boolean;
  priority: Priority;
  received_at: string;
  needs_action: boolean | null;
}

interface MessageRow {
  id: number;
  project_id: number | null;
  from_name: string;
  channel: Channel;
  text: string;
  unread: boolean;
  received_at: string;
}

export interface WorkspaceData {
  projects: Project[];
  emails: Email[];
  messages: Message[];
  /** null = Gmail not connected (or the Gmail migration isn't applied yet). */
  gmail: GmailStatus | null;
  /** Pending AI task suggestions (empty if triage isn't set up). */
  suggestions: TaskSuggestion[];
}

const TASK_COLS = "id, project_id, title, done, priority, due_date, source_email_id";

export function toTask(r: TaskRow): Task {
  return {
    id: r.id,
    title: r.title,
    done: r.done,
    priority: r.priority,
    dueDate: r.due_date,
    due: dueLabelFor(r.due_date),
    sourceEmailId: r.source_email_id,
  };
}

function unwrap<T>({ data, error }: { data: T | null; error: { message: string; code?: string } | null }): T {
  if (error) {
    // 42501 = insufficient_privilege: the role lacks table grants, usually a migration that wasn't run.
    if (error.code === "42501" && /permission denied for table/i.test(error.message)) {
      throw new Error(`${error.message}. Run every file in supabase/migrations in your project's SQL editor.`);
    }
    // PGRST205 / 42P01: table missing, i.e. the init migration hasn't been run.
    // 42703: column missing, i.e. a newer migration hasn't been run.
    if (error.code === "PGRST205" || error.code === "42P01" || error.code === "42703") {
      throw new Error(`${error.message}. Run supabase/migrations in your project's SQL editor.`);
    }
    throw new Error(error.message);
  }
  return data as T;
}

export async function fetchWorkspace(): Promise<WorkspaceData> {
  const client = db();
  const [p, t, e, m, gmail, suggestionRows] = await Promise.all([
    client.from("projects").select("id, name, color, due_soon").order("id"),
    client.from("tasks").select(TASK_COLS).order("id"),
    client
      .from("emails")
      .select("id, source, external_id, thread_id, project_id, from_name, address, subject, preview, body, unread, priority, received_at, needs_action")
      .order("received_at", { ascending: false }),
    client
      .from("messages")
      .select("id, project_id, from_name, channel, text, unread, received_at")
      .order("received_at", { ascending: false }),
    fetchGmailStatus(),
    fetchSuggestionRows(),
  ]);
  const projectRows = unwrap<ProjectRow[]>(p);
  const taskRows = unwrap<TaskRow[]>(t);
  const emailRows = unwrap<EmailRow[]>(e);
  const messageRows = unwrap<MessageRow[]>(m);

  const nameOf = new Map(projectRows.map((r) => [r.id, r.name]));

  return {
    projects: projectRows.map((r) => ({
      id: r.id,
      name: r.name,
      color: r.color,
      dueSoon: r.due_soon,
      tasks: taskRows.filter((x) => x.project_id === r.id).map(toTask),
    })),
    gmail,
    suggestions: suggestionRows.map((r) => ({
      id: r.id,
      emailId: r.email_id,
      title: r.title,
      dueDate: r.due_date,
      due: dueLabelFor(r.due_date),
      priority: r.priority,
      project: r.project_id ? (nameOf.get(r.project_id) ?? null) : null,
      reason: r.reason,
      from: r.emails?.from_name ?? "",
      subject: r.emails?.subject ?? "",
    })),
    emails: emailRows.map((r) => ({
      id: r.id,
      source: r.source,
      externalId: r.external_id,
      threadId: r.thread_id,
      from: r.from_name,
      address: r.address,
      subject: r.subject,
      preview: r.preview,
      body: r.body,
      receivedAt: r.received_at,
      time: receivedLabel(r.received_at),
      unread: r.unread,
      priority: r.priority,
      project: r.project_id ? (nameOf.get(r.project_id) ?? null) : null,
      needsAction: r.needs_action,
    })),
    messages: messageRows.map((r) => ({
      id: r.id,
      from: r.from_name,
      channel: r.channel,
      text: r.text,
      receivedAt: r.received_at,
      time: receivedLabel(r.received_at),
      unread: r.unread,
      project: r.project_id ? (nameOf.get(r.project_id) ?? null) : null,
    })),
  };
}

export interface TaskFields {
  project_id?: number;
  title?: string;
  done?: boolean;
  priority?: Priority;
  due_date?: string | null;
}

/** Insert a task. Pass `id` to restore a deleted task under its original id (undo). */
export async function insertTask(fields: TaskFields & { project_id: number; title: string; id?: number }): Promise<Task> {
  return toTask(unwrap<TaskRow>(await db().from("tasks").insert(fields).select(TASK_COLS).single()));
}

export async function updateTask(id: number, fields: TaskFields): Promise<void> {
  unwrap(await db().from("tasks").update(fields).eq("id", id));
}

export async function deleteTask(id: number): Promise<void> {
  unwrap(await db().from("tasks").delete().eq("id", id));
}

export async function setEmailsUnread(ids: number[], unread: boolean): Promise<void> {
  if (ids.length) unwrap(await db().from("emails").update({ unread }).in("id", ids));
}

export async function setMessagesUnread(ids: number[], unread: boolean): Promise<void> {
  if (ids.length) unwrap(await db().from("messages").update({ unread }).in("id", ids));
}

export async function resetDemoData(): Promise<void> {
  unwrap(await db().rpc("reset_demo_data"));
}

// ───────── Gmail ─────────

/** Tolerant: a missing table (migration not yet run) just means "not connected". */
export async function fetchGmailStatus(): Promise<GmailStatus | null> {
  const { data, error } = await db()
    .from("gmail_accounts")
    .select("email, status, last_synced_at, last_error")
    .maybeSingle();
  if (error || !data) {
    if (error) console.warn("Gmail status unavailable:", error.message);
    return null;
  }
  return { email: data.email, status: data.status, lastSyncedAt: data.last_synced_at, lastError: data.last_error };
}

export interface GmailSyncResult {
  status: "ok" | "needs_reauth";
  added: number;
  markedRead: number;
  /** Absent when the deployed function predates AI triage. */
  triaged?: number;
  suggested?: number;
}

/** Sent with connect/sync so "by Friday" resolves to the user's local Friday. */
function browserTimeZone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return undefined;
  }
}

async function gmailFunction<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await db().functions.invoke("gmail", { body });
  if (error) {
    // FunctionsHttpError carries the Response; surface the function's own message.
    const ctx = (error as { context?: Response }).context;
    let message = error.message;
    if (ctx && typeof ctx.json === "function") {
      const payload = await ctx.json().catch(() => null);
      if (payload?.error) message = payload.error;
    }
    if (/Failed to send a request|Failed to fetch/i.test(message)) {
      message = "Gmail service unreachable. Are the Edge Functions deployed?";
    }
    throw new Error(message);
  }
  return data as T;
}

/** Returns Google's consent URL; the caller navigates the browser there. */
export async function startGmailConnect(): Promise<string> {
  const { url } = await gmailFunction<{ url: string }>({ action: "connect", returnTo: window.location.origin, timeZone: browserTimeZone() });
  return url;
}

export function syncGmail(): Promise<GmailSyncResult> {
  return gmailFunction<GmailSyncResult>({ action: "sync", timeZone: browserTimeZone() });
}

export async function disconnectGmail(): Promise<void> {
  await gmailFunction({ action: "disconnect" });
}

/** Deep link to the thread in Gmail, in the right account. */
export function gmailThreadUrl(accountEmail: string, threadId: string) {
  return `https://mail.google.com/mail/?authuser=${encodeURIComponent(accountEmail)}#all/${encodeURIComponent(threadId)}`;
}

// ───────── AI task suggestions ─────────

interface SuggestionRow {
  id: number;
  email_id: number;
  title: string;
  due_date: string | null;
  priority: Priority;
  project_id: number | null;
  reason: string;
  emails: { from_name: string; subject: string } | null;
}

/** Tolerant: before the triage migration runs there are simply no suggestions. */
async function fetchSuggestionRows(): Promise<SuggestionRow[]> {
  const { data, error } = await db()
    .from("task_suggestions")
    .select("id, email_id, title, due_date, priority, project_id, reason, emails(from_name, subject)")
    .eq("status", "pending")
    .order("created_at", { ascending: false });
  if (error) {
    console.warn("Task suggestions unavailable:", error.message);
    return [];
  }
  return (data ?? []) as unknown as SuggestionRow[];
}

/** Creates the task (linked to its email) and marks the suggestion accepted, atomically. */
export async function acceptSuggestion(id: number): Promise<number> {
  return unwrap<number>(await db().rpc("accept_task_suggestion", { suggestion_id: id }));
}

export async function setSuggestionStatus(id: number, status: "pending" | "dismissed"): Promise<void> {
  unwrap(await db().from("task_suggestions").update({ status }).eq("id", id));
}
