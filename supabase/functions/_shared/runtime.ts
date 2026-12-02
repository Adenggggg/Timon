// Deno-side wiring shared by the gmail functions: env, clients, CORS.
import { createClient } from "npm:@supabase/supabase-js@2";
import Anthropic from "npm:@anthropic-ai/sdk@1.16.0";
import { importKey } from "./crypto.ts";
import { createGmailService, type TriageConfig } from "./service.ts";
import type { Classifier } from "./triage.ts";
import { supabaseStore } from "./store.ts";

function env(name: string): string {
  const v = Deno.env.get(name);
  if (!v) throw new Error(`Missing secret: ${name}`);
  return v;
}

export const SUPABASE_URL = env("SUPABASE_URL");

/** Service-role client: Edge Functions only, never shipped to the browser. */
export const admin = createClient(SUPABASE_URL, env("SUPABASE_SERVICE_ROLE_KEY"), {
  auth: { persistSession: false, autoRefreshToken: false },
});

/**
 * AI triage is enabled when ANTHROPIC_API_KEY is set. TRIAGE_MODEL optionally overrides the
 * model (default claude-opus-5-5; e.g. claude-haiku-5-5 for a much cheaper run).
 */
function triageConfig(): TriageConfig | undefined {
  const apiKey = Deno.env.get("ANTHROPIC_API_KEY");
  if (!apiKey) return undefined;
  const anthropic = new Anthropic({ apiKey });

  const classify: Classifier = async (req) => {
    const res = await anthropic.beta.messages.create(req);
    const text = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
    return { stopReason: res.stop_reason, text };
  };

  return {
    classify,
    model: Deno.env.get("TRIAGE_MODEL") || undefined,
    log: (msg, err) => {
      if (err instanceof Anthropic.APIError) console.error(msg, `HTTP ${err.status}`, err.message);
      else console.error(msg, err);
    },
  };
}

let service: ReturnType<typeof createGmailService> | null = null;

export async function gmailService() {
  if (service) return service;
  const allowedOrigins = env("ALLOWED_ORIGINS")
    .split(",")
    .map((s) => s.trim().replace(/\/+$/, ""))
    .filter(Boolean);
  service = createGmailService(supabaseStore(admin), {
    google: {
      clientId: env("GOOGLE_CLIENT_ID"),
      clientSecret: env("GOOGLE_CLIENT_SECRET"),
      redirectUri: `${SUPABASE_URL}/functions/v1/gmail-callback`,
    },
    encryptionKey: await importKey(env("TOKEN_ENCRYPTION_KEY")),
    allowedOrigins,
    fetch,
    triage: triageConfig(),
  });
  return service;
}

/** Bearer tokens (not cookies) authenticate requests, so a wildcard origin is safe here. */
export const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
}

/** Resolves the signed-in user from the request's Supabase access token. */
export async function requireUser(req: Request): Promise<string | null> {
  const token = req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const { data, error } = await admin.auth.getUser(token);
  return error || !data.user ? null : data.user.id;
}
