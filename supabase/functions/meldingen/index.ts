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

// Dezelfde lijst als spreuken.js in de app
const SPREUKEN = [
  "Je hoeft niet alles te doen. Je doet al zoveel.",
  "Een rommelig huis is een huis waar geleefd wordt.",
  "Goed genoeg is écht goed genoeg.",
  "Ook een mama mag even zitten.",
  "Je kinderen hebben geen perfecte mama nodig. Ze hebben jou nodig.",
  "Wat vandaag niet lukt, mag morgen.",
  "Je bent geen to-dolijst. Je bent een mens.",
  "Een knuffel telt meer dan een propere keuken.",
  "Rust nemen is geen luiheid. Het is onderhoud.",
  "Je doet het beter dan je denkt.",
  "Elke dag opnieuw beginnen is ook een talent.",
  "Zachtheid voor jezelf is geen luxe.",
  "Je mag hulp vragen. Dat is sterk, niet zwak.",
  "Vandaag is één dag. Niet heel je leven.",
  "Ademhalen. Het komt goed.",
  "Je bent precies de mama die je kinderen kennen en graag zien.",
  "Niet alles moet af om gelukkig te zijn.",
  "Kleine momenten zijn ook momenten.",
  "Je mag nee zeggen, ook tegen jezelf.",
  "Wat je geeft, zien ze. Ook als ze het niet zeggen.",
  "Een slechte dag maakt je geen slechte mama.",
  "Lachen om de chaos is ook een oplossing.",
  "Je mag trots zijn op wat je vandaag al gedaan hebt.",
  "Een pauze is ook productief.",
  "Je hoofd mag leeg. Het staat in het bakje.",
  "Jij telt ook mee.",
  "Kinderen onthouden niet hoe proper het was, wel hoe warm.",
  "Vergeet niet: jij bent ook iemands kind.",
  "Moe zijn betekent dat je hard je best doet.",
  "Je bent genoeg, ook zonder extra's.",
  "Laat de was even de was.",
  "Samen is lichter dan alleen.",
  "Een kopje thee in stilte is ook zelfzorg.",
  "Fouten maken hoort erbij. Sorry zeggen ook.",
  "Je hoeft het niet alleen te dragen.",
  "Elke avond is een nieuw begin voor morgen.",
  "Wees vandaag even je eigen beste vriendin.",
  "Ze hebben geluk met jou.",
  "Je mag tevreden zijn met minder.",
  "Een warme maaltijd is genoeg. Het hoeft niet speciaal.",
  "Je bent geen machine. Je mag opladen.",
  "Wat jij kleine dingen noemt, zijn hun grote herinneringen.",
  "Er is geen wedstrijd. Niemand houdt de punten bij.",
  "Vandaag mag het gewoon een gewone dag zijn.",
  "Je doet het met liefde. Dat is wat telt.",
  "Ook op chaotische dagen ben je een thuis.",
  "Laat los wat niet van jou is.",
  "Vijf minuten voor jezelf zijn geen gestolen minuten.",
  "Het is oké om het even niet te weten.",
  "Je verdient dezelfde zorg die jij aan anderen geeft.",
  "Elk ‘ik zie je graag’ blijft hangen.",
  "Je mag de lat vandaag wat lager leggen.",
  "Je bent sterker dan deze week.",
  "Geduld met de kinderen begint met geduld met jezelf.",
  "Een gedeelde lach maakt de dag goed.",
  "Het hoeft niet Instagram-waardig te zijn.",
  "Je hoeft niet overal tegelijk te zijn.",
  "Morgen ben je weer wat uitgeruster. Vandaag mag zwaar zijn.",
  "Jij maakt van gewone dagen iets bijzonders.",
  "Vertrouw erop: je kent je kinderen het best.",
];
function spreukOfDay(s: string) { const [y, m, d] = s.split("-").map(Number); const doy = Math.floor((Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 0)) / 86400000); return SPREUKEN[(doy + y) % SPREUKEN.length]; }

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

  // Opvang op een dag, en of iemand al te lang niet antwoordde
  async function careInfo(householdId: string, d: string) {
    const [{ data: needs }, { data: helpers }, { data: kids }] = await Promise.all([
      admin.from("care_needs").select("day, start_time, kid_ids, kind, status, asked_at, helper_id").eq("household_id", householdId).gte("day", day),
      admin.from("helpers").select("id, name").eq("household_id", householdId),
      admin.from("kids").select("id, name").eq("household_id", householdId),
    ]);
    const hName = (id: string) => (helpers || []).find((h: any) => h.id === id)?.name || "opvang";
    const kNames = (ids: string[]) => (ids || []).map((id) => (kids || []).find((k: any) => k.id === id)?.name).filter(Boolean).join(" en ");
    const verb: Record<string, string> = { oppassen: "past op", halen: "haalt", brengen: "brengt", "halen-brengen": "haalt en brengt" };
    const today = (needs || []).filter((c: any) => c.day === d).map((c: any) =>
      `${hName(c.helper_id)} ${verb[c.kind] || "past op"} ${kNames(c.kid_ids)}${c.start_time ? " " + String(c.start_time).slice(0, 5) : ""}${c.status === "bevestigd" ? "" : " (nog niet bevestigd)"}`);
    const late = (needs || []).filter((c: any) => c.status === "gevraagd" && c.asked_at && Date.now() - new Date(c.asked_at).getTime() > 20 * 3600000);
    const noAnswer = late.length ? `nog geen antwoord van ${hName(late[0].helper_id)}` : "";
    return { today, noAnswer };
  }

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
        const { data: meal } = await admin.from("meals").select("title").eq("household_id", m.household_id).eq("day", day).maybeSingle();
        if (meal?.title) parts.push(`eten: ${meal.title}`);
        const care = await careInfo(m.household_id, day);
        if (care.today.length) parts.push("opvang: " + care.today.join(" · "));
        if (care.noAnswer) parts.push(care.noAnswer);
        // Zondag (of nog niet gedaan op ma/di): de wekelijkse opvangcheck
        const wd = new Date(day + "T12:00:00Z").getUTCDay();
        const checkWeek = wd === 0 ? addDays(day, 1) : addDays(day, -((wd + 6) % 7));
        let url = APP_URL + "#vandaag";
        if ([0, 1, 2].includes(wd)) {
          const { data: chk } = await admin.from("care_checks").select("week").eq("household_id", m.household_id).eq("week", checkWeek).maybeSingle();
          if (!chk) { parts.push("🗓️ even de opvangcheck voor de komende 2 weken?"); url = APP_URL + "#check"; }
        }
        parts.push(`minimoment: ${miniOfDay(day)}`);
        parts.push(`💛 ${spreukOfDay(day)}`);
        payload = { title: `☀️ Rustpunt · goeiemorgen ${first}`, body: parts.join("\n"), url, tag: "ochtend",
          actions: [{ action: "open", title: "Bekijk mijn dag", url }] };
      } else {
        const tomorrow = addDays(day, 1);
        const evs = agendaOn ? await agenda(tomorrow) : [];
        const { count } = await admin.from("inbox_items").select("id", { count: "exact", head: true }).eq("household_id", m.household_id);
        const parts: string[] = ["3 minuutjes: alles uit je hoofd, dan mag het uit."];
        if (evs.length) parts.push("Morgen: " + evs.slice(0, 2).map((e) => (e.time ? `${e.time} ${e.title}` : e.title)).join(" · "));
        const care = await careInfo(m.household_id, tomorrow);
        if (care.today.length) parts.push("Morgen opvang: " + care.today.join(" · "));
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
