// Store implementation backed by Supabase, using the service-role client (bypasses RLS,
// so every query below scopes by user_id explicitly).
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import type { GrantedScope } from "./gmail.ts";
import type { GmailAccount, Store } from "./service.ts";

function check<T>({ data, error }: { data: T; error: { message: string } | null }): T {
  if (error) throw new Error(error.message);
  return data;
}

export function supabaseStore(db: SupabaseClient): Store {
  return {
    async createState(state, userId, returnTo) {
      check(await db.from("oauth_states").insert({ state, user_id: userId, provider: "gmail", return_to: returnTo }));
      // Opportunistic cleanup of abandoned attempts.
      await db.from("oauth_states").delete().lt("created_at", new Date(Date.now() - 3_600_000).toISOString());
    },

    async consumeState(state) {
      const rows = check(
        await db.from("oauth_states").delete().eq("state", state).select("user_id, return_to, created_at")
      ) as { user_id: string; return_to: string; created_at: string }[];
      const r = rows[0];
      return r ? { userId: r.user_id, returnTo: r.return_to, createdAt: new Date(r.created_at) } : null;
    },

    async getAccount(userId) {
      const row = check(
        await db
          .from("gmail_accounts")
          .select("email, refresh_token_enc, status, scopes")
          .eq("user_id", userId)
          .maybeSingle()
      ) as { email: string; refresh_token_enc: string; status: GmailAccount["status"]; scopes: GrantedScope[] } | null;
      return row
        ? { email: row.email, refreshTokenEnc: row.refresh_token_enc, status: row.status, scopes: row.scopes ?? ["gmail"] }
        : null;
    },

    async saveAccount(userId, email, refreshTokenEnc, scopes) {
      check(
        await db.from("gmail_accounts").upsert({
          user_id: userId,
          email,
          refresh_token_enc: refreshTokenEnc,
          status: "active",
          last_error: null,
          scopes,
        })
      );
    },

    async updateAccount(userId, patch) {
      const row: Record<string, unknown> = {};
      if (patch.status) row.status = patch.status;
      if (patch.lastSyncedAt) row.last_synced_at = patch.lastSyncedAt.toISOString();
      if (patch.lastError !== undefined) row.last_error = patch.lastError;
      if (patch.scopes) row.scopes = patch.scopes;
      check(await db.from("gmail_accounts").update(row).eq("user_id", userId));
    },

    async deleteAccount(userId) {
      check(await db.from("gmail_accounts").delete().eq("user_id", userId));
    },

    async existingEmails(userId, externalIds) {
      if (!externalIds.length) return [];
      const rows = check(
        await db
          .from("emails")
          .select("external_id, unread")
          .eq("user_id", userId)
          .eq("source", "gmail")
          .in("external_id", externalIds)
      ) as { external_id: string; unread: boolean }[];
      return rows.map((r) => ({ externalId: r.external_id, unread: r.unread }));
    },

    async insertEmails(userId, rows) {
      // ignoreDuplicates makes concurrent syncs (two tabs) harmless.
      check(
        await db.from("emails").upsert(
          rows.map((r) => ({ ...r, user_id: userId, source: "gmail" })),
          { onConflict: "user_id,source,external_id", ignoreDuplicates: true }
        )
      );
    },

    async markEmailsRead(userId, externalIds) {
      check(
        await db
          .from("emails")
          .update({ unread: false })
          .eq("user_id", userId)
          .eq("source", "gmail")
          .in("external_id", externalIds)
      );
    },

    async deleteEmails(userId, source) {
      check(await db.from("emails").delete().eq("user_id", userId).eq("source", source));
    },

    // ── background jobs / morning brief ──

    async consumeCronToken(token) {
      if (!/^[0-9a-f-]{36}$/i.test(token)) return false;
      const rows = check(
        await db
          .from("cron_tokens")
          .delete()
          .eq("token", token)
          .gt("created_at", new Date(Date.now() - 5 * 60_000).toISOString())
          .select("token")
      ) as { token: string }[];
      return rows.length === 1;
    },

    async connectedUserIds() {
      const rows = check(await db.from("gmail_accounts").select("user_id").eq("status", "active")) as { user_id: string }[];
      return rows.map((r) => r.user_id);
    },

    async getSettings(userId) {
      const r = check(
        await db.from("user_settings").select("brief_enabled, brief_time, time_zone, last_brief_on").eq("user_id", userId).maybeSingle()
      ) as { brief_enabled: boolean; brief_time: string; time_zone: string; last_brief_on: string | null } | null;
      return r ? { briefEnabled: r.brief_enabled, briefTime: r.brief_time, timeZone: r.time_zone, lastBriefOn: r.last_brief_on } : null;
    },

    async briefSubscribers() {
      const rows = check(
        await db.from("user_settings").select("user_id, brief_enabled, brief_time, time_zone, last_brief_on").eq("brief_enabled", true)
      ) as { user_id: string; brief_enabled: boolean; brief_time: string; time_zone: string; last_brief_on: string | null }[];
      return rows.map((r) => ({
        userId: r.user_id,
        briefEnabled: r.brief_enabled,
        briefTime: r.brief_time,
        timeZone: r.time_zone,
        lastBriefOn: r.last_brief_on,
      }));
    },

    async markBrief(userId, patch) {
      const row: Record<string, unknown> = {};
      if (patch.sentOn) row.last_brief_on = patch.sentOn;
      if (patch.error !== undefined) row.last_brief_error = patch.error;
      check(await db.from("user_settings").update(row).eq("user_id", userId));
    },

    async briefData(userId, localDate) {
      const tasks = check(
        await db
          .from("tasks")
          .select("id, title, priority, due_date, estimate_min, projects(name)")
          .eq("user_id", userId)
          .eq("done", false)
          .lte("due_date", localDate)
          .order("due_date")
      ) as unknown as {
        id: number;
        title: string;
        priority: "high" | "medium" | "low";
        due_date: string;
        estimate_min: number | null;
        projects: { name: string } | null;
      }[];
      const toTask = (t: (typeof tasks)[number]) => ({
        id: t.id,
        title: t.title,
        priority: t.priority,
        dueDate: t.due_date,
        estimate: t.estimate_min,
        project: t.projects?.name ?? "",
      });
      const rank = { high: 0, medium: 1, low: 2 };
      const byPriority = (a: { priority: keyof typeof rank }, b: { priority: keyof typeof rank }) => rank[a.priority] - rank[b.priority];

      // Unread mail from people in the last 3 days (skip obvious robots).
      const since = new Date(Date.now() - 3 * 86_400_000).toISOString();
      const emails = check(
        await db
          .from("emails")
          .select("from_name, address, subject, received_at")
          .eq("user_id", userId)
          .eq("source", "gmail")
          .eq("unread", true)
          .gte("received_at", since)
          .order("received_at", { ascending: false })
          .limit(20)
      ) as { from_name: string; address: string; subject: string; received_at: string }[];
      const robot = /(no-?reply|notifications?|mailer|bounce|newsletter|updates?@|alerts?@|info@|support@)/i;

      return {
        today: tasks.filter((t) => t.due_date === localDate).map(toTask).sort(byPriority),
        overdue: tasks.filter((t) => t.due_date < localDate).map(toTask),
        waiting: emails
          .filter((e) => !robot.test(e.address))
          .slice(0, 5)
          .map((e) => ({ from: e.from_name, subject: e.subject, receivedAt: e.received_at })),
      };
    },

    async userName(userId) {
      const { data } = await db.auth.admin.getUserById(userId);
      const meta = data.user?.user_metadata as { name?: string } | undefined;
      return meta?.name?.trim()?.split(" ")[0] || data.user?.email?.split("@")[0] || "there";
    },
  };
}
