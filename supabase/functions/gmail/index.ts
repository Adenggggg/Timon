// POST /functions/v1/gmail  { action: "connect" | "sync" | "disconnect", returnTo?: string, timeZone?: string }
// Called by the signed-in app with the user's Supabase access token.
import { cors, gmailService, json, requireUser } from "../_shared/runtime.ts";
import { NotConnectedError } from "../_shared/service.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);

  const userId = await requireUser(req);
  if (!userId) return json({ error: "not signed in" }, 401);

  let body: { action?: string; returnTo?: string; timeZone?: string };
  try {
    body = await req.json();
  } catch {
    return json({ error: "invalid JSON body" }, 400);
  }

  try {
    const gmail = await gmailService();
    switch (body.action) {
      case "connect":
        return json({ url: await gmail.connect(userId, body.returnTo, body.timeZone) });
      case "sync":
        return json(await gmail.sync(userId, body.timeZone));
      case "disconnect":
        await gmail.disconnect(userId);
        return json({ ok: true });
      default:
        return json({ error: "unknown action" }, 400);
    }
  } catch (e) {
    if (e instanceof NotConnectedError) return json({ error: e.message }, 404);
    console.error("gmail function error", e);
    return json({ error: e instanceof Error ? e.message : "internal error" }, 500);
  }
});
