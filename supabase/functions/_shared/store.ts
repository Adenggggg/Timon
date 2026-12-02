// Store implementation backed by Supabase, using the service-role client (bypasses RLS,
// so every query below scopes by user_id explicitly).
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import type { GmailAccount, Store } from "./service.ts";
import type { Priority } from "./triage.ts";

function check<T>({ data, error }: { data: T; error: { message: string } | null }): T {
  if (error) throw new Error(error.message);
  return data;
}

export function supabaseStore(db: SupabaseClient): Store {
  return {
    async createState(state, userId, returnTo, timeZone) {
      check(
        await db
          .from("oauth_states")
          .insert({ state, user_id: userId, provider: "gmail", return_to: returnTo, time_zone: timeZone })
      );
      // Opportunistic cleanup of abandoned attempts.
      await db.from("oauth_states").delete().lt("created_at", new Date(Date.now() - 3_600_000).toISOString());
    },

    async consumeState(state) {
      const rows = check(
        await db.from("oauth_states").delete().eq("state", state).select("user_id, return_to, time_zone, created_at")
      ) as { user_id: string; return_to: string; time_zone: string; created_at: string }[];
      const r = rows[0];
      return r
        ? { userId: r.user_id, returnTo: r.return_to, timeZone: r.time_zone, createdAt: new Date(r.created_at) }
        : null;
    },

    async getAccount(userId) {
      const row = check(
        await db
          .from("gmail_accounts")
          .select("email, refresh_token_enc, status, time_zone")
          .eq("user_id", userId)
          .maybeSingle()
      ) as { email: string; refresh_token_enc: string; status: GmailAccount["status"]; time_zone: string } | null;
      return row
        ? { email: row.email, refreshTokenEnc: row.refresh_token_enc, status: row.status, timeZone: row.time_zone }
        : null;
    },

    async saveAccount(userId, email, refreshTokenEnc, timeZone) {
      check(
        await db.from("gmail_accounts").upsert({
          user_id: userId,
          email,
          refresh_token_enc: refreshTokenEnc,
          status: "active",
          last_error: null,
          time_zone: timeZone,
        })
      );
    },

    async updateAccount(userId, patch) {
      const row: Record<string, unknown> = {};
      if (patch.status) row.status = patch.status;
      if (patch.lastSyncedAt) row.last_synced_at = patch.lastSyncedAt.toISOString();
      if (patch.lastError !== undefined) row.last_error = patch.lastError;
      if (patch.timeZone) row.time_zone = patch.timeZone;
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

    // ── triage ──

    async untriagedEmails(userId, limit) {
      const rows = check(
        await db
          .from("emails")
          .select("id, from_name, address, subject, body, preview, received_at")
          .eq("user_id", userId)
          .eq("source", "gmail")
          .is("triaged_at", null)
          .lt("triage_attempts", 3)
          .order("received_at", { ascending: false })
          .limit(limit)
      ) as { id: number; from_name: string; address: string; subject: string; body: string; preview: string; received_at: string }[];
      return rows.map((r) => ({
        id: r.id,
        from: r.from_name,
        address: r.address,
        subject: r.subject,
        body: r.body || r.preview,
        receivedAt: r.received_at,
      }));
    },

    async projects(userId) {
      return check(await db.from("projects").select("id, name").eq("user_id", userId).order("id")) as {
        id: number;
        name: string;
      }[];
    },

    async applyTriage(userId, results, at) {
      await Promise.all(
        results.map(async (r) =>
          check(
            await db
              .from("emails")
              .update({
                needs_action: r.needsAction,
                priority: r.priority satisfies Priority,
                project_id: r.projectId,
                triaged_at: at.toISOString(),
              })
              .eq("user_id", userId)
              .eq("id", r.emailId)
          )
        )
      );
      const suggestions = results
        .filter((r) => r.task)
        .map((r) => ({
          user_id: userId,
          email_id: r.emailId,
          title: r.task!.title,
          due_date: r.task!.dueDate,
          priority: r.priority,
          project_id: r.projectId,
          reason: r.task!.reason,
        }));
      if (suggestions.length) {
        // One suggestion per email; a re-triage never duplicates or resurrects a dismissed one.
        check(await db.from("task_suggestions").upsert(suggestions, { onConflict: "email_id", ignoreDuplicates: true }));
      }
    },

    async recordTriageFailure(userId, emailIds) {
      const rows = check(
        await db.from("emails").select("id, triage_attempts").eq("user_id", userId).in("id", emailIds)
      ) as { id: number; triage_attempts: number }[];
      await Promise.all(
        rows.map(async (r) =>
          check(await db.from("emails").update({ triage_attempts: r.triage_attempts + 1 }).eq("user_id", userId).eq("id", r.id))
        )
      );
    },
  };
}
