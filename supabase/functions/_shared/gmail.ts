// Pure Gmail helpers: building the consent URL and turning Gmail API messages into email rows.
import { BRIEF_TAG } from "./brief.ts";

export const GMAIL_SCOPE = "https://www.googleapis.com/auth/gmail.readonly";
/** Read-only access to calendar events (not calendar settings or sharing). */
export const CALENDAR_SCOPE = "https://www.googleapis.com/auth/calendar.events.readonly";
/** Send-only: used to email the morning brief from your Gmail to yourself. Can't read or delete. */
export const SEND_SCOPE = "https://www.googleapis.com/auth/gmail.send";

/** Short names stored in gmail_accounts.scopes for the Google permissions Timon uses. */
export type GrantedScope = "gmail" | "calendar" | "send";

/** What we sync: recent inbox mail, minus the Promotions and Social tabs. */
// Morning briefs (sent to yourself) carry BRIEF_TAG in the subject and are excluded here.
export const SYNC_QUERY = `in:inbox -category:promotions -category:social newer_than:30d -subject:"${BRIEF_TAG}"`;
export const SYNC_MAX = 50;
const BODY_MAX = 20_000;

export function buildAuthUrl(opts: { clientId: string; redirectUri: string; state: string; loginHint?: string }) {
  const p = new URLSearchParams({
    client_id: opts.clientId,
    redirect_uri: opts.redirectUri,
    response_type: "code",
    scope: `${GMAIL_SCOPE} ${CALENDAR_SCOPE} ${SEND_SCOPE}`,
    access_type: "offline", // we need a refresh token for background sync
    prompt: "consent", // forces Google to return a refresh token even on re-connect
    include_granted_scopes: "true",
    state: opts.state,
  });
  if (opts.loginHint) p.set("login_hint", opts.loginHint);
  return `https://accounts.google.com/o/oauth2/v2/auth?${p}`;
}

// ── Gmail API shapes (only the fields we use) ──
export interface GmailHeader {
  name: string;
  value: string;
}
export interface GmailPart {
  mimeType?: string;
  filename?: string;
  headers?: GmailHeader[];
  body?: { data?: string; size?: number };
  parts?: GmailPart[];
}
export interface GmailMessage {
  id: string;
  threadId: string;
  labelIds?: string[];
  snippet?: string;
  internalDate?: string; // ms since epoch, as a string
  payload?: GmailPart;
}

export type Priority = "high" | "medium" | "low";

export interface EmailRow {
  external_id: string;
  thread_id: string;
  from_name: string;
  address: string;
  subject: string;
  preview: string;
  body: string;
  unread: boolean;
  priority: Priority;
  received_at: string;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", "#39": "'" };

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+|#39);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

/** Gmail bodies are base64url; decode to a UTF-8 string. */
export function decodeBase64Url(data: string): string {
  const b64 = data.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

/** Crude but safe HTML → plain text. The app renders text only, never HTML. */
export function htmlToText(html: string): string {
  return decodeEntities(
    html
      .replace(/<(script|style|head)[\s\S]*?<\/\1>/gi, "")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|tr|li|h[1-6])>/gi, "\n")
      .replace(/<li[^>]*>/gi, "• ")
      .replace(/<[^>]+>/g, "")
  )
    .replace(/[ \t\f\v]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function findPart(part: GmailPart | undefined, mime: string): GmailPart | undefined {
  if (!part) return undefined;
  if (part.mimeType === mime && part.body?.data && !part.filename) return part;
  for (const p of part.parts ?? []) {
    const hit = findPart(p, mime);
    if (hit) return hit;
  }
  return undefined;
}

export function extractBody(payload: GmailPart | undefined): string {
  const plain = findPart(payload, "text/plain");
  if (plain?.body?.data) return decodeBase64Url(plain.body.data).replace(/\r\n/g, "\n").trim();
  const html = findPart(payload, "text/html");
  if (html?.body?.data) return htmlToText(decodeBase64Url(html.body.data));
  return "";
}

export function header(payload: GmailPart | undefined, name: string): string {
  const n = name.toLowerCase();
  return payload?.headers?.find((h) => h.name.toLowerCase() === n)?.value ?? "";
}

/** `"Sarah Chen" <sarah@x.com>` → { name: "Sarah Chen", address: "sarah@x.com" } */
export function parseFrom(value: string): { name: string; address: string } {
  const m = value.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
  if (m) {
    const address = m[2].trim();
    return { name: decodeEntities(m[1].trim()) || address, address };
  }
  const address = value.trim();
  return { name: address || "(unknown sender)", address };
}

/** Gmail's own signals → Timon priority. IMPORTANT is Gmail's ML "important" marker. */
export function priorityFor(labels: string[] = []): Priority {
  if (labels.includes("STARRED") || labels.includes("IMPORTANT")) return "high";
  if (labels.includes("CATEGORY_UPDATES") || labels.includes("CATEGORY_FORUMS")) return "low";
  return "medium";
}

export function toEmailRow(msg: GmailMessage): EmailRow {
  const p = msg.payload;
  const from = parseFrom(header(p, "From"));
  const labels = msg.labelIds ?? [];
  const body = extractBody(p);
  const preview = decodeEntities(msg.snippet ?? "").trim();
  return {
    external_id: msg.id,
    thread_id: msg.threadId,
    from_name: from.name,
    address: from.address,
    subject: header(p, "Subject").trim() || "(no subject)",
    preview,
    body: (body || preview).slice(0, BODY_MAX),
    unread: labels.includes("UNREAD"),
    priority: priorityFor(labels),
    received_at: new Date(Number(msg.internalDate ?? Date.now())).toISOString(),
  };
}
