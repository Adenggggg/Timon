// Morning brief: when it's due, what it says, and how it's encoded for Gmail. Pure logic.
import type { CalendarEvent } from "./calendar.ts";
import { estimateLabel, freeBlocks as planBlocks, minutesOf, planDay } from "./plan.ts";

/** Tag in every brief's subject; Gmail sync excludes it so briefs never land in Timon's inbox. */
export const BRIEF_TAG = "Timon brief";
/** A brief may go out up to this long after the chosen time (e.g. after downtime), never later. */
export const SEND_WINDOW_MIN = 180;

export interface BriefTask {
  id?: number;
  title: string;
  /** Minutes (15/30/60/120) or null */
  estimate?: number | null;
  project: string;
  priority: "high" | "medium" | "low";
  dueDate: string; // YYYY-MM-DD
}
export interface BriefEmail {
  from: string;
  subject: string;
  receivedAt: string;
}
export interface BriefData {
  today: BriefTask[];
  overdue: BriefTask[];
  waiting: BriefEmail[];
  /** null = Calendar not connected / unavailable */
  events: CalendarEvent[] | null;
}

// ───────── Time zone helpers ─────────

/** Local calendar date and minutes-since-midnight in `timeZone`. */
export function localParts(now: Date, timeZone: string) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(now)
      .map((p) => [p.type, p.value])
  );
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
  };
}

/** UTC instant of local midnight for `date` (YYYY-MM-DD) in `timeZone`, handling DST. */
export function localMidnight(date: string, timeZone: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  let guess = Date.UTC(y, m - 1, d);
  // Two refinement passes converge for every real-world offset (incl. DST transitions).
  for (let i = 0; i < 2; i++) {
    const p = localParts(new Date(guess), timeZone);
    const [gy, gm, gd] = p.date.split("-").map(Number);
    const drift = (Date.UTC(gy, gm - 1, gd) - Date.UTC(y, m - 1, d)) / 60_000 + p.minutes;
    guess -= drift * 60_000;
  }
  return new Date(guess);
}

