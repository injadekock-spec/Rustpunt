// Rustpunt — meldingen
// Stuurt zachte pushmeldingen naar de gsm: 's ochtends een dagoverzicht, 's avonds
// (als je dat wil) een seintje voor de avondafsluiting. Wordt elke 5 minuten
// aangeroepen door pg_cron (met een geheime sleutel), of door de app zelf voor
// een testmelding (met de login van de gebruiker). Leest de gezinsagenda enkel.

import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";
import ICAL from "npm:ical.js@2.1.0";

const TZ = "Europe/Brussels";
const APP_URL = "https://injadekock-spec.github.io/Rustpunt/";
const MINIS = ["😮‍💨 diepe zucht", "🌬️ rustig ademen", "🟦 vierkant ademen", "🎈 ballon blazen", "👀 5-4-3-2-1", "🙆‍♀️ schouders los", "🤍 hand op je hart", "🌧️ rustgeluid", "✨ één goed ding"];

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

function nowParts() {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(new Date()).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute) };
}
const dayKey = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
const hhmm = (d: Date) => new Intl.DateTimeFormat("nl-BE", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }).format(d);
function addDays(s: string, n: number) { const [y, m, d] = s.split("-").map(Number); const t = new Date(Date.UTC(y, m - 1, d + n)); return t.toISOString().slice(0, 10); }
function miniOfDay(s: string) { const [y, m, d] = s.split("-").map(Number); const doy = Math.floor((Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 0)) / 86400000); return MINIS[doy % MINIS.length]; }
const toMin = (t: string | null) => { if (!t) return null; const [h, m] = t.split(":").map(Number); return h * 60 + m; };

