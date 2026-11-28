// GET /functions/v1/gmail-callback?code=…&state=…
// Google redirects the browser here after consent. No Supabase session is available on
// this request; the one-time `state` (created by the signed-in user) identifies them.
import { gmailService } from "../_shared/runtime.ts";

function redirect(to: string) {
  return new Response(null, { status: 302, headers: { Location: to, "Cache-Control": "no-store" } });
}

Deno.serve(async (req) => {
  try {
    const gmail = await gmailService();
    return redirect(await gmail.callback(new URL(req.url)));
  } catch (e) {
    console.error("gmail callback error", e);
    const origin = (Deno.env.get("ALLOWED_ORIGINS") ?? "").split(",")[0].trim().replace(/\/+$/, "");
    return redirect(`${origin}/settings?gmail=error&reason=server`);
  }
});
