// Thin Google OAuth + Gmail REST client. `fetch` is injectable so tests can fake Google.
import { CALENDAR_SCOPE, GMAIL_SCOPE, SEND_SCOPE, type GmailMessage, type GrantedScope } from "./gmail.ts";

export type Fetch = typeof fetch;

export class GoogleAuthError extends Error {
  /** True when the refresh token is dead (revoked, expired, password change): user must reconnect. */
  readonly needsReauth: boolean;
  constructor(message: string, needsReauth: boolean) {
    super(message);
    this.needsReauth = needsReauth;
  }
}

export interface GoogleConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const API = "https://gmail.googleapis.com/gmail/v1/users/me";

export async function exchangeCode(f: Fetch, cfg: GoogleConfig, code: string) {
  const res = await f(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      redirect_uri: cfg.redirectUri,
      grant_type: "authorization_code",
    }),
  });
  const json = await res.json();
  if (!res.ok) throw new GoogleAuthError(`token exchange failed: ${json.error ?? res.status}`, false);
  const scopes = String(json.scope ?? "").split(" ");
  if (!scopes.includes(GMAIL_SCOPE)) {
    // With granular consent the user can untick the Gmail box. Gmail is required; Calendar is optional.
    throw new GoogleAuthError("gmail permission not granted", false);
  }
  const granted: GrantedScope[] = ["gmail"];
  if (scopes.includes(CALENDAR_SCOPE)) granted.push("calendar");
  if (scopes.includes(SEND_SCOPE)) granted.push("send");
  return {
    accessToken: json.access_token as string,
    refreshToken: json.refresh_token as string | undefined,
    scopes: granted,
  };
}

export async function refreshAccessToken(f: Fetch, cfg: GoogleConfig, refreshToken: string): Promise<string> {
  const res = await f(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      refresh_token: refreshToken,
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      grant_type: "refresh_token",
    }),
  });
  const json = await res.json();
  if (!res.ok) {
    throw new GoogleAuthError(`token refresh failed: ${json.error ?? res.status}`, json.error === "invalid_grant");
  }
  return json.access_token as string;
}

export async function revokeToken(f: Fetch, token: string): Promise<void> {
  await f(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`, { method: "POST" }).catch(() => {});
}

async function gmailGet<T>(f: Fetch, accessToken: string, path: string): Promise<T> {
  const res = await f(`${API}${path}`, { headers: { Authorization: `Bearer ${accessToken}` } });
  if (res.status === 401) throw new GoogleAuthError("gmail rejected access token", true);
  if (!res.ok) throw new Error(`gmail ${path.split("?")[0]} failed: ${res.status}`);
  return (await res.json()) as T;
}

export async function getProfileEmail(f: Fetch, accessToken: string): Promise<string> {
  return (await gmailGet<{ emailAddress: string }>(f, accessToken, "/profile")).emailAddress;
}

export async function listMessageIds(f: Fetch, accessToken: string, q: string, max: number): Promise<string[]> {
  const params = new URLSearchParams({ q, maxResults: String(max) });
  const json = await gmailGet<{ messages?: { id: string }[] }>(f, accessToken, `/messages?${params}`);
  return (json.messages ?? []).map((m) => m.id);
}

export async function getMessage(f: Fetch, accessToken: string, id: string): Promise<GmailMessage> {
  return gmailGet<GmailMessage>(f, accessToken, `/messages/${encodeURIComponent(id)}?format=full`);
}

/** Run `fn` over items with at most `limit` in flight. */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

export class SendNotGrantedError extends Error {}

/** Sends a base64url RFC 2822 message from the user's mailbox (requires gmail.send). */
export async function sendMessage(f: Fetch, accessToken: string, raw: string): Promise<string> {
  const res = await f(`${API}/messages/send`, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ raw }),
  });
  if (res.status === 401) throw new GoogleAuthError("gmail rejected access token", true);
  if (res.status === 403) throw new SendNotGrantedError("permission to send email not granted");
  if (!res.ok) throw new Error(`gmail send failed: ${res.status}`);
  return ((await res.json()) as { id: string }).id;
}