// Afspraken voor een bepaalde dag uit het geheime iCal-adres (enkel lezen)
async function eventsFor(day: string): Promise<{ title: string; time: string | null }[]> {
  const url = Deno.env.get("GEZINSAGENDA_ICAL");
  if (!url) return [];
  const res = await fetch(url);
  if (!res.ok) return [];
  const comp = new ICAL.Component(ICAL.parse(await res.text()));
  for (const tz of comp.getAllSubcomponents("vtimezone")) { try { ICAL.TimezoneService.register(tz); } catch (_) { /* */ } }
  const all = comp.getAllSubcomponents("vevent").map((v: any) => new ICAL.Event(v));
  const masters = new Map<string, any>();
  for (const e of all) if (!e.isRecurrenceException()) masters.set(e.uid, e);
  for (const e of all) if (e.isRecurrenceException()) masters.get(e.uid)?.relateException(e);
  const [y, m, d] = day.split("-").map(Number);
  const from = ICAL.Time.fromJSDate(new Date(Date.UTC(y, m - 1, d - 1)), true);
  const to = ICAL.Time.fromJSDate(new Date(Date.UTC(y, m - 1, d + 2)), true);
  const out: { title: string; time: string | null; sort: string }[] = [];
  const add = (summary: string, s: any, e: any) => {
    if (s.isDate) {
      const sd = `${s.year}-${String(s.month).padStart(2, "0")}-${String(s.day).padStart(2, "0")}`;
      const ed = e ? `${e.year}-${String(e.month).padStart(2, "0")}-${String(e.day).padStart(2, "0")}` : addDays(sd, 1);
      if (sd <= day && day < (ed > sd ? ed : addDays(sd, 1))) out.push({ title: summary, time: null, sort: "0" });
    } else {
      const js = s.toJSDate();
      if (dayKey(js) === day) out.push({ title: summary, time: hhmm(js), sort: js.toISOString() });
    }
  };
  for (const ev of masters.values()) {
    if (ev.isRecurring()) {
      const it = ev.iterator(); let next, g = 0;
      while ((next = it.next()) && g++ < 5000) {
        if (next.compare(to) > 0) break;
        const o = ev.getOccurrenceDetails(next);
        if (o.endDate.compare(from) < 0) continue;
        add(o.item.summary || "Afspraak", o.startDate, o.endDate);
      }
    } else if (ev.startDate && ev.startDate.compare(to) <= 0 && (ev.endDate || ev.startDate).compare(from) >= 0) {
      add(ev.summary || "Afspraak", ev.startDate, ev.endDate);
    }
  }
  return out.sort((a, b) => (a.sort < b.sort ? -1 : 1)).map(({ title, time }) => ({ title, time }));
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  const { data: secrets } = await admin.from("app_secrets").select("name, value");
  const S = Object.fromEntries((secrets || []).map((r: any) => [r.name, r.value]));
  webpush.setVapidDetails(APP_URL, S.vapid_public, S.vapid_private);

  let body: any = {};
  try { body = await req.json(); } catch (_) { /* */ }

  async function sendTo(userId: string, payload: Record<string, unknown>) {
    const { data: subs } = await admin.from("push_subscriptions").select("*").eq("user_id", userId);
    let ok = 0;
    for (const s of subs || []) {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload), { TTL: 3600, urgency: "normal" });
        ok++;
      } catch (e: any) {
        console.error("push fout", e?.statusCode, e?.body);
        if (e?.statusCode === 404 || e?.statusCode === 410) await admin.from("push_subscriptions").delete().eq("id", s.id);
      }
    }
    return ok;
  }

  // ── Testmelding vanuit de app ──
  if (body.mode === "test") {
    const jwt = (req.headers.get("Authorization") || "").replace("Bearer ", "");
    const { data: { user } } = await admin.auth.getUser(jwt);
    if (!user) return json({ error: "niet_ingelogd" }, 401);
    const sent = await sendTo(user.id, { title: "🌿 Rustpunt · testmelding", body: "Het werkt! Zo zien je herinneringen eruit.", url: APP_URL, tag: "test", actions: [{ action: "open", title: "Open Rustpunt", url: APP_URL }] });
    return json({ sent });
  }

  // ── Geplande ronde (pg_cron) ──
  if (!S.cron_secret || req.headers.get("x-cron-secret") !== S.cron_secret) return json({ error: "geen_toegang" }, 401);

  const { day, minutes } = nowParts();
  const { data: members } = await admin.from("members").select("user_id, household_id, display_name, notify_enabled, notify_morning, notify_evening, households(agenda_enabled)").eq("notify_enabled", true);
  const { data: logs } = await admin.from("notification_log").select("user_id, kind").eq("day", day);
  const done = new Set((logs || []).map((l: any) => `${l.user_id}:${l.kind}`));
  const agendaCache = new Map<string, Promise<{ title: string; time: string | null }[]>>();
  const agenda = (d: string) => { if (!agendaCache.has(d)) agendaCache.set(d, eventsFor(d).catch(() => [])); return agendaCache.get(d)!; };
  const results: string[] = [];

  for (const m of members || []) {
    for (const kind of ["ochtend", "avond"] as const) {
      const t = toMin(kind === "ochtend" ? m.notify_morning : m.notify_evening);
      if (t === null || minutes < t || minutes >= t + 60 || done.has(`${m.user_id}:${kind}`)) continue;
      const agendaOn = (m as any).households?.agenda_enabled;
      const first = (m.display_name || "").split(" ")[0];
      let payload;

      if (kind === "ochtend") {
        const evs = agendaOn ? await agenda(day) : [];
        const { data: tasks } = await admin.from("tasks").select("title, due_date, due_scope, assignee, together")
          .eq("household_id", m.household_id).is("done_at", null).not("due_date", "is", null).lte("due_date", day);
        const mine = (tasks || []).filter((x: any) => (x.due_scope === "dag" || x.due_date < day) && (!x.assignee || x.assignee === m.user_id || x.together));
        const parts: string[] = [];
        if (evs.length) parts.push(evs.slice(0, 3).map((e) => (e.time ? `${e.time} ${e.title}` : e.title)).join(" · "));
        if (mine.length) parts.push(mine.length === 1 ? `1 taak: ${mine[0].title}` : `${mine.length} taken voor vandaag`);
        parts.push(`minimoment: ${miniOfDay(day)}`);
        payload = { title: `☀️ Rustpunt · goeiemorgen ${first}`, body: parts.join("\n"), url: APP_URL + "#vandaag", tag: "ochtend",
          actions: [{ action: "open", title: "Bekijk mijn dag", url: APP_URL + "#vandaag" }] };
      } else {
        const tomorrow = addDays(day, 1);
        const evs = agendaOn ? await agenda(tomorrow) : [];
        const { count } = await admin.from("inbox_items").select("id", { count: "exact", head: true }).eq("household_id", m.household_id);
        const parts: string[] = ["3 minuutjes: alles uit je hoofd, dan mag het uit."];
        if (evs.length) parts.push("Morgen: " + evs.slice(0, 2).map((e) => (e.time ? `${e.time} ${e.title}` : e.title)).join(" · "));
        if (count) parts.push(`${count} ${count === 1 ? "briefje" : "briefjes"} in je bakje`);
        payload = { title: "🌙 Rustpunt · dag afsluiten", body: parts.join("\n"), url: APP_URL + "#avond", tag: "avond",
          actions: [{ action: "avond", title: "Start (3 min)", url: APP_URL + "#avond" }, { action: "later", title: "Niet vandaag", url: null }] };
      }

      const sent = await sendTo(m.user_id, payload);
      // Enkel als minstens 1 toestel de melding kreeg: zo krijgt een toestel dat net
      // (opnieuw) is ingeschreven de melding nog binnen hetzelfde venster.
      if (sent > 0) await admin.from("notification_log").insert({ user_id: m.user_id, kind, day });
      console.log(`melding ${kind}: ${sent} toestel(len)`);
      results.push(`${kind}:${sent}`);
    }
  }
  return json({ ok: true, results });
});
