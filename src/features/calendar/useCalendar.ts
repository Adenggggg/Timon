import { useCallback, useEffect, useRef, useState } from "react";
import * as api from "@/data/api";
import type { CalendarEvent } from "@/data/model";
import { useWorkspace } from "@/data/WorkspaceContext";
import { dayStart } from "@/lib/schedule";

export type CalendarState =
  | { kind: "not_connected" } // no Google connection at all
  | { kind: "not_granted" } // Google connected, Calendar permission not granted yet
  | { kind: "loading" }
  | { kind: "ok"; events: CalendarEvent[] }
  | { kind: "needs_reauth" }
  | { kind: "api_disabled"; message: string }
  | { kind: "error"; message: string };

const REFRESH_MS = 5 * 60_000;
const TICK_MS = 30_000;

/** Today's + tomorrow's events, kept fresh; `now` ticks so "in 25 min" stays accurate. */
export function useCalendar() {
  const { gmail } = useWorkspace();
  const [state, setState] = useState<CalendarState>({ kind: "loading" });
  const [now, setNow] = useState(() => new Date());
  const lastFetch = useRef(0);
  const enabled = !!gmail && gmail.calendar && gmail.status === "active";

  const load = useCallback(async () => {
    lastFetch.current = Date.now();
    const today = dayStart(new Date());
    try {
      const r = await api.fetchEvents(today, dayStart(today, 2));
      setState(r.status === "needs_reauth" ? { kind: "needs_reauth" } : { kind: "ok", events: r.events });
    } catch (e) {
      const code = e instanceof api.GoogleServiceError ? e.code : null;
      const message = e instanceof Error ? e.message : "network error";
      if (code === "calendar_not_granted") setState({ kind: "not_granted" });
      else if (code === "calendar_api_disabled") setState({ kind: "api_disabled", message });
      else setState((s) => (s.kind === "ok" ? s : { kind: "error", message })); // keep last good data on a blip
    }
  }, []);

  useEffect(() => {
    if (!gmail) return setState({ kind: "not_connected" });
    if (gmail.status === "needs_reauth") return setState({ kind: "needs_reauth" });
    if (!gmail.calendar) return setState({ kind: "not_granted" });
    load();
  }, [gmail, load]);

  useEffect(() => {
    if (!enabled) return;
    const refresh = setInterval(() => load(), REFRESH_MS);
    const tick = setInterval(() => setNow(new Date()), TICK_MS);
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      setNow(new Date());
      if (Date.now() - lastFetch.current > 60_000) load();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(refresh);
      clearInterval(tick);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [enabled, load]);

  return { state, now, reload: load };
}
