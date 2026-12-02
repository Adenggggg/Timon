// Deno-side wiring shared by the gmail functions: env, clients, CORS.
import { createClient } from "npm:@supabase/supabase-js@2";
import { importKey } from "./crypto.ts";
import { createGmailService } from "./service.ts";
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

let service: ReturnType<typeof createGmailService> | null = null;

/** The app's main URL (first of ALLOWED_ORIGINS): linked from the morning brief. */
export function appUrl(): string {
  return env("ALLOWED_ORIGINS").split(",")[0].trim().replace(/\/+$/, "");
}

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
