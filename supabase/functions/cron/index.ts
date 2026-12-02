// POST /functions/v1/cron  { token }  — called every 15 minutes by pg_cron (see the morning_brief migration).
// Authorized by a single-use token the database just minted; nobody else can create one.
import { appUrl, gmailService, json } from "../_shared/runtime.ts";
import { UnauthorizedCronError } from "../_shared/service.ts";

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);
  let token = "";
  try {
    token = String(((await req.json()) as { token?: unknown }).token ?? "");
  } catch {
    return json({ error: "invalid JSON body" }, 400);
  }
  try {
    const gmail = await gmailService();
    const result = await gmail.runCron(token, { appUrl: appUrl(), log: (msg, err) => console.error(msg, err) });
    console.log("cron run", JSON.stringify(result));
    return json(result);
  } catch (e) {
    if (e instanceof UnauthorizedCronError) return json({ error: "unauthorized" }, 401);
    console.error("cron error", e);
    return json({ error: e instanceof Error ? e.message : "internal error" }, 500);
  }
});
