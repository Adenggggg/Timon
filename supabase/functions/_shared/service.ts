// Gmail connect / callback / sync / disconnect logic, independent of Deno and Supabase
// so it can be tested with a fake Google and an in-memory store.
import { decrypt, encrypt, randomToken } from "./crypto.ts";
import { buildAuthUrl, SYNC_MAX, SYNC_QUERY, toEmailRow, type EmailRow, type GrantedScope } from "./gmail.ts";
import { CalendarNotGrantedError, listEvents, type CalendarEvent } from "./calendar.ts";
import { addDays, buildRawEmail, composeBrief, isBriefDue, localMidnight, localParts, type BriefData } from "./brief.ts";
import {
  exchangeCode,
  getMessage,
  getProfileEmail,
  GoogleAuthError,
  listMessageIds,
  mapLimit,
  refreshAccessToken,
  revokeToken,
  sendMessage,
  SendNotGrantedError,
  type Fetch,
  type GoogleConfig,
} from "./google.ts";

export interface GmailAccount {
  email: string;
  refreshTokenEnc: string;
  status: "active" | "needs_reauth";
  /** Google permissions granted with the current refresh token. */
  scopes: GrantedScope[];
}

/** Persistence the service needs. Implemented with supabase-js in store.ts. */
export interface Store {
  createState(state: string, userId: string, returnTo: string): Promise<void>;
  /** Deletes and returns the state row (single use). */
  consumeState(state: string): Promise<{ userId: string; returnTo: string; createdAt: Date } | null>;
  getAccount(userId: string): Promise<GmailAccount | null>;
  saveAccount(userId: string, email: string, refreshTokenEnc: string, scopes: GrantedScope[]): Promise<void>;
  updateAccount(
    userId: string,
    patch: { status?: GmailAccount["status"]; lastSyncedAt?: Date; lastError?: string | null; scopes?: GrantedScope[] }
  ): Promise<void>;
  deleteAccount(userId: string): Promise<void>;
  existingEmails(userId: string, externalIds: string[]): Promise<{ externalId: string; unread: boolean }[]>;
  insertEmails(userId: string, rows: EmailRow[]): Promise<void>;
  markEmailsRead(userId: string, externalIds: string[]): Promise<void>;
  deleteEmails(userId: string, source: "demo" | "gmail"): Promise<void>;
  // ── background jobs / morning brief ──
  /** Single-use: deletes the token and returns true only if it existed and is < 5 min old. */
  consumeCronToken(token: string): Promise<boolean>;
  /** Users with an active Google connection. */
  connectedUserIds(): Promise<string[]>;
  getSettings(userId: string): Promise<BriefSettings | null>;
  /** All users with the brief turned on. */
  briefSubscribers(): Promise<(BriefSettings & { userId: string })[]>;
  markBrief(userId: string, patch: { sentOn?: string; error?: string | null }): Promise<void>;
  /** Open tasks due on/before `localDate`, and recent unread Gmail from people. */
  briefData(userId: string, localDate: string): Promise<Omit<BriefData, "events">>;
  userName(userId: string): Promise<string>;
}

export interface BriefSettings {
  briefEnabled: boolean;
  briefTime: string;
  timeZone: string;
  lastBriefOn: string | null;
}

export interface ServiceConfig {
  google: GoogleConfig;
  encryptionKey: CryptoKey;
  /** App origins the callback may redirect back to, e.g. ["http://localhost:5173"]. First is the fallback. */
  allowedOrigins: string[];
  fetch: Fetch;
  now?: () => Date;
}

export class NotConnectedError extends Error {}
export class UnauthorizedCronError extends Error {}
export { SendNotGrantedError };

const STATE_TTL_MS = 10 * 60 * 1000;
const FETCH_CONCURRENCY = 8;

export interface SyncResult {
  status: "ok" | "needs_reauth";
  added: number;
  markedRead: number;
}

