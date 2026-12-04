// Supabase data access. The rest of the app talks to WorkspaceContext, which calls these.
// Row-level security scopes every query to the signed-in user, so no user_id filters are needed.
import { db } from "@/lib/supabase";
import { dueLabelFor, receivedLabel } from "@/lib/dates";
import type { BriefSettings, CalendarEvent, Channel, Email, EmailSource, GmailStatus, Message, Priority, Project, ProjectColor, Task } from "./model";

interface ProjectRow {
  id: number;
  name: string;
  color: ProjectColor;
}

interface TaskRow {
  id: number;
  project_id: number;
  title: string;
  done: boolean;
  priority: Priority;
  due_date: string | null;
  estimate_min: number | null;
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
}

const TASK_COLS = "id, project_id, title, done, priority, due_date, estimate_min";

export function toTask(r: TaskRow): Task {
  return {
    id: r.id,
    title: r.title,
    done: r.done,
    priority: r.priority,
    dueDate: r.due_date,
    due: dueLabelFor(r.due_date),
    estimate: r.estimate_min ?? null,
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
  const [p, t, e, m, gmail] = await Promise.all([
    client.from("projects").select("id, name, color").order("id"),
    client.from("tasks").select(TASK_COLS).order("id"),
    client
      .from("emails")
      .select("id, source, external_id, thread_id, project_id, from_name, address, subject, preview, body, unread, priority, received_at")
      .order("received_at", { ascending: false }),
    client
      .from("messages")
      .select("id, project_id, from_name, channel, text, unread, received_at")
      .order("received_at", { ascending: false }),
    fetchGmailStatus(),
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
      tasks: taskRows.filter((x) => x.project_id === r.id).map(toTask),
    })),
    gmail,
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
  estimate_min?: number | null;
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
  const cols = "email, status, last_synced_at, last_error";
  let res = await db().from("gmail_accounts").select(`${cols}, scopes`).maybeSingle();
  // 42703: the Calendar migration (scopes column) hasn't been run yet; Gmail still works.
  if (res.error?.code === "42703") res = await db().from("gmail_accounts").select(cols).maybeSingle();
  const { data, error } = res as { data: Record<string, unknown> | null; error: { message: string } | null };
  if (error || !data) {
    if (error) console.warn("Gmail status unavailable:", error.message);
    return null;
  }
  const scopes = Array.isArray(data.scopes) ? (data.scopes as string[]) : ["gmail"];
  return {
    email: data.email as string,
    status: data.status as GmailStatus["status"],
    lastSyncedAt: data.last_synced_at as string | null,
    lastError: data.last_error as string | null,
    calendar: scopes.includes("calendar"),
    send: scopes.includes("send"),
  };
}

export interface GmailSyncResult {
  status: "ok" | "needs_reauth";
  added: number;
  markedRead: number;
}

/** Error from the gmail Edge Function, with its machine-readable `code` when it sent one. */
export class GoogleServiceError extends Error {
  code: string | null;
  constructor(message: string, code: string | null) {
    super(message);
    this.code = code;
  }
}

async function gmailFunction<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await db().functions.invoke("gmail", { body });
  if (error) {
    // FunctionsHttpError carries the Response; surface the function's own message.
    const ctx = (error as { context?: Response }).context;
    let message = error.message;
    let code: string | null = null;
    if (ctx && typeof ctx.json === "function") {
      const payload = await ctx.json().catch(() => null);
      if (payload?.error) message = payload.error;
      if (typeof payload?.code === "string") code = payload.code;
    }
    if (/Failed to send a request|Failed to fetch/i.test(message)) {
      message = "Gmail service unreachable. Are the Edge Functions deployed?";
    }
    throw new GoogleServiceError(message, code);
  }
  return data as T;
}

export interface EventsResult {
  status: "ok" | "needs_reauth";
  events: CalendarEvent[];
}

/** Calendar events in [from, to), live from Google. Throws GoogleServiceError (code "calendar_not_granted", ...). */
export function fetchEvents(from: Date, to: Date): Promise<EventsResult> {
  return gmailFunction<EventsResult>({ action: "events", timeMin: from.toISOString(), timeMax: to.toISOString() });
}

/** Returns Google's consent URL; the caller navigates the browser there. */
export async function startGmailConnect(): Promise<string> {
  const { url } = await gmailFunction<{ url: string }>({ action: "connect", returnTo: window.location.origin });
  return url;
}

export function syncGmail(): Promise<GmailSyncResult> {
  return gmailFunction<GmailSyncResult>({ action: "sync" });
}

export async function disconnectGmail(): Promise<void> {
  await gmailFunction({ action: "disconnect" });
}

/** Deep link to the thread in Gmail, in the right account. */
export function gmailThreadUrl(accountEmail: string, threadId: string) {
  return `https://mail.google.com/mail/?authuser=${encodeURIComponent(accountEmail)}#all/${encodeURIComponent(threadId)}`;
}

// ───────── Morning brief ─────────

/** null when the morning-brief migration hasn't been run (feature unavailable). */
export async function fetchBriefSettings(): Promise<BriefSettings | null> {
  const { data, error } = await db()
    .from("user_settings")
    .select("brief_enabled, brief_time, time_zone, last_brief_on, last_brief_error")
    .maybeSingle();
  if (error) {
    console.warn("Brief settings unavailable:", error.message);
    return null;
  }
  return {
    enabled: data?.brief_enabled ?? false,
    time: String(data?.brief_time ?? "07:30").slice(0, 5),
    timeZone: data?.time_zone ?? browserTimeZone() ?? "UTC",
    lastSentOn: data?.last_brief_on ?? null,
    lastError: data?.last_brief_error ?? null,
  };
}

export async function saveBriefSettings(s: { enabled: boolean; time: string }): Promise<void> {
  const { data: auth } = await db().auth.getUser();
  if (!auth.user) throw new Error("not signed in");
  unwrap(
    await db()
      .from("user_settings")
      .upsert(
        { user_id: auth.user.id, brief_enabled: s.enabled, brief_time: s.time, time_zone: browserTimeZone() ?? "UTC" },
        { onConflict: "user_id" }
      )
  );
}

/** Sends the brief now (doesn't count as today's). Throws GoogleServiceError code "send_not_granted". */
export function sendTestBrief(): Promise<{ status: "sent" | "needs_reauth"; subject?: string }> {
  return gmailFunction({ action: "brief_test" });
}

/** The browser's IANA time zone, e.g. "Asia/Manila". */
export function browserTimeZone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return undefined;
  }
}

// ───────── Projects ─────────

function projectError(e: { message: string; code?: string } | null) {
  if (e?.code === "23505") return new Error("You already have a project with that name.");
  return e ? new Error(e.message) : null;
}

export async function insertProject(fields: { name: string; color: ProjectColor }): Promise<Project> {
  const { data, error } = await db().from("projects").insert(fields).select("id, name, color").single();
  const err = projectError(error);
  if (err) throw err;
  const r = data as ProjectRow;
  return { id: r.id, name: r.name, color: r.color, tasks: [] };
}

export async function updateProject(id: number, fields: { name?: string; color?: ProjectColor }): Promise<void> {
  const err = projectError((await db().from("projects").update(fields).eq("id", id)).error);
  if (err) throw err;
}

/** Deletes the project and (by cascade) all of its tasks. */
export async function deleteProject(id: number): Promise<void> {
  unwrap(await db().from("projects").delete().eq("id", id));
}