export function addDays(date: string, n: number) {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** "07:30" / "07:30:00" → minutes */
export function parseTime(t: string) {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + (m || 0);
}

/** Is a brief due now? Once per local day, from brief_time until SEND_WINDOW_MIN after it. */
export function isBriefDue(
  s: { briefEnabled: boolean; briefTime: string; timeZone: string; lastBriefOn: string | null },
  now: Date
): { due: boolean; localDate: string } {
  const { date, minutes } = localParts(now, s.timeZone);
  const start = parseTime(s.briefTime);
  const due = s.briefEnabled && s.lastBriefOn !== date && minutes >= start && minutes < start + SEND_WINDOW_MIN;
  return { due, localDate: date };
}

// ───────── Content ─────────

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

function fmtTime(iso: string, timeZone: string) {
  return new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit" }).format(new Date(iso));
}

function fmtDuration(min: number) {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** Free gaps of at least 30 min between 8:00 and 18:00 local, around busy events. */
export function freeBlocks(events: CalendarEvent[], dayStart: Date, timeZone: string) {
  const open = dayStart.getTime() + 8 * 3600_000;
  const close = dayStart.getTime() + 18 * 3600_000;
  const busy = events
    .filter((e) => !e.allDay && !e.declined && !e.free)
    .map((e) => [Math.max(open, Date.parse(e.start)), Math.min(close, Date.parse(e.end))] as const)
    .filter(([a, b]) => b > a)
    .sort((a, b) => a[0] - b[0]);
  const gaps: { start: string; end: string; minutes: number }[] = [];
  let cursor = open;
  for (const [a, b] of busy) {
    if (a - cursor >= 30 * 60_000) gaps.push({ start: new Date(cursor).toISOString(), end: new Date(a).toISOString(), minutes: Math.round((a - cursor) / 60_000) });
    cursor = Math.max(cursor, b);
  }
  if (close - cursor >= 30 * 60_000) gaps.push({ start: new Date(cursor).toISOString(), end: new Date(close).toISOString(), minutes: Math.round((close - cursor) / 60_000) });
  return gaps.map((g) => ({ ...g, label: `${fmtTime(g.start, timeZone)}–${fmtTime(g.end, timeZone)} (${fmtDuration(g.minutes)})` }));
}

export function composeBrief(
  data: BriefData,
  opts: { timeZone: string; localDate: string; dayStart: Date; appUrl: string; name: string }
): { subject: string; text: string; html: string } {
  const { timeZone, appUrl } = opts;
  const dateLabel = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" }).format(
    new Date(`${opts.localDate}T12:00:00Z`)
  );
  const meetings = (data.events ?? []).filter((e) => !e.allDay && !e.declined);
  const allDay = (data.events ?? []).filter((e) => e.allDay);
  const gaps = data.events ? freeBlocks(data.events, opts.dayStart, timeZone) : [];
  // Suggested plan: today's + overdue tasks placed into the 8:00–18:00 free time.
  const plan = data.events
    ? planDay(
        [...data.overdue, ...data.today].map((t, i) => ({ ...t, id: t.id ?? i, dueDate: t.dueDate, estimate: t.estimate ?? null })),
        planBlocks(data.events, opts.dayStart.getTime() + 8 * 3600_000, opts.dayStart.getTime() + 18 * 3600_000),
        6
      )
    : [];
  const planLine = (p: (typeof plan)[number]) =>
    `${fmtTime(new Date(p.start).toISOString(), timeZone)}  ${p.task.title} (${estimateLabel(minutesOf(p.task))})`;

  // Events marked "free" (reminders, holds) are listed but don't count as meetings.
  const meetingCount = meetings.filter((e) => !e.free).length;
  const counts = [
    meetingCount ? `${meetingCount} meeting${meetingCount === 1 ? "" : "s"}` : null,
    data.today.length ? `${data.today.length} task${data.today.length === 1 ? "" : "s"} due` : null,
    data.overdue.length ? `${data.overdue.length} overdue` : null,
  ].filter(Boolean);
  const subject = `Your day: ${dateLabel}${counts.length ? ` · ${counts.join(", ")}` : ""} (${BRIEF_TAG})`;

  const taskLine = (t: BriefTask) => `${t.priority === "high" ? "[!] " : ""}${t.title} (${t.project})`;

  // ── plain text ──
  const T: string[] = [`Good morning, ${opts.name}. Here's ${dateLabel}.`, ""];
  if (data.events) {
    T.push("SCHEDULE");
    if (allDay.length) T.push(...allDay.map((e) => `  All day: ${e.title}`));
    if (meetings.length) T.push(...meetings.map((e) => `  ${fmtTime(e.start, timeZone)}  ${e.title}${e.meetingUrl ? `  ${e.meetingUrl}` : ""}`));
    else T.push("  No meetings today.");
    if (gaps.length) T.push(`  Free: ${gaps.map((g) => g.label).join(", ")}`);
    T.push("");
  }
  if (plan.length) T.push("SUGGESTED PLAN", ...plan.map((p) => `  ${planLine(p)}`), "");
  if (data.overdue.length) T.push("OVERDUE", ...data.overdue.map((t) => `  - ${taskLine(t)}`), "");
  T.push("DUE TODAY", ...(data.today.length ? data.today.map((t) => `  - ${taskLine(t)}`) : ["  Nothing due today."]), "");
  if (data.waiting.length) T.push("WAITING ON YOU", ...data.waiting.map((e) => `  - ${e.from}: ${e.subject}`), "");
  T.push(`Open Timon: ${appUrl}`, "", "You get this because the morning brief is on in Timon → Settings.");
  const text = T.join("\n");

  // ── HTML (inline styles; every dynamic value escaped) ──
  const h2 = (s: string) =>
    `<h2 style="margin:24px 0 8px;font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:#6b7280">${esc(s)}</h2>`;
  const li = (inner: string) => `<li style="margin:0 0 6px">${inner}</li>`;
  const ul = (items: string[]) => `<ul style="margin:0;padding-left:18px">${items.join("")}</ul>`;
  const muted = (s: string) => `<p style="margin:0;color:#6b7280">${esc(s)}</p>`;
  const taskHtml = (t: BriefTask) =>
    li(`${t.priority === "high" ? '<strong style="color:#b91c1c">High</strong> · ' : ""}${esc(t.title)} <span style="color:#6b7280">· ${esc(t.project)}</span>`);

  const H: string[] = [
    `<div style="font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.5;color:#111827;max-width:560px">`,
    `<p style="margin:0 0 4px;font-size:18px;font-weight:600">Good morning, ${esc(opts.name)}</p>`,
    `<p style="margin:0;color:#6b7280">${esc(dateLabel)}</p>`,
  ];
  if (data.events) {
    H.push(h2("Schedule"));
    if (allDay.length) H.push(`<p style="margin:0 0 6px;color:#6b7280">All day: ${allDay.map((e) => esc(e.title)).join(", ")}</p>`);
    H.push(
      meetings.length
        ? ul(
            meetings.map((e) =>
              li(
                `<span style="color:#6b7280;display:inline-block;min-width:72px">${esc(fmtTime(e.start, timeZone))}</span>${esc(e.title)}${
                  e.meetingUrl ? ` · <a href="${esc(e.meetingUrl)}" style="color:#4f46e5">Join</a>` : ""
                }`
              )
            )
          )
        : muted("No meetings today.")
    );
    if (gaps.length) H.push(`<p style="margin:8px 0 0;color:#6b7280">Free: ${gaps.map((g) => esc(g.label)).join(", ")}</p>`);
  }
  if (plan.length)
    H.push(
      h2("Suggested plan"),
      ul(
        plan.map((p) =>
          li(
            `<span style="color:#6b7280;display:inline-block;min-width:72px">${esc(fmtTime(new Date(p.start).toISOString(), timeZone))}</span>${esc(
              p.task.title
            )} <span style="color:#6b7280">· ${esc(estimateLabel(minutesOf(p.task)) ?? "")}</span>`
          )
        )
      )
    );
  if (data.overdue.length) H.push(h2("Overdue"), ul(data.overdue.map(taskHtml)));
  H.push(h2("Due today"), data.today.length ? ul(data.today.map(taskHtml)) : muted("Nothing due today."));
  if (data.waiting.length)
    H.push(h2("Waiting on you"), ul(data.waiting.map((e) => li(`<strong>${esc(e.from)}</strong>: ${esc(e.subject)}`))));
  H.push(
    `<p style="margin:28px 0 0"><a href="${esc(appUrl)}" style="display:inline-block;background:#1e1b4b;color:#fff;text-decoration:none;padding:10px 16px;border-radius:8px;font-weight:600">Open Timon</a></p>`,
    `<p style="margin:24px 0 0;font-size:12px;color:#9ca3af">You get this because the morning brief is on in Timon → Settings.</p>`,
    `</div>`
  );
  return { subject, text, html: H.join("\n") };
}

// ───────── MIME encoding for users.messages.send ─────────

function b64(s: string) {
  const bytes = new TextEncoder().encode(s);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

/** RFC 2822 message (multipart/alternative, UTF-8), base64url-encoded as Gmail expects. */
export function buildRawEmail(m: { to: string; subject: string; text: string; html: string; boundary?: string }) {
  if (/[\r\n]/.test(m.to)) throw new Error("invalid recipient");
  const boundary = m.boundary ?? `timon-${crypto.randomUUID()}`;
  const wrap = (s: string) => b64(s).replace(/.{1,76}/g, "$&\r\n");
  const mime = [
    `To: ${m.to}`,
    `Subject: =?UTF-8?B?${b64(m.subject.replace(/[\r\n]+/g, " "))}?=`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    wrap(m.text),
    `--${boundary}`,
    "Content-Type: text/html; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    wrap(m.html),
    `--${boundary}--`,
    "",
  ].join("\r\n");
  return b64(mime).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