export function createGmailService(store: Store, cfg: ServiceConfig) {
  const now = cfg.now ?? (() => new Date());

  function safeOrigin(candidate: string | undefined): string {
    const fallback = cfg.allowedOrigins[0];
    if (!candidate) return fallback;
    try {
      const origin = new URL(candidate).origin;
      return cfg.allowedOrigins.includes(origin) ? origin : fallback;
    } catch {
      return fallback;
    }
  }

  const back = (origin: string, params: Record<string, string>) =>
    `${origin}/settings?${new URLSearchParams(params)}`;

  /** Pull recent inbox mail with a valid access token. */
  async function syncWith(userId: string, accessToken: string): Promise<SyncResult> {
    const [ids, unreadIds] = await Promise.all([
      listMessageIds(cfg.fetch, accessToken, SYNC_QUERY, SYNC_MAX),
      listMessageIds(cfg.fetch, accessToken, `${SYNC_QUERY} is:unread`, SYNC_MAX),
    ]);
    const existing = await store.existingEmails(userId, ids);
    const known = new Set(existing.map((e) => e.externalId));
    const fresh = ids.filter((id) => !known.has(id));

    const messages = await mapLimit(fresh, FETCH_CONCURRENCY, (id) => getMessage(cfg.fetch, accessToken, id));
    const rows = messages.map(toEmailRow);
    if (rows.length) await store.insertEmails(userId, rows);

    // Read in Gmail ⇒ read in Timon. (Timon's own "mark unread" is kept unless Gmail says read.)
    // Every unread message among the newest SYNC_MAX is guaranteed to be in `unreadIds`.
    const unread = new Set(unreadIds);
    const nowRead = existing.filter((e) => e.unread && !unread.has(e.externalId)).map((e) => e.externalId);
    if (nowRead.length) await store.markEmailsRead(userId, nowRead);

    await store.updateAccount(userId, { status: "active", lastSyncedAt: now(), lastError: null });
    return { status: "ok", added: rows.length, markedRead: nowRead.length };
  }

  return {
    /** Step 1: returns the Google consent URL for the signed-in user. */
    async connect(userId: string, returnTo?: string): Promise<string> {
      const state = randomToken();
      await store.createState(state, userId, safeOrigin(returnTo));
      const existing = await store.getAccount(userId);
      return buildAuthUrl({
        clientId: cfg.google.clientId,
        redirectUri: cfg.google.redirectUri,
        state,
        loginHint: existing?.email,
      });
    },

    /** Step 2: Google redirects here. Returns where to send the browser next. */
    async callback(url: URL): Promise<string> {
      const stateParam = url.searchParams.get("state") ?? "";
      const st = stateParam ? await store.consumeState(stateParam) : null;
      if (!st || now().getTime() - st.createdAt.getTime() > STATE_TTL_MS) {
        return back(cfg.allowedOrigins[0], { gmail: "error", reason: "expired" });
      }
      const origin = safeOrigin(st.returnTo);

      const googleError = url.searchParams.get("error");
      if (googleError) return back(origin, { gmail: "error", reason: googleError === "access_denied" ? "denied" : "google" });
      const code = url.searchParams.get("code");
      if (!code) return back(origin, { gmail: "error", reason: "google" });

      let tokens;
      try {
        tokens = await exchangeCode(cfg.fetch, cfg.google, code);
      } catch (e) {
        const reason = e instanceof Error && e.message.includes("permission not granted") ? "scope" : "exchange";
        return back(origin, { gmail: "error", reason });
      }
      if (!tokens.refreshToken) return back(origin, { gmail: "error", reason: "exchange" });

      const email = await getProfileEmail(cfg.fetch, tokens.accessToken);
      await store.saveAccount(st.userId, email, await encrypt(cfg.encryptionKey, tokens.refreshToken), tokens.scopes);
      await store.deleteEmails(st.userId, "demo"); // the inbox is real mail from now on

      try {
        await syncWith(st.userId, tokens.accessToken);
      } catch (e) {
        // Connected fine; the first sync can be retried from the app.
        await store.updateAccount(st.userId, { lastError: e instanceof Error ? e.message : String(e) });
      }
      return back(origin, { gmail: "connected" });
    },

    async sync(userId: string): Promise<SyncResult> {
      const account = await store.getAccount(userId);
      if (!account) throw new NotConnectedError("gmail is not connected");
      if (account.status === "needs_reauth") return { status: "needs_reauth", added: 0, markedRead: 0 };
      let refreshToken: string;
      try {
        refreshToken = await decrypt(cfg.encryptionKey, account.refreshTokenEnc);
      } catch {
        // TOKEN_ENCRYPTION_KEY changed (or data corrupted): the stored token is unusable.
        await store.updateAccount(userId, { status: "needs_reauth", lastError: "stored token could not be decrypted" });
        return { status: "needs_reauth", added: 0, markedRead: 0 };
      }
      try {
        const accessToken = await refreshAccessToken(cfg.fetch, cfg.google, refreshToken);
        return await syncWith(userId, accessToken);
      } catch (e) {
        if (e instanceof GoogleAuthError && e.needsReauth) {
          await store.updateAccount(userId, { status: "needs_reauth", lastError: e.message });
          return { status: "needs_reauth", added: 0, markedRead: 0 };
        }
        await store.updateAccount(userId, { lastError: e instanceof Error ? e.message : String(e) });
        throw e;
      }
    },

    /**
     * Calendar events in [timeMin, timeMax), fetched live from Google (never stored).
     * Throws CalendarNotGrantedError if the user hasn't granted Calendar access.
     */
    async events(
      userId: string,
      timeMin: string,
      timeMax: string
    ): Promise<{ status: "ok" | "needs_reauth"; events: CalendarEvent[] }> {
      const account = await store.getAccount(userId);
      if (!account) throw new NotConnectedError("google is not connected");
      if (!account.scopes.includes("calendar")) throw new CalendarNotGrantedError("calendar permission not granted");
      if (account.status === "needs_reauth") return { status: "needs_reauth", events: [] };

      let refreshToken: string;
      try {
        refreshToken = await decrypt(cfg.encryptionKey, account.refreshTokenEnc);
      } catch {
        await store.updateAccount(userId, { status: "needs_reauth", lastError: "stored token could not be decrypted" });
        return { status: "needs_reauth", events: [] };
      }
      try {
        const accessToken = await refreshAccessToken(cfg.fetch, cfg.google, refreshToken);
        return { status: "ok", events: await listEvents(cfg.fetch, accessToken, timeMin, timeMax) };
      } catch (e) {
        if (e instanceof GoogleAuthError && e.needsReauth) {
          await store.updateAccount(userId, { status: "needs_reauth", lastError: e.message });
          return { status: "needs_reauth", events: [] };
        }
        if (e instanceof CalendarNotGrantedError) {
          // Access was removed in the Google account; reflect it so the app offers "Add Calendar".
          await store.updateAccount(userId, { scopes: account.scopes.filter((s) => s !== "calendar") });
        }
        throw e;
      }
    },

    /**
     * Compose and send the morning brief from the user's Gmail to themselves.
     * `test: true` sends immediately and doesn't count as today's brief.
     */
    async brief(userId: string, opts: { appUrl: string; test?: boolean }): Promise<{ status: "sent" | "needs_reauth"; subject?: string }> {
      const account = await store.getAccount(userId);
      if (!account) throw new NotConnectedError("google is not connected");
      if (!account.scopes.includes("send")) throw new SendNotGrantedError("permission to send email not granted");
      if (account.status === "needs_reauth") return { status: "needs_reauth" };

      const settings = await store.getSettings(userId);
      const timeZone = settings?.timeZone ?? "UTC";
      const { date: localDate } = localParts(now(), timeZone);
      const dayStart = localMidnight(localDate, timeZone);
      const dayEnd = localMidnight(addDays(localDate, 1), timeZone);

      let accessToken: string;
      try {
        const refreshToken = await decrypt(cfg.encryptionKey, account.refreshTokenEnc);
        accessToken = await refreshAccessToken(cfg.fetch, cfg.google, refreshToken);
      } catch (e) {
        if (!(e instanceof GoogleAuthError) || e.needsReauth) {
          await store.updateAccount(userId, { status: "needs_reauth", lastError: e instanceof Error ? e.message : String(e) });
          return { status: "needs_reauth" };
        }
        throw e;
      }

      let events: CalendarEvent[] | null = null;
      if (account.scopes.includes("calendar")) {
        events = await listEvents(cfg.fetch, accessToken, dayStart.toISOString(), dayEnd.toISOString()).catch(() => null);
      }
      const data = await store.briefData(userId, localDate);
      const name = await store.userName(userId);
      const msg = composeBrief({ ...data, events }, { timeZone, localDate, dayStart, appUrl: opts.appUrl, name });

      try {
        await sendMessage(cfg.fetch, accessToken, buildRawEmail({ to: account.email, ...msg }));
      } catch (e) {
        if (e instanceof SendNotGrantedError) {
          await store.updateAccount(userId, { scopes: account.scopes.filter((s) => s !== "send") });
        }
        throw e;
      }
      if (!opts.test) await store.markBrief(userId, { sentOn: localDate, error: null });
      return { status: "sent", subject: msg.subject };
    },

    /** Every 15 minutes: background Gmail sync for all connected users, then any briefs due. */
    async runCron(token: string, opts: { appUrl: string; log?: (msg: string, err?: unknown) => void }) {
      if (!token || !(await store.consumeCronToken(token))) throw new UnauthorizedCronError("invalid cron token");
      const log = opts.log ?? (() => {});
      const result = { synced: 0, syncFailed: 0, briefsSent: 0, briefsFailed: 0 };

      for (const userId of await store.connectedUserIds()) {
        try {
          const r = await this.sync(userId);
          if (r.status === "ok") result.synced++;
        } catch (e) {
          result.syncFailed++;
          log(`background sync failed for ${userId}`, e);
        }
      }

      for (const s of await store.briefSubscribers()) {
        const { due } = isBriefDue(s, now());
        if (!due) continue;
        try {
          const r = await this.brief(s.userId, { appUrl: opts.appUrl });
          if (r.status === "sent") result.briefsSent++;
          else {
            result.briefsFailed++;
            await store.markBrief(s.userId, { error: "Google access expired. Reconnect in Settings." });
          }
        } catch (e) {
          result.briefsFailed++;
          const message =
            e instanceof SendNotGrantedError
              ? "Timon isn't allowed to send email yet. Use Settings → Allow sending."
              : e instanceof Error
                ? e.message
                : String(e);
          await store.markBrief(s.userId, { error: message });
          log(`brief failed for ${s.userId}`, e);
        }
      }
      return result;
    },

    async disconnect(userId: string): Promise<void> {
      const account = await store.getAccount(userId);
      if (account) {
        // Revoking the refresh token removes Timon's access in the user's Google account too.
        const token = await decrypt(cfg.encryptionKey, account.refreshTokenEnc).catch(() => null);
        if (token) await revokeToken(cfg.fetch, token);
        await store.deleteAccount(userId);
      }
      await store.deleteEmails(userId, "gmail");
    },
  };
}

export type GmailService = ReturnType<typeof createGmailService>;
