// Google Calendar (read-only): list events in a time window and normalize them for the app.
import { GoogleAuthError, type Fetch } from "./google.ts";

/** Largest window the app may request in one call. */
export const MAX_WINDOW_MS = 8 * 24 * 3600 * 1000;

export class CalendarNotGrantedError extends Error {}
export class CalendarApiDisabledError extends Error {}

// ── Calendar API shapes (only what we read) ──
interface GDateTime {
  dateTime?: string;
  date?: string; // all-day events
}
interface GAttendee {
  email?: string;
  displayName?: string;
  self?: boolean;
  resource?: boolean;
  responseStatus?: string;
}
export interface GEvent {
  id: string;
  status?: string;
  summary?: string;
  location?: string;
  htmlLink?: string;
  hangoutLink?: string;
  start?: GDateTime;
  end?: GDateTime;
  attendees?: GAttendee[];
  conferenceData?: { entryPoints?: { entryPointType?: string; uri?: string }[] };
  eventType?: string;
  transparency?: string;
}

export interface CalendarEvent {
  id: string;
  title: string;
  /** ISO timestamps; for all-day events, the date at 00:00 (start) and the exclusive end date */
  start: string;
  end: string;
  allDay: boolean;
  location: string | null;
  /** Video call link (Meet, Zoom, Teams...) if the event has one. */
  meetingUrl: string | null;
  htmlLink: string | null;
  /** Other people on the invite (excludes you and meeting rooms). */
  attendees: { email: string; name: string | null }[];
  /** True when you declined (shown muted, never counted as busy). */
  declined: boolean;
  /** "Free" in Google (transparent): doesn't block time. */
  free: boolean;
}

const URL_RE = /https?:\/\/[^\s<>"]+/i;
const MEETING_HOSTS = /(meet\.google\.com|zoom\.us|teams\.microsoft\.com|teams\.live\.com|webex\.com|whereby\.com)/i;

export function normalizeEvent(e: GEvent): CalendarEvent | null {
  if (e.status === "cancelled") return null;
  // Working-location and out-of-office markers aren't meetings.
  if (e.eventType === "workingLocation" || e.eventType === "outOfOffice" || e.eventType === "focusTime") return null;
  const startRaw = e.start?.dateTime ?? e.start?.date;
  const endRaw = e.end?.dateTime ?? e.end?.date;
  if (!startRaw || !endRaw) return null;
  const allDay = !e.start?.dateTime;

  const video =
    e.hangoutLink ??
    e.conferenceData?.entryPoints?.find((p) => p.entryPointType === "video" && p.uri)?.uri ??
    (e.location && MEETING_HOSTS.test(e.location) ? (e.location.match(URL_RE)?.[0] ?? null) : null);

  const self = e.attendees?.find((a) => a.self);
  return {
    id: e.id,
    title: e.summary?.trim() || "(no title)",
    start: allDay ? `${startRaw}T00:00:00` : startRaw,
    end: allDay ? `${endRaw}T00:00:00` : endRaw,
    allDay,
    location: e.location?.trim() || null,
    meetingUrl: video ?? null,
    htmlLink: e.htmlLink ?? null,
    attendees: (e.attendees ?? [])
      .filter((a) => !a.self && !a.resource && a.email)
      .map((a) => ({ email: a.email!.toLowerCase(), name: a.displayName?.trim() || null })),
    declined: self?.responseStatus === "declined",
    free: e.transparency === "transparent",
  };
}

/** Lists events on the primary calendar in [timeMin, timeMax), recurring events expanded. */
export async function listEvents(f: Fetch, accessToken: string, timeMin: string, timeMax: string): Promise<CalendarEvent[]> {
  const params = new URLSearchParams({
    timeMin,
    timeMax,
    singleEvents: "true", // expand recurring events into instances
    orderBy: "startTime",
    maxResults: "100",
  });
  const res = await f(`https://www.googleapis.com/calendar/v3/calendars/primary/events?${params}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (res.status === 401) throw new GoogleAuthError("calendar rejected access token", true);
  if (res.status === 403) {
    const body = await res.json().catch(() => ({}));
    const reason: string = body?.error?.errors?.[0]?.reason ?? body?.error?.status ?? "";
    const message: string = body?.error?.message ?? "";
    if (/accessNotConfigured|SERVICE_DISABLED/i.test(reason + message)) {
      throw new CalendarApiDisabledError("Google Calendar API is not enabled in your Google Cloud project");
    }
    // insufficientPermissions / ACCESS_TOKEN_SCOPE_INSUFFICIENT: Calendar wasn't granted.
    throw new CalendarNotGrantedError("calendar permission not granted");
  }
  if (!res.ok) throw new Error(`calendar events failed: ${res.status}`);
  const json = (await res.json()) as { items?: GEvent[] };
  return (json.items ?? []).map(normalizeEvent).filter((e): e is CalendarEvent => e !== null);
}

/** Validates an app-supplied window: ISO datetimes, start < end, at most MAX_WINDOW_MS. */
export function parseWindow(timeMin: unknown, timeMax: unknown): { timeMin: string; timeMax: string } | null {
  if (typeof timeMin !== "string" || typeof timeMax !== "string") return null;
  const a = Date.parse(timeMin);
  const b = Date.parse(timeMax);
  if (!Number.isFinite(a) || !Number.isFinite(b) || b <= a || b - a > MAX_WINDOW_MS) return null;
  return { timeMin: new Date(a).toISOString(), timeMax: new Date(b).toISOString() };
}
