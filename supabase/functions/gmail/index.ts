// POST /functions/v1/gmail
//   { action: "connect", returnTo?: string }
//   { action: "sync" } | { action: "disconnect" }
//   { action: "events", timeMin: ISO, timeMax: ISO }   (Google Calendar, read-only, max 8 days)
//   { action: "brief_test" }                            (send the morning brief now, to yourself)
// Called by the signed-in app with the user's Supabase access token.
import { appUrl, cors, gmailService, json, requireUser } from "../_shared/runtime.ts";
import { NotConnectedError, SendNotGrantedError } from "../_shared/service.ts";
import { CalendarApiDisabledError, CalendarNotGrantedError, parseWindow } from "../_shared/calendar.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);

  const userId = await requireUser(req);
  if (!userId) return json({ error: "not signed in" }, 401);

  let body: { action?: string; returnTo?: string; timeMin?: unknown; timeMax?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ error: "invalid JSON body" }, 400);
  }

  try {
    const gmail = await gmailService();
    switch (body.action) {
      case "connect":
        return json({ url: await gmail.connect(userId, body.returnTo) });
      case "sync":
        return json(await gmail.sync(userId));
      case "events": {
        const w = parseWindow(body.timeMin, body.timeMax);
        if (!w) return json({ error: "timeMin/timeMax must be ISO datetimes, at most 8 days apart" }, 400);
        return json(await gmail.events(userId, w.timeMin, w.timeMax));
      }
      case "brief_test":
        return json(await gmail.brief(userId, { appUrl: appUrl(), test: true }));
      case "disconnect":
        await gmail.disconnect(userId);
        return json({ ok: true });
      default:
        return json({ error: "unknown action" }, 400);
    }
  } catch (e) {
    if (e instanceof NotConnectedError) return json({ error: e.message }, 404);
    if (e instanceof CalendarNotGrantedError) return json({ error: e.message, code: "calendar_not_granted" }, 409);
    if (e instanceof SendNotGrantedError) return json({ error: e.message, code: "send_not_granted" }, 409);
    if (e instanceof CalendarApiDisabledError) return json({ error: e.message, code: "calendar_api_disabled" }, 503);
    console.error("gmail function error", e);
    return json({ error: e instanceof Error ? e.message : "internal error" }, 500);
  }
});
