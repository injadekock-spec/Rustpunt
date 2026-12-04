// Rustpunt — agenda-tussenstap
// Leest ENKEL de gezinsagenda via het geheime iCal-adres (opgeslagen als secret
// GEZINSAGENDA_ICAL, nooit in de code). Geeft de afspraken door aan de app en
// bewaart zelf niets. Alleen ingelogde leden van een gezin waarvoor de agenda
// expliciet is aangezet, krijgen antwoord. Deze functie kan niets schrijven.

import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import ICAL from "npm:ical.js@2.1.0";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

function fmt(t: any) {
  if (t.isDate) {
    const p = (n: number) => String(n).padStart(2, "0");
    return { allDay: true, value: `${t.year}-${p(t.month)}-${p(t.day)}` };
  }
  return { allDay: false, value: t.toJSDate().toISOString() };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  try {
    // 1. Wie vraagt dit?
    const jwt = (req.headers.get("Authorization") || "").replace("Bearer ", "");
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data: { user }, error: userErr } = await admin.auth.getUser(jwt);
    if (userErr || !user) return json({ error: "niet_ingelogd" }, 401);

    // 2. Hoort die persoon bij een gezin waarvoor de agenda is aangezet?
    const { data: member } = await admin
      .from("members")
      .select("household_id, households(agenda_enabled)")
      .eq("user_id", user.id)
      .maybeSingle();
    // deno-lint-ignore no-explicit-any
    if (!member || !(member as any).households?.agenda_enabled) {
      return json({ error: "agenda_niet_actief" }, 403);
    }

    const icalUrl = Deno.env.get("GEZINSAGENDA_ICAL");
    if (!icalUrl) return json({ error: "agenda_niet_ingesteld" }, 503);

    // 3. Periode: vandaag tot max. 6 weken vooruit
    let days = 21;
    try {
      const body = req.method === "POST" ? await req.json() : {};
      if (body?.days) days = Math.min(42, Math.max(1, Number(body.days)));
    } catch (_) { /* geen body */ }
    const now = new Date();
    const from = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    const to = new Date(from.getTime() + (days + 2) * 86400000);

    // 4. Agenda ophalen bij Google (alleen lezen)
    const res = await fetch(icalUrl, { headers: { "User-Agent": "Rustpunt" } });
    if (!res.ok) return json({ error: "google_onbereikbaar" }, 502);
    const text = await res.text();

    const comp = new ICAL.Component(ICAL.parse(text));
    for (const tz of comp.getAllSubcomponents("vtimezone")) {
      try { ICAL.TimezoneService.register(tz); } catch (_) { /* al gekend */ }
    }

    const all = comp.getAllSubcomponents("vevent").map((v: any) => new ICAL.Event(v));
    const masters = new Map<string, any>();
    for (const e of all) if (!e.isRecurrenceException()) masters.set(e.uid, e);
    for (const e of all) if (e.isRecurrenceException()) masters.get(e.uid)?.relateException(e);

    const startT = ICAL.Time.fromJSDate(from, true);
    const endT = ICAL.Time.fromJSDate(to, true);
    const out: unknown[] = [];

    const push = (summary: string, location: string, s: any, e: any, uid: string) => {
      const a = fmt(s), b = fmt(e);
      out.push({ uid, title: summary || "(zonder titel)", location: location || "", allDay: a.allDay, start: a.value, end: b.value });
    };

    for (const ev of masters.values()) {
      if (ev.isRecurring()) {
        const it = ev.iterator();
        let next, guard = 0;
        while ((next = it.next()) && guard++ < 5000) {
          if (next.compare(endT) > 0) break;
          const occ = ev.getOccurrenceDetails(next);
          if (occ.endDate.compare(startT) < 0) continue;
          push(occ.item.summary, occ.item.location, occ.startDate, occ.endDate, ev.uid + "@" + next.toString());
        }
      } else if (ev.startDate && ev.endDate.compare(startT) >= 0 && ev.startDate.compare(endT) <= 0) {
        push(ev.summary, ev.location, ev.startDate, ev.endDate || ev.startDate, ev.uid);
      }
    }

    out.sort((x: any, y: any) => (x.start < y.start ? -1 : 1));
    return json({ events: out, fetchedAt: new Date().toISOString() });
  } catch (err) {
    console.error(err);
    return json({ error: "fout", detail: String(err) }, 500);
  }
});
