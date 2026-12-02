// Gmail connect / callback / sync / disconnect logic, independent of Deno and Supabase
// so it can be tested with a fake Google and an in-memory store.
import { decrypt, encrypt, randomToken } from "./crypto.ts";
import { buildAuthUrl, SYNC_MAX, SYNC_QUERY, toEmailRow, type EmailRow } from "./gmail.ts";
import {
  exchangeCode,
  getMessage,
  getProfileEmail,
  GoogleAuthError,
  listMessageIds,
  mapLimit,
  refreshAccessToken,
  revokeToken,
  type Fetch,
  type GoogleConfig,
} from "./google.ts";
import {
  DEFAULT_TRIAGE_MODEL,
  isValidTimeZone,
  MAX_PER_SYNC,
  triageEmails,
  type Classifier,
  type TriageEmail,
  type TriageProject,
  type TriageResult,
} from "./triage.ts";

export interface GmailAccount {
  email: string;
  refreshTokenEnc: string;
  status: "active" | "needs_reauth";
  timeZone: string;
}

/** Persistence the service needs. Implemented with supabase-js in store.ts. */
export interface Store {
  createState(state: string, userId: string, returnTo: string, timeZone: string): Promise<void>;
  /** Deletes and returns the state row (single use). */
  consumeState(state: string): Promise<{ userId: string; returnTo: string; timeZone: string; createdAt: Date } | null>;
  getAccount(userId: string): Promise<GmailAccount | null>;
  saveAccount(userId: string, email: string, refreshTokenEnc: string, timeZone: string): Promise<void>;
  updateAccount(
    userId: string,
    patch: { status?: GmailAccount["status"]; lastSyncedAt?: Date; lastError?: string | null; timeZone?: string }
  ): Promise<void>;
  deleteAccount(userId: string): Promise<void>;
  existingEmails(userId: string, externalIds: string[]): Promise<{ externalId: string; unread: boolean }[]>;
  insertEmails(userId: string, rows: EmailRow[]): Promise<void>;
  markEmailsRead(userId: string, externalIds: string[]): Promise<void>;
  deleteEmails(userId: string, source: "demo" | "gmail"): Promise<void>;
  // ── triage ──
  /** Gmail emails not yet triaged and with fewer than 3 failed attempts, newest first. */
  untriagedEmails(userId: string, limit: number): Promise<TriageEmail[]>;
  projects(userId: string): Promise<TriageProject[]>;
  /** Writes needs_action / priority / project onto emails and inserts suggestions for tasks. */
  applyTriage(userId: string, results: TriageResult[], at: Date): Promise<void>;
  recordTriageFailure(userId: string, emailIds: number[]): Promise<void>;
}

export interface TriageConfig {
  classify: Classifier;
  model?: string;
  log?: (msg: string, err?: unknown) => void;
}

export interface ServiceConfig {
  google: GoogleConfig;
  encryptionKey: CryptoKey;
  /** App origins the callback may redirect back to, e.g. ["http://localhost:5173"]. First is the fallback. */
  allowedOrigins: string[];
  fetch: Fetch;
  now?: () => Date;
  /** Omit to disable AI triage (e.g. no ANTHROPIC_API_KEY configured). */
  triage?: TriageConfig;
}

export class NotConnectedError extends Error {}

const STATE_TTL_MS = 10 * 60 * 1000;
const FETCH_CONCURRENCY = 8;

export interface SyncResult {
  status: "ok" | "needs_reauth";
  added: number;
  markedRead: number;
  /** Emails triaged this run, and how many of them produced a suggested task. */
  triaged: number;
  suggested: number;
}

const EMPTY = { added: 0, markedRead: 0, triaged: 0, suggested: 0 };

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

  /** Triage up to MAX_PER_SYNC untriaged emails. Never throws: triage must not break sync. */
  async function runTriage(userId: string, timeZone: string): Promise<{ triaged: number; suggested: number }> {
    if (!cfg.triage) return { triaged: 0, suggested: 0 };
    try {
      const emails = await store.untriagedEmails(userId, MAX_PER_SYNC);
      if (!emails.length) return { triaged: 0, suggested: 0 };
      const projects = await store.projects(userId);
      const { results, failedIds } = await triageEmails(emails, projects, cfg.triage.classify, {
        model: cfg.triage.model ?? DEFAULT_TRIAGE_MODEL,
        timeZone,
        now: now(),
        log: cfg.triage.log,
      });
      if (results.length) await store.applyTriage(userId, results, now());
      if (failedIds.length) await store.recordTriageFailure(userId, failedIds);
      return { triaged: results.length, suggested: results.filter((r) => r.task).length };
    } catch (e) {
      cfg.triage.log?.("triage failed", e);
      return { triaged: 0, suggested: 0 };
    }
  }

  /** Pull recent inbox mail with a valid access token. */
  async function syncWith(userId: string, accessToken: string, timeZone: string): Promise<SyncResult> {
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
    const triage = await runTriage(userId, timeZone);
    return { status: "ok", added: rows.length, markedRead: nowRead.length, ...triage };
  }

  return {
    /** Step 1: returns the Google consent URL for the signed-in user. */
    async connect(userId: string, returnTo?: string, timeZone?: string): Promise<string> {
      const state = randomToken();
      await store.createState(state, userId, safeOrigin(returnTo), isValidTimeZone(timeZone) ? timeZone : "UTC");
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
      await store.saveAccount(st.userId, email, await encrypt(cfg.encryptionKey, tokens.refreshToken), st.timeZone);
      await store.deleteEmails(st.userId, "demo"); // the inbox is real mail from now on

      try {
        await syncWith(st.userId, tokens.accessToken, st.timeZone);
      } catch (e) {
        // Connected fine; the first sync can be retried from the app.
        await store.updateAccount(st.userId, { lastError: e instanceof Error ? e.message : String(e) });
      }
      return back(origin, { gmail: "connected" });
    },

    /** `timeZone` (from the browser) keeps due-date resolution in the user's local time. */
    async sync(userId: string, timeZone?: string): Promise<SyncResult> {
      const account = await store.getAccount(userId);
      if (!account) throw new NotConnectedError("gmail is not connected");
      if (account.status === "needs_reauth") return { status: "needs_reauth", ...EMPTY };
      let tz = account.timeZone;
      if (isValidTimeZone(timeZone) && timeZone !== account.timeZone) {
        tz = timeZone;
        await store.updateAccount(userId, { timeZone });
      }
      let refreshToken: string;
      try {
        refreshToken = await decrypt(cfg.encryptionKey, account.refreshTokenEnc);
      } catch {
        // TOKEN_ENCRYPTION_KEY changed (or data corrupted): the stored token is unusable.
        await store.updateAccount(userId, { status: "needs_reauth", lastError: "stored token could not be decrypted" });
        return { status: "needs_reauth", ...EMPTY };
      }
      try {
        const accessToken = await refreshAccessToken(cfg.fetch, cfg.google, refreshToken);
        return await syncWith(userId, accessToken, tz);
      } catch (e) {
        if (e instanceof GoogleAuthError && e.needsReauth) {
          await store.updateAccount(userId, { status: "needs_reauth", lastError: e.message });
          return { status: "needs_reauth", ...EMPTY };
        }
        await store.updateAccount(userId, { lastError: e instanceof Error ? e.message : String(e) });
        throw e;
      }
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
