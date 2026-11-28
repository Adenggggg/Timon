import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
// The publishable ("anon") key is safe to ship to the browser — row-level security
// in the database is what keeps each user's data private. Never put the
// service_role / secret key here.
const key = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? import.meta.env.VITE_SUPABASE_ANON_KEY) as
  | string
  | undefined;

export const isSupabaseConfigured = Boolean(url && key);

/** Null when env vars are missing; App renders a setup screen in that case. */
export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(url!, key!, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } })
  : null;

/** Non-null client for code that only runs once the app is configured. */
export function db(): SupabaseClient {
  if (!supabase) throw new Error("Supabase is not configured");
  return supabase;
}
