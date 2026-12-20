/* Rustpunt — gezinsapp om je hoofd leeg te maken en rust te bewaken.
   Alle tekst van gebruikers wordt ge-escaped (esc) voor hij in de pagina komt. */
(() => {
  "use strict";

  const C = window.RUSTPUNT_CONFIG;
  const TZ = C.timezone || "Europe/Brussels";
  const sb = window.supabase.createClient(C.supabaseUrl, C.supabaseKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  });

  const root = document.getElementById("root");
  const overlay = document.getElementById("overlay");

  const S = {
    session: null, user: null, me: null, household: null, members: [],
    tasks: [], inbox: [], shopping: [], rest: [], worries: [], notes: [],
    agenda: [], agendaState: "loading",
    view: "vandaag", takenTab: "taken", takenFilter: "alles", showDone: false,
    photoUrls: {}, pendingRender: false, channel: null, suggestSkip: 0,
  };

  // ── Kleine opslag per toestel (mag mislukken) ──────────────────
  const store = {
    get(k) { try { return localStorage.getItem("rp-" + k); } catch (_) { return null; } },
    set(k, v) { try { localStorage.setItem("rp-" + k, v); } catch (_) { /* */ } },
  };

  // ── Hulpjes ────────────────────────────────────────────────────
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const pad = (n) => String(n).padStart(2, "0");
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const todayStr = () => ymd(new Date());
  const parseYmd = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const addDays = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
  const tzDayKey = (date) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
  const fmtTime = (date) => new Intl.DateTimeFormat("nl-BE", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }).format(date);
  const DAYS = ["zo", "ma", "di", "wo", "do", "vr", "za"];
  const DAYS_LONG = ["zondag", "maandag", "dinsdag", "woensdag", "donderdag", "vrijdag", "zaterdag"];
  const MONTHS = ["jan", "feb", "mrt", "apr", "mei", "jun", "jul", "aug", "sep", "okt", "nov", "dec"];
  const MONTHS_LONG = ["januari", "februari", "maart", "april", "mei", "juni", "juli", "augustus", "september", "oktober", "november", "december"];

  function fmtDay(s) {
    const t = todayStr();
    if (s === t) return "vandaag";
    if (s === addDays(t, 1)) return "morgen";
    if (s === addDays(t, -1)) return "gisteren";
    const d = parseYmd(s);
    return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
  }
  function weekStart(s = todayStr()) { const d = parseYmd(s); const wd = (d.getDay() + 6) % 7; d.setDate(d.getDate() - wd); return ymd(d); }
  const weekEnd = (s = todayStr()) => addDays(weekStart(s), 6);
  function monthEnd(s = todayStr()) { const d = parseYmd(s); return ymd(new Date(d.getFullYear(), d.getMonth() + 1, 0)); }
  function nextSaturday() { const t = todayStr(); const wd = parseYmd(t).getDay(); return addDays(t, wd === 6 ? 7 : (6 - wd)); }
  const memberById = (id) => S.members.find((m) => m.user_id === id);
  const others = () => S.members.filter((m) => m.user_id !== S.user?.id);
  const firstName = (m) => (m?.display_name || "").split(" ")[0];
  const nowMinutes = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };

  const ICON = {
    sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/></svg>',
    tray: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M3 13l2.5-7.5A2 2 0 0 1 7.4 4h9.2a2 2 0 0 1 1.9 1.5L21 13v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M3 13h5l1.5 2.5h5L16 13h5"/></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
    list: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6h11M9 12h11M9 18h11"/><path d="m3.5 6 1.2 1.2L6.8 5M3.5 12l1.2 1.2 2.1-2.2M3.5 18l1.2 1.2 2.1-2.2"/></svg>',
    leaf: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 19c0-8 5-13 15-14-1 10-6 15-14 15"/><path d="M5 19c3-4 6-7 10-9"/></svg>',
    gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
    mic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>',
    camera: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"><path d="M4 8h3l1.5-2h7L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="3.5"/></svg>',
    cal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>',
    moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/></svg>',
    logo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 18c2.5-1.6 5.2-2.4 8-2.4s5.5.8 8 2.4"/><path d="M7 14.5c1.5-.9 3.2-1.3 5-1.3s3.5.4 5 1.3"/><circle cx="12" cy="7.5" r="2.8"/></svg>',
  };

  // Echte app-installatie (Android/Chromebook): dan krijgen meldingen het Rustpunt-blaadje
  let installEvt = null;
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installEvt = e; });
  window.addEventListener("appinstalled", () => { installEvt = null; toast("Rustpunt is geïnstalleerd. 🌿"); });
  const isAndroid = () => /Android/i.test(navigator.userAgent);

  // ── Opstart ────────────────────────────────────────────────────
  async function init() {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => { /* geen meldingen mogelijk */ });
    sb.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY") { S.session = session; S.user = session?.user; openNewPassword(); return; }
      if (event === "SIGNED_OUT") { S.session = null; S.user = null; S.me = null; teardownRealtime(); renderAuth(); }
      if (event === "SIGNED_IN" && !S.me) { S.session = session; S.user = session.user; boot(); }
    });
    const { data: { session } } = await sb.auth.getSession();
    if (!session) return renderAuth();
    S.session = session; S.user = session.user;
    boot();
  }

  let booting = false;
  async function boot() {
    if (booting) return; booting = true;
    try {
      root.innerHTML = '<div class="auth"><p class="muted">Even laden…</p></div>';
      const { data: me, error } = await sb.from("members").select("*").eq("user_id", S.user.id).maybeSingle();
      if (error) throw error;
      if (!me) { renderOnboarding(); return; }
      S.me = me;
      await loadAll();
      setupRealtime();
      route();
      loadAgenda();
    } catch (e) {
      root.innerHTML = `<div class="auth"><h1>Oei</h1><p class="err">${esc(e.message || e)}</p><button class="btn" onclick="location.reload()">Opnieuw proberen</button></div>`;
    } finally { booting = false; }
  }

  const Q = {
    tasks: () => { const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString(); return sb.from("tasks").select("*").or(`done_at.is.null,done_at.gt.${weekAgo}`).order("created_at"); },
    inbox_items: () => sb.from("inbox_items").select("*").order("created_at", { ascending: false }),
    shopping_items: () => sb.from("shopping_items").select("*").order("created_at"),
    rest_moments: () => sb.from("rest_moments").select("*").gt("created_at", new Date(Date.now() - 45 * 86400000).toISOString()).order("planned_at"),
    worries: () => sb.from("worries").select("*").is("resolved_at", null).order("created_at"),
    day_notes: () => sb.from("day_notes").select("*").gte("day", addDays(todayStr(), -14)).order("day", { ascending: false }),
  };
  const KEY = { tasks: "tasks", inbox_items: "inbox", shopping_items: "shopping", rest_moments: "rest", worries: "worries", day_notes: "notes" };

  async function loadAll() {
    const names = Object.keys(Q);
    const [m, h, ...rest] = await Promise.all([
      sb.from("members").select("*").order("created_at"),
      sb.from("households").select("*").maybeSingle(),
      ...names.map((n) => Q[n]()),
    ]);
    for (const res of [m, h, ...rest]) if (res.error) throw res.error;
    S.members = m.data; S.household = h.data;
    names.forEach((n, i) => { S[KEY[n]] = rest[i].data; });
    S.me = S.members.find((x) => x.user_id === S.user.id) || S.me;
  }
  async function reloadNow(table) { const { data } = await Q[table](); if (data) S[KEY[table]] = data; }
  async function reloadMembers() { const { data } = await sb.from("members").select("*").order("created_at"); if (data) { S.members = data; S.me = data.find((x) => x.user_id === S.user.id) || S.me; } }

  const timers = {};
  function reload(table) {
    clearTimeout(timers[table]);
    timers[table] = setTimeout(async () => { await reloadNow(table); safeRender(); }, 250);
  }

  function setupRealtime() {
    teardownRealtime();
    const hid = S.household?.id; if (!hid) return;
    S.channel = sb.channel("gezin-" + hid);
    for (const table of ["tasks", "inbox_items", "shopping_items", "rest_moments"]) {
      S.channel.on("postgres_changes", { event: "*", schema: "public", table, filter: `household_id=eq.${hid}` }, () => reload(table));
    }
    S.channel.subscribe();
  }
  function teardownRealtime() { if (S.channel) { sb.removeChannel(S.channel); S.channel = null; } }

  document.addEventListener("visibilitychange", async () => {
    if (document.visibilityState === "visible" && S.me) {
      try { await loadAll(); safeRender(); loadAgenda(); } catch (_) { /* offline */ }
    }
  });

  async function loadAgenda() {
    S.agendaState = S.household?.agenda_enabled ? "loading" : "off";
    if (S.agendaState !== "off") {
      try {
        const { data, error } = await sb.functions.invoke("agenda", { body: { days: 21 } });
        if (error) {
          const status = error.context?.status;
          S.agendaState = status === 403 ? "off" : status === 503 ? "notset" : "error";
        } else { S.agenda = data.events || []; S.agendaState = "ok"; }
      } catch (_) { S.agendaState = "error"; }
    }
    safeRender();
    maybeDailySheet();
  }

  function eventsOn(dayKey) {
    return S.agenda.filter((e) => {
      if (e.allDay) return e.start <= dayKey && dayKey < (e.end > e.start ? e.end : addDays(e.start, 1));
      return tzDayKey(new Date(e.start)) === dayKey;
    }).sort((a, b) => (a.allDay === b.allDay ? (a.start < b.start ? -1 : 1) : a.allDay ? -1 : 1));
  }
  // Is er een afspraak (niet hele dag) die overlapt met dit uur-venster op die dag?
  function busyBetween(dayKey, fromMin, toMin) {
    return eventsOn(dayKey).some((e) => {
      if (e.allDay) return false;
      const s = new Date(e.start), en = new Date(e.end);
      const sm = tzDayKey(s) === dayKey ? s.getHours() * 60 + s.getMinutes() : 0;
      const em = tzDayKey(en) === dayKey ? en.getHours() * 60 + en.getMinutes() : 24 * 60;
      return sm < toMin && em > fromMin;
    });
  }

  // ── Routering & render ─────────────────────────────────────────
  function route() {
    const v = (location.hash || "#vandaag").slice(1);
    if (v === "avond" || v === "dump") {
      history.replaceState(null, "", location.pathname + "#vandaag");
      S.view = "vandaag"; render(); v === "avond" ? openEvening() : openDump(); return;
    }
    S.view = ["vandaag", "bakje", "taken", "rust"].includes(v) ? v : "vandaag";
    render();
  }
  window.addEventListener("hashchange", () => { if (S.me) route(); });

  function safeRender() {
    if (!S.me) return;
    const a = document.activeElement;
    if (a && root.contains(a) && /INPUT|TEXTAREA|SELECT/.test(a.tagName) && a.value) { S.pendingRender = true; return; }
    render();
  }
  root.addEventListener("focusout", () => { if (S.pendingRender) setTimeout(() => { if (S.pendingRender) { S.pendingRender = false; render(); } }, 50); });

  function render() {
    if (!S.me) return;
    S.pendingRender = false;
    const views = { vandaag: viewVandaag, bakje: viewBakje, taken: viewTaken, rust: viewRust };
    root.innerHTML = `<main class="app">${views[S.view]()}</main>${nav()}`;
    hydratePhotos(root);
  }

  function nav() {
    const n = S.inbox.length;
    const a = (id, label, icon, pill = "") => `<a href="#${id}" class="${S.view === id ? "on" : ""}">${icon}<span>${label}</span>${pill}</a>`;
    return `<nav class="nav"><div class="nav-inner">
      ${a("vandaag", "Vandaag", ICON.sun)}
      ${a("bakje", "Bakje", ICON.tray, n ? `<span class="pill">${n}</span>` : "")}
      <button class="dump-btn" data-act="dump" aria-label="Hoofd leegmaken">${ICON.plus}</button>
      ${a("taken", "Taken", ICON.list)}
      ${a("rust", "Rust", ICON.leaf)}
    </div></nav>`;
  }

  function top(title, sub, gear = true) {
    return `<header class="top"><div><h1>${title}</h1>${sub ? `<div class="sub">${sub}</div>` : ""}</div>
      ${gear ? `<button class="icon-btn" data-act="settings" aria-label="Instellingen">${ICON.gear}</button>` : ""}</header>`;
  }

  // ── Taken: logica ──────────────────────────────────────────────
  const openTasks = () => S.tasks.filter((t) => !t.done_at);
  const isMine = (t) => !t.assignee || t.assignee === S.user.id || t.together;
  const isLate = (t) => !t.done_at && t.due_date && t.due_date < todayStr();
  // Wat moet vandaag echt: dagtaken t.e.m. vandaag, en ruime taken waarvan de periode voorbij is
  const dueToday = (t) => !t.done_at && t.due_date && (t.due_scope === "dag" ? t.due_date <= todayStr() : t.due_date < todayStr());
  const looseThisWeek = (t) => !t.done_at && t.due_scope !== "dag" && t.due_date && t.due_date >= todayStr() && t.due_date <= weekEnd();

  function whenLabel(t) {
    if (!t.due_date) return "";
    if (t.due_scope === "week") {
      const ws = weekStart(t.due_date);
      if (ws === weekStart()) return "deze week";
      if (ws === addDays(weekStart(), 7)) return "volgende week";
      const d = parseYmd(ws); return `week van ${d.getDate()} ${MONTHS[d.getMonth()]}`;
    }
    if (t.due_scope === "maand") {
      const d = parseYmd(t.due_date);
      return parseYmd(todayStr()).getMonth() === d.getMonth() ? "deze maand" : `in ${MONTHS_LONG[d.getMonth()]}`;
    }
    return fmtDay(t.due_date);
  }

  // Minimomenten die je in de app zelf doet: kort, en ook haalbaar met de kinderen in de buurt.
  const MINIS = [
    { key: "zucht", ico: "😮‍💨", t: "Diepe zucht", d: "1 min · 2x in, lang uit", daily: true, kind: "breath", total: 60,
      pattern: [["Adem in door je neus…", 2.5, 0.85], ["…en nog een klein beetje", 1.2, 1], ["Lang uitblazen door je mond", 6, 0.55]] },
    { key: "adem", ico: "🌬️", t: "Rustig ademen", d: "2 min · in en langzaam uit", daily: true, kind: "breath", total: 120,
      pattern: [["Adem in…", 4, 1], ["En rustig uit…", 6, 0.55]] },
    { key: "vierkant", ico: "🟦", t: "Vierkant ademen", d: "2 min · 4 tellen per kant", daily: true, kind: "breath", total: 120,
      pattern: [["Adem in… 2… 3… 4", 4, 1], ["Hou even vast", 4, 1], ["Adem uit… 2… 3… 4", 4, 0.55], ["Even leeg", 4, 0.55]] },
    { key: "ballon", ico: "🎈", t: "Ballon blazen", d: "1 min · samen met de kinderen", daily: true, kind: "breath", total: 60, balloon: true,
      intro: "Doe het samen: ruik aan een bloem, blaas een ballon op.",
      pattern: [["Ruik aan de bloem 🌸", 3, 0.5], ["Blaas de ballon op 🎈", 5, 1.05]] },
    { key: "zintuigen", ico: "👀", t: "5-4-3-2-1", d: "2 min · terug in het nu", daily: true, kind: "steps",
      steps: [["5", "Noem 5 dingen die je ziet"], ["4", "Voel 4 dingen: je voeten, je kleren, de stoel…"], ["3", "Luister naar 3 geluiden"], ["2", "Merk 2 geuren op"], ["1", "Eén ding dat je proeft, of één slok water"]] },
    { key: "schouders", ico: "🙆‍♀️", t: "Schouders los", d: "1 min · even ontspannen", daily: true, kind: "cues",
      cues: [["Trek je schouders op naar je oren… en adem in", 6], ["Laat ze zakken. Adem uit.", 6], ["Nog eens: schouders omhoog…", 6], ["…en laat los", 6], ["Draai je schouders rustig naar achteren", 10], ["Ontspan je kaak. Tong los van je gehemelte.", 10], ["Laat je handen zwaar worden", 10], ["Goed zo", 6]] },
    { key: "hart", ico: "🤍", t: "Hand op je hart", d: "1 min · even lief voor jezelf", daily: true, kind: "cues",
      cues: [["Leg een hand op je hart", 8], ["Voel hoe je hand warm wordt", 10], ["Dit is een drukke dag", 10], ["Ik doe wat ik kan", 10], ["En dat is genoeg", 12], ["Adem nog één keer rustig uit", 8]] },
    { key: "geluid", ico: "🌧️", t: "Rustgeluid", d: "3 min · zacht geruis, ogen dicht mag", daily: true, kind: "sound", total: 180 },
    { key: "goed", ico: "✨", t: "Eén goed ding", d: "1 min · wat lukte vandaag?", daily: true, kind: "write" },
    { key: "lezen", ico: "📖", t: "Even lezen", d: "10 min · één hoofdstuk", kind: "timer", min: 10, msg: "Pak je boek. Niets anders hoeft nu." },
    { key: "thee", ico: "🍵", t: "Thee in stilte", d: "5 min · zonder scherm", kind: "timer", min: 5, msg: "Warm kopje, telefoon weg. Gewoon zijn." },
  ];
  const DAILY = MINIS.filter((m) => m.daily);
  function miniOfDay(s = todayStr()) {
    const d = parseYmd(s); const doy = Math.floor((d - new Date(d.getFullYear(), 0, 0)) / 86400000);
    return DAILY[doy % DAILY.length];
  }
  const miniDoneToday = () => S.rest.some((r) => r.user_id === S.user.id && r.kind === "mini" && r.done_at && tzDayKey(new Date(r.done_at)) === todayStr());

  // ── Vandaag ────────────────────────────────────────────────────
  function upcomingMoment() {
    const now = new Date();
    return S.rest.filter((r) => r.user_id === S.user.id && r.kind === "week" && r.planned_at && !r.done_at && new Date(r.planned_at).getTime() + r.duration_min * 60000 > now.getTime() - 12 * 3600000)
      .sort((a, b) => (a.planned_at < b.planned_at ? -1 : 1))[0];
  }

  function viewVandaag() {
    const h = new Date().getHours();
    const greet = h < 12 ? "Goeiemorgen" : h < 18 ? "Goeiemiddag" : "Goeieavond";
    const dateLine = new Intl.DateTimeFormat("nl-BE", { weekday: "long", day: "numeric", month: "long" }).format(new Date());
    const t = todayStr();
    const todayTasks = openTasks().filter(dueToday).sort((a, b) => (a.due_date < b.due_date ? -1 : 1));
    const loose = openTasks().filter(looseThisWeek);
    const lateMine = openTasks().filter((x) => isLate(x) && isMine(x));

    let nudges = "";
    if (S.inbox.length) nudges += nudge(`Er ${S.inbox.length === 1 ? "ligt 1 briefje" : `liggen ${S.inbox.length} briefjes`} in je bakje om te sorteren.`, "Sorteren", "go:bakje");
    if (lateMine.length) nudges += nudge(`${lateMine.length === 1 ? "1 taak is" : `${lateMine.length} taken zijn`} over datum. Even herplannen of doorgeven?`, "Bekijken", "go:taken", "warn");
    const looks = S.worries.filter((w) => w.look_at && w.look_at <= t);
    if (looks.length) nudges += nudge(`Je wou vandaag even kijken naar ${looks.length === 1 ? "iets uit je piekerparking" : `${looks.length} dingen uit je piekerparking`}.`, "Bekijken", "go:rust", "lav");
    if (pushSupported() && !S.me.notify_enabled && store.get("push-nudge") !== "nee") nudges += nudge("Wil je 's ochtends een seintje op je gsm met je dag?", "Aanzetten", "settings", "lav");

    const evening = h >= 19 && !S.notes.some((n) => n.day === t);
    return `${top(`${greet}, ${esc(firstName(S.me))}`, dateLine)}
      ${nudges}
      ${evening ? `<button class="btn full lav" data-act="evening" style="margin:8px 0">${ICON.moon.replace("<svg", '<svg width="18" height="18" style="vertical-align:-3px;margin-right:6px"')}Dag afsluiten (3 minuten)</button>` : ""}
      ${agendaCard()}
      <section class="card"><h2>Vandaag te doen <span class="count">${todayTasks.length || ""}</span></h2>
        ${todayTasks.length ? `<ul class="list">${todayTasks.slice(0, 6).map(taskItem).join("")}</ul>
          ${todayTasks.length > 6 ? `<a class="small" href="#taken">en nog ${todayTasks.length - 6} →</a>` : ""}`
          : `<p class="empty">Niets dringends vandaag. Fijn.</p>`}
        ${loose.length ? `<p class="small muted" style="margin:10px 0 0">Ergens deze week nog: ${loose.slice(0, 3).map((x) => esc(x.title)).join(", ")}${loose.length > 3 ? ` en ${loose.length - 3} meer` : ""}. <a href="#taken">Bekijk</a></p>` : ""}
      </section>
      ${forYouCard(true)}`;
  }

  function nudge(html, btn, act, cls = "") {
    return `<div class="nudge ${cls}"><div class="txt">${html}</div><button class="btn small ghost" data-act="${act}">${btn}</button></div>`;
  }

  function agendaCard() {
    const t = todayStr(), tm = addDays(t, 1);
    let body;
    if (S.agendaState === "loading") body = `<p class="empty">Agenda laden…</p>`;
    else if (S.agendaState === "off") body = `<p class="empty small">De gezinsagenda is nog niet gekoppeld. Je kan wel al afspraken klaarzetten voor Google Agenda.</p>`;
    else if (S.agendaState === "notset") body = `<p class="empty small">De koppeling staat aan, maar het geheime agenda-adres is nog niet ingevuld in Supabase.</p>`;
    else if (S.agendaState === "error") body = `<p class="empty small">De agenda kon nu niet opgehaald worden. <button class="link" data-act="agenda-retry">Opnieuw</button></p>`;
    else {
      const day = (key, label) => {
        const evs = eventsOn(key);
        return `<div class="day-label">${label}</div>${evs.length ? evs.map(eventRow).join("") : `<p class="empty small">Geen afspraken.</p>`}`;
      };
      body = day(t, "Vandaag") + day(tm, "Morgen");
    }
    return `<section class="card"><h2>${ICON.cal.replace("<svg", '<svg width="20" height="20"')} Agenda
      <button class="btn small ghost" style="margin-left:auto" data-act="new-event">+ Afspraak</button></h2>${body}</section>`;
  }

  function eventRow(e) {
    const time = e.allDay ? "hele dag" : fmtTime(new Date(e.start));
    return `<div class="event"><div class="time">${time}</div><div class="what"><div class="title">${esc(e.title)}</div>
      ${e.location ? `<div class="small muted">${esc(e.location)}</div>` : ""}</div></div>`;
  }

  // ── Voor jou: minimoment van de dag + voorgesteld moment ───────
  const ACTIVITIES = [
    { ico: "📖", t: "Boek lezen", when: "avond" }, { ico: "🛁", t: "Bad nemen", when: "avond" },
    { ico: "🧘", t: "Yoga", when: "avond" }, { ico: "🧩", t: "Puzzelen", when: "avond" },
    { ico: "🚶", t: "Wandeling", when: "dag" },
  ];

  function forYouCard(onToday) {
    const mini = miniOfDay();
    const hideMini = store.get("mini-skip") === todayStr() || miniDoneToday();
    const up = upcomingMoment();
    let moment = "";
    if (up) {
      const dt = new Date(up.planned_at);
      moment = `<div class="foryou-moment"><div class="small muted">Jouw moment</div>
        <div style="font-weight:800;font-size:1.05rem">${esc(up.activity)}</div>
        <div class="small muted" style="margin-bottom:8px">${fmtDay(tzDayKey(dt))} om ${fmtTime(dt)} · ${up.duration_min} min</div>
        <div class="row"><button class="btn lav small" data-act="rest-done" data-id="${up.id}">Gedaan ✓</button>
        <button class="btn ghost small" data-act="rest-edit" data-id="${up.id}">Verschuiven</button>
        <button class="btn ghost small" data-act="rest-skip" data-id="${up.id}">Lukt niet</button></div></div>`;
    }
    const miniHtml = hideMini ? (miniDoneToday() ? `<p class="small" style="margin:0 0 4px">Je nam vandaag al een minimoment. 🌿</p>` : "") :
      `<div><div class="small muted">Minimoment van vandaag</div>
        <div style="font-weight:800">${mini.ico} ${mini.t} <span class="small muted" style="font-weight:600">· ${mini.d}</span></div>
        <div class="row" style="margin-top:8px"><button class="btn lav small" data-act="mini:${mini.key}">Nu doen</button>
        <button class="link small" data-act="mini-other">Iets anders</button>
        <button class="link small" data-act="mini-skip">Niet vandaag</button></div></div>`;
    return `<section class="card soft-lav"><h2>Voor jou${onToday ? "" : ""}</h2>
      ${miniHtml}${miniHtml && moment ? '<hr class="soft">' : ""}${moment}
      ${onToday ? "" : `<p class="small muted" style="margin:12px 0 0">Je hoeft niet eerst alles af te hebben. Een moment voor jezelf hoort er gewoon bij. <button class="link small" data-act="plan-rest">Toch iets langers plannen</button></p>`}</section>`;
  }

  // ── Taken ──────────────────────────────────────────────────────
  function whoHtml(t) {
    if (t.together) {
      return `<span class="who">${S.members.map((m) => `<span class="dot" style="background:${esc(m.color)}"></span>`).join("")}samen</span>`;
    }
    if (!t.assignee) return `<span class="muted">nog niemand</span> <button class="btn small ghost" style="min-height:28px;padding:2px 10px" data-act="take" data-id="${t.id}">Neem ik</button>`;
    const m = memberById(t.assignee);
    return `<span class="who"><span class="dot" style="background:${esc(m?.color || "#999")}"></span>${t.assignee === S.user.id ? "ik" : esc(firstName(m) || "?")}</span>`;
  }

  function taskItem(t) {
    const meta = [];
    if (t.due_date) meta.push(`<span class="badge ${isLate(t) ? "late" : t.due_scope !== "dag" ? "loose" : ""}">${whenLabel(t)}</span>`);
    if (t.size === "groot") meta.push(`<span class="badge groot">groot</span>`);
    if (t.photo_path) meta.push("📎");
    if (!t.done_at) meta.push(whoHtml(t));
    else { const by = memberById(t.done_by); meta.push(`<span class="muted">gedaan${by ? " door " + (t.done_by === S.user.id ? "mij" : esc(firstName(by))) : ""}</span>`); }
    return `<li class="item ${t.done_at ? "done" : ""}">
      <button class="check ${t.done_at ? "on" : ""}" data-act="toggle-task" data-id="${t.id}" aria-label="Afvinken"></button>
      <div class="main tap" data-act="edit-task" data-id="${t.id}"><div class="title">${esc(t.title)}</div><div class="meta">${meta.join("")}</div></div></li>`;
  }

  function viewTaken() {
    const openShop = S.shopping.filter((x) => !x.done).length;
    const seg = `<div class="seg"><button class="${S.takenTab === "taken" ? "on" : ""}" data-act="tab:taken">Taken</button>
      <button class="${S.takenTab === "boodschappen" ? "on" : ""}" data-act="tab:boodschappen">Boodschappen${openShop ? ` (${openShop})` : ""}</button></div>`;
    return top(S.takenTab === "taken" ? "Taken" : "Boodschappen", S.takenTab === "taken" ? "Groot en klein, zichtbaar voor jullie allebei." : "Gegroepeerd per afdeling in de winkel.") + seg +
      (S.takenTab === "taken" ? tasksBody() : shoppingBody());
  }

  function tasksBody() {
    const f = S.takenFilter;
    const chips = [["alles", "Alles"], ["mij", "Van mij"], ...others().map((m) => ["u:" + m.user_id, "Van " + esc(firstName(m))]), ["samen", "Samen"], ["niemand", "Nog niemand"]]
      .map(([k, l]) => `<button class="chip ${f === k ? "on" : ""}" data-act="filter:${k}">${l}</button>`).join("");
    const pass = (t) => f === "alles" || (f === "mij" && (t.assignee === S.user.id || t.together)) || (f === "samen" && t.together) ||
      (f === "niemand" && !t.assignee && !t.together) || (f.startsWith("u:") && (t.assignee === f.slice(2) || t.together));
    const open = openTasks().filter(pass);
    const t = todayStr(), wEnd = weekEnd(), mEnd = monthEnd();
    const used = new Set();
    const take = (fn) => open.filter((x) => !used.has(x.id) && fn(x)).map((x) => { used.add(x.id); return x; });
    const groups = [
      ["Over datum", take((x) => isLate(x))],
      ["Vandaag", take((x) => x.due_scope === "dag" && x.due_date === t)],
      ["Deze week", take((x) => x.due_date && x.due_date <= wEnd)],
      ["Volgende week", take((x) => x.due_date && x.due_date <= addDays(wEnd, 7) && x.due_scope !== "maand")],
      ["Deze maand", take((x) => x.due_date && x.due_date <= mEnd)],
      ["Later", take((x) => x.due_date)],
      ["Zonder datum", take(() => true)],
    ].filter(([, l]) => l.length);
    const sortKey = (x) => `${x.due_date || "9999"}-${x.due_scope === "dag" ? 0 : 1}`;
    groups.forEach(([, l]) => l.sort((a, b) => (sortKey(a) < sortKey(b) ? -1 : sortKey(a) > sortKey(b) ? 1 : 0)));
    const done = S.tasks.filter((x) => x.done_at && pass(x)).sort((a, b) => (a.done_at < b.done_at ? 1 : -1));

    return `<form class="quick-add" data-form="quick-task" style="margin-top:12px"><input class="input" name="title" placeholder="Nieuwe taak…" autocomplete="off"><button class="btn">Voeg toe</button></form>
      <div class="chips" style="margin-top:12px">${chips}</div>
      ${groups.length ? groups.map(([title, list]) => `<div class="section-title">${title}</div><section class="card" style="margin-top:4px"><ul class="list">${list.map(taskItem).join("")}</ul></section>`).join("")
        : `<section class="card"><p class="empty">Geen open taken hier. 🌿</p></section>`}
      ${done.length ? `<button class="link" data-act="toggle-done">${S.showDone ? "Verberg" : "Toon"} wat deze week gedaan is (${done.length})</button>
        ${S.showDone ? `<section class="card"><ul class="list">${done.map(taskItem).join("")}</ul></section>` : ""}` : ""}`;
  }

  // ── Boodschappen ───────────────────────────────────────────────
  const SECTIONS = [
    ["Baby & kids", ["luier", "pamper", "billendoek", "doekjes", "babyvoeding", "fruitpap", "flesvoeding", "papfles"]],
    ["Diepvries", ["diepvries", "ijs", "frieten", "pizza", "vissticks", "ijsblok"]],
    ["Drogisterij", ["tandpasta", "shampoo", "zeep", "douchegel", "deo", "wattenstaaf", "pleister", "zonnecrème", "tandenborstel", "scheer", "maandverband", "tampon", "paracetamol", "crème", "creme", "zalf"]],
    ["Huishouden", ["wc-papier", "toiletpapier", "wc papier", "keukenrol", "afwas", "vaatwas", "wasmiddel", "wasverzachter", "vuilniszak", "aluminiumfolie", "huishoudfolie", "batterij", "spons", "schoonmaak", "allesreiniger", "lamp", "kaars"]],
    ["Groenten & fruit", ["appel", "peer", "peren", "banaan", "bananen", "tomaat", "tomaten", "sla", "komkommer", "wortel", "paprika", "ui", "look", "aardappel", "prei", "courgette", "broccoli", "brocoli", "spinazie", "champignon", "citroen", "druif", "druiven", "aardbei", "mandarijn", "appelsien", "sinaas", "fruit", "groente", "avocado", "kiwi", "bloemkool", "witloof", "boon", "bonen", "erwt", "pompoen", "selder", "radijs", "framboos", "bes", "meloen", "watermeloen", "rode biet", "spruit", "kool", "veldsla", "rucola", "gember", "peterselie", "basilicum"]],
    ["Brood & ontbijt", ["brood", "pistolet", "croissant", "beschuit", "cornflakes", "granola", "muesli", "choco", "confituur", "speculoos", "koek", "cracker", "toast", "havermout", "pannenkoek", "wafel", "ontbijt"]],
    ["Zuivel & eieren", ["melk", "yoghurt", "kaas", "boter", "room", "ei", "eieren", "pudding", "mozzarella", "feta", "skyr", "platte kaas", "mascarpone", "parmezaan"]],
    ["Vlees, vis & veggie", ["kip", "gehakt", "vlees", "worst", "ham", "hesp", "spek", "vis", "zalm", "tonijn", "kabeljauw", "burger", "balletjes", "tofu", "tempeh", "filet", "salami", "scampi", "garnaal", "kalkoen", "veggie", "quorn"]],
    ["Droge voeding", ["pasta", "spaghetti", "macaroni", "rijst", "meel", "bloem", "suiker", "zout", "peper", "olie", "azijn", "saus", "soep", "bouillon", "kruiden", "blik", "noten", "rozijn", "couscous", "linzen", "kikkererwt", "tomatenpuree", "passata", "ketchup", "mayo", "mosterd", "honing", "thee", "koffie", "chips", "tortilla", "wraps", "nootjes"]],
    ["Dranken", ["water", "spuitwater", "sap", "limonade", "bier", "wijn", "cola", "frisdrank", "siroop"]],
    ["Overige", []],
  ];
  const SECTION_ICON = { "Baby & kids": "🍼", "Diepvries": "🧊", "Drogisterij": "🧴", "Huishouden": "🧽", "Groenten & fruit": "🥕", "Brood & ontbijt": "🥖", "Zuivel & eieren": "🧀", "Vlees, vis & veggie": "🍗", "Droge voeding": "🥫", "Dranken": "🧃", "Overige": "🛒" };
  const SECTION_ORDER = ["Groenten & fruit", "Brood & ontbijt", "Zuivel & eieren", "Vlees, vis & veggie", "Droge voeding", "Diepvries", "Dranken", "Baby & kids", "Drogisterij", "Huishouden", "Overige"];

  function guessSection(name) {
    const n = " " + name.toLowerCase() + " ";
    for (const [sec, kws] of SECTIONS) for (const kw of kws) if (n.includes(" " + kw)) return sec;
    return "Overige";
  }

  function shoppingBody() {
    const groups = SECTION_ORDER.map((sec) => [sec, S.shopping.filter((x) => x.section === sec)]).filter(([, l]) => l.length);
    const doneCount = S.shopping.filter((x) => x.done).length;
    return `<form class="quick-add" data-form="quick-shop" style="margin-top:12px"><input class="input" name="name" placeholder="Bv. melk, appels, luiers" autocomplete="off"><button class="btn">Voeg toe</button></form>
      <p class="small muted" style="margin:6px 4px 0">Meerdere tegelijk? Scheid met een komma.</p>
      ${groups.length ? groups.map(([sec, list]) => `<div class="section-title">${SECTION_ICON[sec]} ${esc(sec)}</div><section class="card" style="margin-top:4px"><ul class="list">
        ${list.sort((a, b) => a.done - b.done).map((x) => `<li class="item ${x.done ? "done" : ""}">
          <button class="check ${x.done ? "on" : ""}" data-act="toggle-shop" data-id="${x.id}" aria-label="Afvinken"></button>
          <div class="main tap" data-act="toggle-shop" data-id="${x.id}"><div class="title">${esc(x.name)}</div></div>
          <button class="icon-btn" style="width:34px;height:34px;font-size:1.1rem" data-act="shop-section" data-id="${x.id}" aria-label="Afdeling wijzigen">⋯</button></li>`).join("")}
        </ul></section>`).join("") : `<section class="card"><p class="empty">De lijst is leeg.</p></section>`}
      ${doneCount ? `<div class="row end" style="margin-top:8px"><button class="btn ghost small" data-act="clear-shop">Afgevinkte wissen (${doneCount})</button></div>` : ""}`;
  }

  // ── Bakje ──────────────────────────────────────────────────────
  function viewBakje() {
    return `${top("Bakje", "Alles wat uit je hoofd moest. Sorteer wanneer het past.")}
      <button class="btn full" data-act="dump" style="margin:6px 0 4px">${ICON.plus.replace("<svg", '<svg width="18" height="18" style="vertical-align:-3px;margin-right:6px"')}Iets kwijt? Dump het hier</button>
      ${S.inbox.length ? `<section class="card"><ul class="list">${S.inbox.map(inboxItem).join("")}</ul></section>`
        : `<section class="card soft-sage"><p class="empty" style="color:var(--sage-dark)">Je bakje is leeg. Je hoofd hopelijk ook een beetje. 🌿</p></section>`}`;
  }

  function inboxItem(x) {
    const by = memberById(x.created_by);
    const when = fmtDay(ymd(new Date(x.created_at)));
    return `<li class="item">
      ${x.photo_path ? `<img class="thumb" data-photo="${esc(x.photo_path)}" data-act="view-photo" alt="foto">` : ""}
      <div class="main"><div class="title">${esc(x.text || "(foto)")}</div>
        <div class="meta">${when}${by && x.created_by !== S.user.id ? " · van " + esc(firstName(by)) : ""}</div>
        <div class="sort-btns">
          <button class="btn small" data-act="sort-task" data-id="${x.id}">Taak</button>
          <button class="btn small ghost" data-act="sort-shop" data-id="${x.id}">Boodschap</button>
          <button class="btn small ghost" data-act="sort-event" data-id="${x.id}">Afspraak</button>
          ${x.created_by === S.user.id ? `<button class="btn small ghost" data-act="sort-worry" data-id="${x.id}">Pieker</button>` : ""}
          <button class="btn small ghost" data-act="sort-drop" data-id="${x.id}">Laat los</button>
        </div></div></li>`;
  }

  // ── Rust ───────────────────────────────────────────────────────
  const tile = (m) => `<button class="rest-tile" data-act="mini:${m.key}"><div class="ico">${m.ico}</div><div class="t">${m.t}</div><div class="d">${m.d}</div></button>`;
  function viewRust() {
    const ws = weekStart(), we = addDays(ws, 7);
    const inWeek = (r) => { const k = tzDayKey(new Date(r.done_at || r.planned_at || r.created_at)); return k >= ws && k < we; };
    const myMinis = S.rest.filter((r) => r.user_id === S.user.id && r.kind === "mini" && r.done_at && inWeek(r));
    const weekDone = S.rest.filter((r) => r.user_id === S.user.id && r.kind === "week" && r.done_at && inWeek(r));
    const partnerMoments = S.rest.filter((r) => r.user_id !== S.user.id && r.kind === "week" && r.planned_at && !r.done_at && inWeek(r));
    const partnerLine = partnerMoments.length ? `<p class="small muted" style="margin:0 4px">${partnerMoments.map((r) => `${esc(firstName(memberById(r.user_id)))} plande: ${esc(r.activity)} (${fmtDay(tzDayKey(new Date(r.planned_at)))})`).join("<br>")}</p>` : "";

    const total = myMinis.length + weekDone.length;
    const summary = total === 0 ? "Deze week nog niets. Dat is oké, er komt altijd een volgende kleine kans."
      : `Deze week: ${weekDone.length ? `${weekDone.length} moment${weekDone.length > 1 ? "en" : ""} voor jezelf` : ""}${weekDone.length && myMinis.length ? " en " : ""}${myMinis.length ? `${myMinis.length} minimoment${myMinis.length > 1 ? "en" : ""}` : ""}. Elk moment telt.`;
    const goods = S.notes.filter((n) => n.good && n.day >= ws);

    return `${top("Rust", "Kleine en grote momenten voor jezelf. Zonder moeten.")}
      ${forYouCard(false)}
      ${partnerLine}
      <div class="section-title">Hier en nu · 1 tot 3 minuten</div>
      <div class="rest-grid">${DAILY.map(tile).join("")}</div>
      <div class="section-title">Als er even tijd is</div>
      <div class="rest-grid">${MINIS.filter((m) => !m.daily).map((m) => `<button class="rest-tile" data-act="mini:${m.key}"><div class="ico">${m.ico}</div><div class="t">${m.t}</div><div class="d">${m.d}</div></button>`).join("")}</div>
      <section class="card soft-sage" style="margin-top:16px"><p style="margin:0">${summary}</p>
        ${goods.length ? `<p class="small" style="margin:10px 0 0"><b>Wat lukte deze week:</b><br>${goods.map((n) => `· ${esc(n.good)}`).join("<br>")}</p>` : ""}</section>
      ${worryCard()}
      <button class="btn ghost full" data-act="evening" style="margin-top:4px">${ICON.moon.replace("<svg", '<svg width="18" height="18" style="vertical-align:-3px;margin-right:6px"')}Avondafsluiting (3 minuten)</button>`;
  }

  // ── Piekerparking (privé) ──────────────────────────────────────
  function worryCard() {
    const t = todayStr();
    const list = [...S.worries].sort((a, b) => ((a.look_at || "9") < (b.look_at || "9") ? -1 : 1));
    return `<section class="card"><h2>🅿️ Piekerparking <span class="count">alleen jij ziet dit</span></h2>
      <p class="small muted" style="margin:0 0 10px">Zet hier wat blijft malen. Het staat veilig geparkeerd, dus je hoofd mag het even loslaten.</p>
      <form class="quick-add" data-form="quick-worry"><input class="input" name="text" placeholder="Wat maalt er?" autocomplete="off"><button class="btn lav">Parkeer</button></form>
      ${list.length ? `<ul class="list" style="margin-top:8px">${list.map((w) => `<li class="item"><div class="main">
        <div class="title" style="font-weight:600">${esc(w.text)}</div>
        <div class="meta">${w.look_at ? `<span class="badge ${w.look_at <= t ? "late" : ""}">${w.look_at <= t ? "nu even naar kijken" : "kijken: " + fmtDay(w.look_at)}</span>` : `<span class="muted">geparkeerd</span>`}</div>
        <div class="sort-btns"><button class="btn small ghost" data-act="worry-done" data-id="${w.id}">Losgelaten</button>
          <button class="btn small ghost" data-act="worry-task" data-id="${w.id}">Maak er een taak van</button>
          <button class="btn small ghost" data-act="worry-later" data-id="${w.id}">Later bekijken</button></div></div></li>`).join("")}</ul>`
        : `<p class="empty small" style="margin-top:8px">Niets geparkeerd.</p>`}</section>`;
  }

  // ── Sheets (onderbladen) ───────────────────────────────────────
  function openSheet(html, onMount) {
    overlay.innerHTML = `<div class="backdrop" data-close="1"><div class="sheet" role="dialog" aria-modal="true"><div class="grab"></div>${html}</div></div>`;
    const bd = overlay.firstElementChild;
    bd.addEventListener("click", (e) => { if (e.target === bd) closeSheet(); });
    onMount && onMount(bd.querySelector(".sheet"));
    hydratePhotos(overlay);
  }
  function closeSheet() { stopRecognition(); overlay.innerHTML = ""; if (S.pendingRender) render(); }

  // "Vandaag niet vergeten" — één keer per dag, bij het eerste openen
  function maybeDailySheet() {
    if (!S.me || store.get("daily") === todayStr() || overlay.innerHTML) return;
    const t = todayStr();
    const evs = S.agendaState === "ok" ? eventsOn(t) : [];
    const mine = openTasks().filter((x) => dueToday(x) && isMine(x));
    const loose = openTasks().filter((x) => looseThisWeek(x) && isMine(x));
    const endingSoon = parseYmd(t).getDay() >= 4 || parseYmd(t).getDay() === 0 ? loose.filter((x) => x.due_date <= weekEnd()) : [];
    const looks = S.worries.filter((w) => w.look_at && w.look_at <= t);
    if (!evs.length && !mine.length && !endingSoon.length && !S.inbox.length && !looks.length) { store.set("daily", t); return; }
    const mini = miniOfDay();
    const li = (txt) => `<li style="margin:6px 0">${txt}</li>`;
    openSheet(`<h3>Vandaag niet vergeten</h3>
      <p class="small muted" style="margin:0 0 6px">${new Intl.DateTimeFormat("nl-BE", { weekday: "long", day: "numeric", month: "long" }).format(new Date())}</p>
      ${evs.length ? `<div class="day-label">Afspraken</div><ul style="padding-left:18px;margin:4px 0">${evs.map((e) => li(`<b>${e.allDay ? "hele dag" : fmtTime(new Date(e.start))}</b> ${esc(e.title)}`)).join("")}</ul>` : ""}
      ${mine.length ? `<div class="day-label">Te doen</div><ul style="padding-left:18px;margin:4px 0">${mine.map((x) => li(`${esc(x.title)}${x.together ? " <span class='muted small'>(samen)</span>" : ""}${isLate(x) ? " <span class='badge late'>over datum</span>" : ""}`)).join("")}</ul>` : ""}
      ${endingSoon.length ? `<div class="day-label">Nog deze week</div><ul style="padding-left:18px;margin:4px 0">${endingSoon.map((x) => li(esc(x.title))).join("")}</ul>` : ""}
      ${looks.length ? `<p class="small" style="margin:10px 0 0">🅿️ Je wou vandaag even kijken naar ${looks.length === 1 ? "iets" : looks.length + " dingen"} uit je piekerparking.</p>` : ""}
      ${S.inbox.length ? `<p class="small" style="margin:10px 0 0">📥 ${S.inbox.length} ${S.inbox.length === 1 ? "briefje" : "briefjes"} in je bakje.</p>` : ""}
      <p class="small" style="margin:10px 0 0">🌿 Minimoment van vandaag: <b>${mini.ico} ${mini.t}</b></p>
      <button class="btn full" id="daily-ok" style="margin-top:16px">Oké, gezien</button>`, (sh) => {
      sh.querySelector("#daily-ok").addEventListener("click", closeSheet);
    });
    store.set("daily", t);
  }

  // Dump
  let recog = null;
  function stopRecognition() { try { recog && recog.stop(); } catch (_) { /* */ } recog = null; }

  function openDump() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    let photoBlob = null, asWorry = false;
    openSheet(`<h3>Hoofd leegmaken</h3>
      <p class="small muted" style="margin:0 0 10px">Schrijf, spreek in of fotografeer. Elke regel wordt een apart briefje in je bakje.</p>
      <textarea class="input" id="dump-text" placeholder="Turnzak wassen&#10;Cadeau voor feestje zaterdag&#10;Oma vragen voor woensdag…"></textarea>
      <div class="media-btns">
        ${SR ? `<button class="btn ghost" id="dump-mic" type="button">${ICON.mic} Inspreken</button>` : ""}
        <button class="btn ghost" id="dump-cam" type="button">${ICON.camera} Foto</button>
        <input type="file" id="dump-file" accept="image/*" capture="environment" hidden>
      </div>
      ${SR ? "" : `<p class="small muted">Tip: gebruik het microfoontje van je toetsenbord om in te spreken.</p>`}
      <div class="chips" style="margin-top:10px"><button type="button" class="chip lav" id="dump-worry">🅿️ Het is een pieker (alleen voor mij)</button></div>
      <div id="dump-preview"></div>
      <button class="btn full" id="dump-save" style="margin-top:14px">In mijn bakje</button>`, (sheet) => {
      const ta = sheet.querySelector("#dump-text");
      setTimeout(() => ta.focus(), 120);
      const mic = sheet.querySelector("#dump-mic");
      if (mic) mic.addEventListener("click", () => {
        if (recog) { stopRecognition(); mic.classList.remove("rec"); mic.innerHTML = `${ICON.mic} Inspreken`; return; }
        recog = new SR(); recog.lang = "nl-BE"; recog.continuous = true; recog.interimResults = true;
        const base = ta.value ? ta.value.replace(/\s*$/, "") + "\n" : "";
        let finals = "";
        recog.onresult = (ev) => {
          let interim = "";
          for (let i = ev.resultIndex; i < ev.results.length; i++) {
            const r = ev.results[i];
            if (r.isFinal) finals += (finals ? "\n" : "") + r[0].transcript.trim();
            else interim += r[0].transcript;
          }
          ta.value = base + finals + (interim ? (finals ? "\n" : "") + interim : "");
        };
        recog.onend = () => { mic.classList.remove("rec"); mic.innerHTML = `${ICON.mic} Inspreken`; recog = null; };
        recog.onerror = () => toast("Inspreken lukte niet. Probeer het microfoontje van je toetsenbord.");
        recog.start(); mic.classList.add("rec"); mic.innerHTML = `${ICON.mic} Stop`;
      });
      const wbtn = sheet.querySelector("#dump-worry"), save = sheet.querySelector("#dump-save");
      wbtn.addEventListener("click", () => { asWorry = !asWorry; wbtn.classList.toggle("on", asWorry); save.textContent = asWorry ? "Parkeer het" : "In mijn bakje"; sheet.querySelector("#dump-cam").disabled = asWorry; });
      const file = sheet.querySelector("#dump-file");
      sheet.querySelector("#dump-cam").addEventListener("click", () => file.click());
      file.addEventListener("change", async () => {
        const f = file.files[0]; if (!f) return;
        photoBlob = await compressImage(f);
        const url = URL.createObjectURL(photoBlob);
        sheet.querySelector("#dump-preview").innerHTML = `<img class="photo-big" src="${url}" alt="foto">`;
      });
      save.addEventListener("click", async (e) => {
        stopRecognition();
        const lines = ta.value.split("\n").map((l) => l.trim()).filter(Boolean);
        if (asWorry) {
          if (!lines.length) { closeSheet(); return; }
          await sb.from("worries").insert(lines.map((text) => ({ text })));
          closeSheet(); await reloadNow("worries"); render();
          return toast("Geparkeerd. Je hoeft het nu niet meer vast te houden.");
        }
        if (!lines.length && !photoBlob) { closeSheet(); return; }
        e.target.disabled = true; e.target.textContent = "Bewaren…";
        try {
          let photo_path = null;
          if (photoBlob) photo_path = await uploadPhoto(photoBlob);
          const rows = lines.length ? lines.map((text, i) => ({ text, photo_path: i === 0 ? photo_path : null })) : [{ text: null, photo_path }];
          const { error } = await sb.from("inbox_items").insert(rows);
          if (error) throw error;
          closeSheet();
          await reloadNow("inbox_items"); render();
          toast(rows.length === 1 ? "In je bakje. Je mag het even loslaten." : `${rows.length} briefjes in je bakje. Even loslaten.`);
        } catch (err) { e.target.disabled = false; e.target.textContent = "In mijn bakje"; toast("Bewaren lukte niet: " + (err.message || err)); }
      });
    });
  }

  async function compressImage(file) {
    try {
      const img = await createImageBitmap(file);
      const max = 1600, scale = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      return await new Promise((res) => c.toBlob((b) => res(b || file), "image/jpeg", 0.82));
    } catch (_) { return file; }
  }
  async function uploadPhoto(blob) {
    const path = `${S.household.id}/${crypto.randomUUID()}.jpg`;
    const { error } = await sb.storage.from("dump").upload(path, blob, { contentType: "image/jpeg", upsert: false });
    if (error) throw error;
    return path;
  }
  async function hydratePhotos(scope) {
    for (const img of scope.querySelectorAll("img[data-photo]")) {
      const p = img.dataset.photo;
      if (!S.photoUrls[p]) {
        const { data } = await sb.storage.from("dump").createSignedUrl(p, 3600);
        if (data) S.photoUrls[p] = data.signedUrl;
      }
      if (S.photoUrls[p] && img.isConnected) img.src = S.photoUrls[p];
    }
  }

  // Taak bewerken
  function openTask(task, fromInbox, fromWorry) {
    const isNew = !task.id;
    const t = { title: "", notes: "", size: "klein", due_date: null, due_scope: "dag", assignee: null, together: false, photo_path: null, ...task };
    const tday = todayStr();
    const nextWeekEnd = addDays(weekEnd(), 7);
    const nextMonthEnd = monthEnd(addDays(monthEnd(), 1));
    const whenChips = [
      ["geen", "Geen", null, "dag"], ["vandaag", "Vandaag", tday, "dag"], ["morgen", "Morgen", addDays(tday, 1), "dag"],
      ["weekend", "Weekend", nextSaturday(), "dag"], ["week", "Ergens deze week", weekEnd(), "week"],
      ["volgweek", "Volgende week", nextWeekEnd, "week"], ["maand", "Deze maand", monthEnd(), "maand"], ["volgmaand", "Volgende maand", nextMonthEnd, "maand"],
    ];
    const curKey = () => (whenChips.find(([, , d, sc]) => (d || null) === (t.due_date || null) && (d === null || sc === t.due_scope)) || [""])[0];
    const whoKey = () => (t.together ? "__samen" : t.assignee || "");
    const who = [...S.members.map((m) => [m.user_id, m.user_id === S.user.id ? "Ik" : firstName(m)]), ["__samen", "Samen"], ["", "Nog niemand"]];
    openSheet(`<h3>${isNew ? "Nieuwe taak" : "Taak"}</h3>
      <label class="lbl" for="t-title">Wat?</label><input class="input" id="t-title" value="${esc(t.title)}" autocomplete="off">
      <label class="lbl">Wanneer?</label>
      <div class="chips" id="t-dates">${whenChips.map(([k, l]) => `<button type="button" class="chip ${curKey() === k ? "on" : ""}" data-v="${k}">${l}</button>`).join("")}</div>
      <div class="row" style="margin-top:8px"><span class="small muted">Of een vaste dag:</span><input class="input" type="date" id="t-date" value="${t.due_scope === "dag" && t.due_date ? t.due_date : ""}" style="max-width:190px"></div>
      <label class="lbl">Wie?</label>
      <div class="chips" id="t-who">${who.map(([v, l]) => `<button type="button" class="chip ${whoKey() === v ? "on" : ""}" data-v="${v}">${esc(l)}</button>`).join("")}</div>
      <label class="lbl">Grootte</label>
      <div class="chips" id="t-size"><button type="button" class="chip ${t.size === "klein" ? "on" : ""}" data-v="klein">Klein (even snel)</button><button type="button" class="chip lav ${t.size === "groot" ? "on" : ""}" data-v="groot">Groot (vraagt tijd)</button></div>
      <label class="lbl" for="t-notes">Notitie</label><textarea class="input" id="t-notes" style="min-height:80px">${esc(t.notes || "")}</textarea>
      ${t.photo_path ? `<img class="photo-big" data-photo="${esc(t.photo_path)}" alt="foto">` : ""}
      <div class="row" style="margin-top:16px">
        <button class="btn" id="t-save" style="flex:1">Bewaar</button>
        ${!isNew ? `<button class="btn ghost" id="t-del">Verwijder</button>` : ""}
      </div>`, (sh) => {
      const pick = (id, cb) => sh.querySelector(id).addEventListener("click", (e) => {
        const b = e.target.closest(".chip"); if (!b) return;
        sh.querySelectorAll(id + " .chip").forEach((c) => c.classList.toggle("on", c === b)); cb(b.dataset.v);
      });
      pick("#t-dates", (k) => { const c = whenChips.find((x) => x[0] === k); t.due_date = c[2]; t.due_scope = c[3]; sh.querySelector("#t-date").value = t.due_scope === "dag" && t.due_date ? t.due_date : ""; });
      sh.querySelector("#t-date").addEventListener("change", (e) => { t.due_date = e.target.value || null; t.due_scope = "dag"; sh.querySelectorAll("#t-dates .chip").forEach((c) => c.classList.toggle("on", c.dataset.v === curKey())); });
      pick("#t-who", (v) => { t.together = v === "__samen"; t.assignee = t.together || !v ? null : v; });
      pick("#t-size", (v) => { t.size = v; });
      if (isNew) setTimeout(() => sh.querySelector("#t-title").focus(), 120);
      sh.querySelector("#t-save").addEventListener("click", async (e) => {
        const title = sh.querySelector("#t-title").value.trim();
        if (!title) { sh.querySelector("#t-title").focus(); return; }
        e.target.disabled = true;
        const row = { title, notes: sh.querySelector("#t-notes").value.trim() || null, size: t.size, due_date: t.due_date, due_scope: t.due_date ? t.due_scope : "dag", assignee: t.assignee, together: t.together, photo_path: t.photo_path };
        const res = isNew ? await sb.from("tasks").insert(row) : await sb.from("tasks").update(row).eq("id", t.id);
        if (res.error) { e.target.disabled = false; return toast("Bewaren lukte niet."); }
        if (fromInbox) await sb.from("inbox_items").delete().eq("id", fromInbox.id);
        if (fromWorry) await sb.from("worries").update({ resolved_at: new Date().toISOString() }).eq("id", fromWorry.id);
        closeSheet(); await Promise.all([reloadNow("tasks"), reloadNow("inbox_items"), reloadNow("worries")]); render();
        toast(isNew ? (t.together ? "Taak voor jullie samen." : t.assignee && t.assignee !== S.user.id ? `Doorgegeven aan ${firstName(memberById(t.assignee))}.` : "Taak bewaard.") : "Bewaard.");
      });
      const del = sh.querySelector("#t-del");
      if (del) del.addEventListener("click", async () => {
        const copy = { ...S.tasks.find((x) => x.id === t.id) };
        await sb.from("tasks").delete().eq("id", t.id);
        closeSheet(); await reloadNow("tasks"); render();
        toast("Taak verwijderd.", "Ongedaan maken", async () => {
          const { id, household_id, ...rest } = copy; await sb.from("tasks").insert({ id, ...rest }); await reloadNow("tasks"); render();
        });
      });
    });
  }

  // Afspraak klaarzetten voor Google Agenda
  function gcalLink({ title, details, date, start, end, allDay }) {
    const d = date.replace(/-/g, "");
    let dates;
    if (allDay) dates = `${d}/${addDays(date, 1).replace(/-/g, "")}`;
    else {
      let e = end;
      if (!e || e <= start) { const [h, m] = start.split(":").map(Number); e = `${pad(Math.min(23, h + 1))}:${pad(m)}`; }
      dates = `${d}T${start.replace(":", "")}00/${d}T${e.replace(":", "")}00`;
    }
    const p = new URLSearchParams({ action: "TEMPLATE", text: title, dates, ctz: TZ });
    if (details) p.set("details", details);
    return "https://calendar.google.com/calendar/render?" + p.toString();
  }

  function openEvent(prefill = {}, fromInbox) {
    const ev = { title: "", date: todayStr(), start: "09:00", end: "10:00", allDay: false, details: "", ...prefill };
    openSheet(`<h3>Afspraak klaarzetten</h3>
      <p class="small muted" style="margin:0 0 6px">De app opent Google Agenda met alles ingevuld. Kies daar de <b>gezinsagenda</b> en tik zelf op <b>Opslaan</b>. Zonder jouw tik verandert er niets.</p>
      <label class="lbl" for="e-title">Wat?</label><input class="input" id="e-title" value="${esc(ev.title)}" autocomplete="off">
      <label class="lbl" for="e-date">Welke dag?</label><input class="input" type="date" id="e-date" value="${ev.date}">
      <div class="chips" style="margin-top:10px"><button type="button" class="chip ${ev.allDay ? "on" : ""}" id="e-allday">Hele dag</button></div>
      <div class="row" id="e-times" ${ev.allDay ? "hidden" : ""} style="margin-top:4px">
        <div style="flex:1"><label class="lbl" for="e-start">Van</label><input class="input" type="time" id="e-start" value="${ev.start}"></div>
        <div style="flex:1"><label class="lbl" for="e-end">Tot</label><input class="input" type="time" id="e-end" value="${ev.end}"></div>
      </div>
      <label class="lbl" for="e-details">Extra info</label><textarea class="input" id="e-details" style="min-height:70px">${esc(ev.details)}</textarea>
      <button class="btn full" id="e-open" style="margin-top:16px">Openen in Google Agenda</button>`, (sh) => {
      const ad = sh.querySelector("#e-allday");
      ad.addEventListener("click", () => { ev.allDay = !ev.allDay; ad.classList.toggle("on", ev.allDay); sh.querySelector("#e-times").hidden = ev.allDay; });
      setTimeout(() => sh.querySelector("#e-title").focus(), 120);
      sh.querySelector("#e-open").addEventListener("click", async () => {
        const title = sh.querySelector("#e-title").value.trim() || "Afspraak";
        const url = gcalLink({ title, details: sh.querySelector("#e-details").value.trim(), date: sh.querySelector("#e-date").value || todayStr(), start: sh.querySelector("#e-start").value || "09:00", end: sh.querySelector("#e-end").value, allDay: ev.allDay });
        window.open(url, "_blank", "noopener");
        if (fromInbox) { await sb.from("inbox_items").delete().eq("id", fromInbox.id); await reloadNow("inbox_items"); }
        closeSheet(); render();
        toast("Vergeet niet in Google Agenda op Opslaan te tikken.");
        setTimeout(loadAgenda, 20000);
      });
    });
  }

  // Rustmoment zelf kiezen of verschuiven (geen blokkering in de agenda)
  function openPlanRest(existing, prefill) {
    const now = new Date();
    const p = existing
      ? { activity: existing.activity, day: tzDayKey(new Date(existing.planned_at)), time: fmtTime(new Date(existing.planned_at)), dur: existing.duration_min }
      : { activity: prefill?.activity || "📖 Boek lezen", day: prefill?.day || todayStr(), time: prefill?.time || (now.getHours() >= 20 ? "21:00" : "20:30"), dur: prefill?.dur || 30 };
    const days = Array.from({ length: 7 }, (_, i) => addDays(todayStr(), i));
    const labels = ACTIVITIES.map((a) => `${a.ico} ${a.t}`);
    const custom = !labels.includes(p.activity);
    openSheet(`<h3>${existing ? "Moment verschuiven" : "Een moment voor jezelf"}</h3>
      <p class="small muted" style="margin:0">Kies wat je deugd doet. Kort mag, schuiven mag.</p>
      <label class="lbl">Wat?</label>
      <div class="chips" id="r-act">${labels.map((a) => `<button type="button" class="chip lav ${p.activity === a ? "on" : ""}" data-v="${esc(a)}">${esc(a)}</button>`).join("")}
        <button type="button" class="chip lav ${custom ? "on" : ""}" data-v="__eigen">✏️ Iets anders</button></div>
      <input class="input" id="r-custom" placeholder="Bv. muziek luisteren" value="${custom ? esc(p.activity) : ""}" ${custom ? "" : "hidden"} style="margin-top:8px">
      <label class="lbl">Wanneer?</label>
      <div class="chips" id="r-day">${days.map((d) => `<button type="button" class="chip lav ${p.day === d ? "on" : ""}" data-v="${d}">${fmtDay(d)}</button>`).join("")}</div>
      <div class="row" style="margin-top:8px"><input class="input" type="time" id="r-time" value="${p.time}" style="max-width:160px"></div>
      <label class="lbl">Hoe lang?</label>
      <div class="chips" id="r-dur">${[15, 30, 60, 90].map((m) => `<button type="button" class="chip lav ${p.dur === m ? "on" : ""}" data-v="${m}">${m} min</button>`).join("")}</div>
      <button class="btn lav full" id="r-save" style="margin-top:18px">${existing ? "Verschuif" : "Plan het"}</button>`, (sh) => {
      const pick = (id, cb) => sh.querySelector(id).addEventListener("click", (e) => {
        const b = e.target.closest(".chip"); if (!b) return;
        sh.querySelectorAll(id + " .chip").forEach((c) => c.classList.toggle("on", c === b)); cb(b.dataset.v);
      });
      pick("#r-act", (v) => { const c = sh.querySelector("#r-custom"); c.hidden = v !== "__eigen"; if (v === "__eigen") { c.focus(); p.activity = c.value; } else p.activity = v; });
      sh.querySelector("#r-custom").addEventListener("input", (e) => { p.activity = e.target.value; });
      pick("#r-day", (v) => { p.day = v; });
      pick("#r-dur", (v) => { p.dur = Number(v); });
      sh.querySelector("#r-save").addEventListener("click", async (e) => {
        e.target.disabled = true;
        const ok = await saveMoment(existing, (p.activity || "").trim() || "Tijd voor mezelf", p.day, sh.querySelector("#r-time").value || "20:30", p.dur);
        if (!ok) { e.target.disabled = false; return; }
        closeSheet(); render();
        toast(existing ? "Verschoven. Flexibel is ook goed." : "Gepland. Dit moment is van jou.");
      });
    });
  }

  async function saveMoment(existing, activity, day, time, dur) {
    const [y, mo, d] = day.split("-").map(Number); const [hh, mm] = time.split(":").map(Number);
    const row = { activity, planned_at: new Date(y, mo - 1, d, hh, mm).toISOString(), duration_min: dur, kind: "week" };
    const res = existing ? await sb.from("rest_moments").update(row).eq("id", existing.id) : await sb.from("rest_moments").insert(row);
    if (res.error) { toast("Bewaren lukte niet."); return false; }
    await reloadNow("rest_moments");
    return true;
  }

  // ── Avondafsluiting ────────────────────────────────────────────
  function openEvening() {
    const t = todayStr(), tm = addDays(t, 1);
    const doneToday = S.tasks.filter((x) => x.done_at && tzDayKey(new Date(x.done_at)) === t && x.done_by === S.user.id).length;
    const evs = S.agendaState === "ok" ? eventsOn(tm) : [];
    const tmTasks = openTasks().filter((x) => isMine(x) && x.due_scope === "dag" && x.due_date === tm);
    const steps = [];
    if (S.inbox.length) steps.push(`<div class="phase">Je bakje</div><p>Er ${S.inbox.length === 1 ? "ligt nog 1 briefje" : `liggen nog ${S.inbox.length} briefjes`}. Ze zijn veilig bewaard: sorteren mag ook morgen.</p>
      <div class="row" style="justify-content:center"><button class="btn ghost" data-ev="bakje">Nu even sorteren</button><button class="btn lav" data-ev="next">Morgen is goed</button></div>`);
    steps.push(`<div class="phase">Wat lukte vandaag?</div><p>${doneToday ? `Je vinkte vandaag ${doneToday} ${doneToday === 1 ? "ding" : "dingen"} af. ` : ""}Eén ding is genoeg, groot of klein.</p>
      <textarea class="input" id="ev-good" placeholder="Bv. rustig ontbijt, de wasmand leeg, een goed gesprek" style="min-height:80px;max-width:420px"></textarea>
      <div class="row" style="justify-content:center"><button class="btn lav" data-ev="good">Verder</button></div>`);
    steps.push(`<div class="phase">Wat maalt er nog?</div><p>Schrijf het op, het gaat naar je piekerparking. Alleen jij ziet het. Morgen kijk je er rustig naar.</p>
      <textarea class="input" id="ev-worry" placeholder="Eén ding per regel… of laat leeg" style="min-height:80px;max-width:420px"></textarea>
      <div class="row" style="justify-content:center"><button class="btn lav" data-ev="worry">Parkeer en verder</button></div>`);
    steps.push(`<div class="phase">Morgen</div>
      <div style="text-align:left;max-width:360px;margin:0 auto">${evs.length ? evs.map((e) => `<div>· <b>${e.allDay ? "hele dag" : fmtTime(new Date(e.start))}</b> ${esc(e.title)}</div>`).join("") : `<div class="muted">Geen afspraken in de gezinsagenda.</div>`}
      ${tmTasks.length ? `<div style="margin-top:8px">${tmTasks.map((x) => `<div>· ${esc(x.title)}</div>`).join("")}</div>` : ""}</div>
      <p>Alles staat genoteerd. Jij hoeft het niet te onthouden.</p>
      <div class="row" style="justify-content:center"><button class="btn lav" data-ev="next">Verder</button></div>`);
    steps.push(`<div style="font-size:3rem">🌙</div><div class="phase">Klaar. Je hoofd mag uit.</div>
      <div class="row" style="justify-content:center"><button class="btn ghost" data-ev="breathe">Nog 2 minuten ademen</button><button class="btn lav" data-ev="close">Welterusten</button></div>`);
    let i = 0;
    const show = () => {
      overlay.innerHTML = `<div class="calm evening"><div class="ev-step">${steps[i]}</div>
        <div class="dots">${steps.map((_, k) => `<span class="${k === i ? "on" : ""}"></span>`).join("")}</div>
        ${i < steps.length - 1 ? `<button class="link" data-ev="close" style="color:var(--muted)">Stoppen</button>` : ""}</div>`;
    };
    show();
    overlay.onclick = async (e) => {
      const b = e.target.closest("[data-ev]"); if (!b) return;
      const a = b.dataset.ev;
      if (a === "close") { overlay.onclick = null; overlay.innerHTML = ""; render(); return; }
      if (a === "bakje") { overlay.onclick = null; overlay.innerHTML = ""; location.hash = "bakje"; return; }
      if (a === "breathe") { overlay.onclick = null; startBreathing(); return; }
      if (a === "good") {
        const good = overlay.querySelector("#ev-good").value.trim();
        if (good) { await sb.from("day_notes").upsert({ day: t, good }); }
        else { await sb.from("day_notes").upsert({ day: t, good: null }); }
        reloadNow("day_notes");
      }
      if (a === "worry") {
        const lines = overlay.querySelector("#ev-worry").value.split("\n").map((s) => s.trim()).filter(Boolean);
        if (lines.length) { await sb.from("worries").insert(lines.map((text) => ({ text, look_at: tm }))); reloadNow("worries"); }
      }
      i = Math.min(i + 1, steps.length - 1); show();
    };
  }

  // ── Ademen en minimoment-timer ─────────────────────────────────
  let calmTimer = null, calmTick = null;
  function clearCalm() { clearInterval(calmTimer); clearTimeout(calmTimer); clearInterval(calmTick); calmTimer = null; calmTick = null; }
  function stopCalm() { clearCalm(); overlay.innerHTML = ""; render(); }

  const startBreathing = () => playMini(MINIS.find((m) => m.key === "adem"));
  const fmtLeft = (sec) => `${Math.floor(sec / 60)}:${pad(sec % 60)}`;
  let noise = null;
  function stopNoise() { try { noise && noise.ctx.close(); } catch (_) { /* */ } noise = null; }

  function playMini(m) {
    clearCalm(); stopNoise();
    ({ breath: runBreath, cues: runCues, steps: runSteps, sound: runSound, write: runWrite, timer: runTimer })[m.kind](m);
  }
  function calmShell(m, inner, extra = "") {
    overlay.innerHTML = `<div class="calm"><div class="small muted">${m.ico} ${esc(m.t)}</div>${inner}${extra}
      <button class="btn ghost" id="c-stop">Stoppen</button></div>`;
    overlay.querySelector("#c-stop").addEventListener("click", () => { stopNoise(); stopCalm(); });
  }

  function runBreath(m) {
    let left = m.total, i = -1;
    calmShell(m, `<div class="phase" id="c-phase">${esc(m.intro || "Maak het je even gemakkelijk")}</div>
      <div class="${m.balloon ? "balloon" : "breath"}" id="c-ball"></div><div class="muted" id="c-left">${fmtLeft(left)}</div>`);
    const ball = overlay.querySelector("#c-ball"), ph = overlay.querySelector("#c-phase"), lt = overlay.querySelector("#c-left");
    ball.style.transform = `scale(${m.balloon ? 0.5 : 0.55})`;
    const step = () => {
      if (!calmTick) return;
      i = (i + 1) % m.pattern.length;
      const [txt, sec, scale] = m.pattern[i];
      ph.textContent = txt; ball.style.transition = `transform ${sec}s ease-in-out`; ball.style.transform = `scale(${scale})`;
      calmTimer = setTimeout(step, sec * 1000);
    };
    calmTick = setInterval(() => { left--; lt.textContent = fmtLeft(Math.max(0, left)); if (left <= 0) finishCalm(m.t, "Goed gedaan. Wat voel je nu?"); }, 1000);
    calmTimer = setTimeout(step, m.intro ? 3000 : 1500);
  }

  function runCues(m) {
    const total = m.cues.reduce((a, c) => a + c[1], 0); let left = total, i = 0;
    calmShell(m, `<div class="phase cue" id="c-cue"></div><div class="dots calm-dots">${m.cues.map(() => "<span></span>").join("")}</div><div class="muted" id="c-left">${fmtLeft(left)}</div>`);
    const cue = overlay.querySelector("#c-cue"), dots = overlay.querySelectorAll(".calm-dots span"), lt = overlay.querySelector("#c-left");
    const show = () => { cue.textContent = m.cues[i][0]; dots.forEach((d, k) => d.classList.toggle("on", k === i)); };
    let until = m.cues[0][1]; show();
    calmTick = setInterval(() => {
      left--; lt.textContent = fmtLeft(Math.max(0, left));
      if (total - left >= until && i < m.cues.length - 1) { i++; until += m.cues[i][1]; show(); }
      if (left <= 0) finishCalm(m.t, "Mooi. Even helemaal bij jezelf.");
    }, 1000);
  }

  function runSteps(m) {
    let i = 0;
    const show = () => {
      const [big, txt] = m.steps[i];
      calmShell(m, `<div class="clock">${esc(big)}</div><div class="phase cue">${esc(txt)}</div>
        <button class="btn lav" id="c-next">${i < m.steps.length - 1 ? "Volgende" : "Klaar"}</button>`);
      overlay.querySelector("#c-next").addEventListener("click", () => { if (i < m.steps.length - 1) { i++; show(); } else finishCalm(m.t, "Je bent weer even hier. 🌿"); });
    };
    show();
  }

  function runSound(m) {
    let left = m.total;
    calmShell(m, `<div class="phase">Zacht geruis, als regen.<br>Ogen dicht mag.</div><div class="breath pulse"></div><div class="clock" id="c-left">${fmtLeft(left)}</div>`);
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate), data = buf.getChannelData(0);
      let last = 0;
      for (let k = 0; k < len; k++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; data[k] = last * 3.2; }
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      const filter = ctx.createBiquadFilter(); filter.type = "lowpass"; filter.frequency.value = 900;
      const gain = ctx.createGain(); gain.gain.setValueAtTime(0, ctx.currentTime); gain.gain.linearRampToValueAtTime(0.5, ctx.currentTime + 3);
      src.connect(filter); filter.connect(gain); gain.connect(ctx.destination); src.start();
      noise = { ctx, gain };
    } catch (_) { /* geen geluid mogelijk */ }
    const lt = overlay.querySelector("#c-left");
    calmTick = setInterval(() => {
      left--; lt.textContent = fmtLeft(Math.max(0, left));
      if (left === 3 && noise) { try { noise.gain.gain.linearRampToValueAtTime(0, noise.ctx.currentTime + 3); } catch (_) { /* */ } }
      if (left <= 0) { stopNoise(); finishCalm(m.t, "Welkom terug. 🌿"); }
    }, 1000);
  }

  function runWrite(m) {
    const t = todayStr(), cur = S.notes.find((n) => n.day === t)?.good || "";
    calmShell(m, `<div class="phase">Wat ging er vandaag goed?<br><span class="small muted">Hoe klein ook.</span></div>
      <textarea class="input" id="c-good" placeholder="Bv. een knuffel, een warme koffie, op tijd vertrokken" style="min-height:90px;max-width:420px;width:100%"></textarea>
      <button class="btn lav" id="c-save">Bewaar</button>`);
    setTimeout(() => overlay.querySelector("#c-good")?.focus(), 120);
    overlay.querySelector("#c-save").addEventListener("click", async () => {
      const v = overlay.querySelector("#c-good").value.trim(); if (!v) return;
      await sb.from("day_notes").upsert({ day: t, good: cur ? cur + " · " + v : v });
      reloadNow("day_notes");
      finishCalm(m.t, "Genoteerd. Dat mag je even voelen. 🌿");
    });
  }

  function runTimer(m) {
    let left = m.min * 60;
    calmShell(m, `<p class="muted" style="max-width:320px;margin:0">${esc(m.msg)}</p><div class="clock" id="c-left">${m.min}:00</div>`,
      `<button class="btn lav" id="c-done">Klaar</button>`);
    const lt = overlay.querySelector("#c-left");
    calmTick = setInterval(() => {
      left--; lt.textContent = fmtLeft(Math.max(0, left));
      if (left <= 0) { chime(); finishCalm(m.t, "De tijd is om. Neem rustig de draad weer op."); }
    }, 1000);
    overlay.querySelector("#c-done").addEventListener("click", () => finishCalm(m.t, "Mooi. Elk moment telt."));
  }

  function finishCalm(activity, msg) {
    clearCalm();
    logMini(activity);
    overlay.innerHTML = `<div class="calm"><div style="font-size:3rem">🌿</div><div class="phase">${esc(msg)}</div><button class="btn" id="c-close">Terug</button></div>`;
    overlay.querySelector("#c-close").addEventListener("click", () => { overlay.innerHTML = ""; render(); });
  }

  async function logMini(activity) {
    await sb.from("rest_moments").insert({ activity, kind: "mini", done_at: new Date().toISOString(), duration_min: 5 });
    await reloadNow("rest_moments"); safeRender();
  }

  function chime() {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      [523.25, 659.25, 783.99].forEach((f, i) => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = "sine"; o.frequency.value = f; o.connect(g); g.connect(ctx.destination);
        const t0 = ctx.currentTime + i * 0.35;
        g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(0.12, t0 + 0.05); g.gain.exponentialRampToValueAtTime(0.001, t0 + 1.6);
        o.start(t0); o.stop(t0 + 1.7);
      });
    } catch (_) { /* geen geluid */ }
  }

  // ── Meldingen (push) ───────────────────────────────────────────
  const pushSupported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window && !!C.vapidPublicKey;
  const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isStandalone = () => window.matchMedia?.("(display-mode: standalone)").matches || navigator.standalone === true;
  function b64ToBytes(b64) {
    const pad64 = "=".repeat((4 - (b64.length % 4)) % 4);
    const raw = atob((b64 + pad64).replace(/-/g, "+").replace(/_/g, "/"));
    return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
  }
  async function currentSubscription() {
    try { const reg = await navigator.serviceWorker.getRegistration(); return reg ? await reg.pushManager.getSubscription() : null; } catch (_) { return null; }
  }
  function waitActive(reg) {
    if (reg.active) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const sw = reg.installing || reg.waiting;
      const t = setTimeout(() => reject(new Error("De meldingsdienst startte niet op. Herlaad de app en probeer opnieuw.")), 10000);
      if (!sw) { clearTimeout(t); return reject(new Error("De meldingsdienst kon niet starten.")); }
      sw.addEventListener("statechange", () => { if (sw.state === "activated") { clearTimeout(t); resolve(); } });
    });
  }
  async function enablePush() {
    if (!pushSupported()) throw new Error("Dit toestel of deze browser ondersteunt geen meldingen.");
    const perm = await Notification.requestPermission();
    if (perm !== "granted") throw new Error("Je gaf geen toestemming voor meldingen. Dat kan je later nog aanpassen in de instellingen van je browser of gsm.");
    const reg = await navigator.serviceWorker.register("sw.js");
    await waitActive(reg);
    let sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(C.vapidPublicKey) });
    const j = sub.toJSON();
    const { error } = await sb.from("push_subscriptions").upsert({ endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth }, { onConflict: "endpoint" });
    if (error) throw error;
    await sb.from("members").update({ notify_enabled: true }).eq("user_id", S.user.id);
    await reloadMembers();
  }
  async function disablePushHere() {
    const sub = await currentSubscription();
    if (sub) { await sb.from("push_subscriptions").delete().eq("endpoint", sub.endpoint); await sub.unsubscribe().catch(() => {}); }
  }

  // Instellingen
  async function openSettings() {
    const code = S.household?.join_code || "";
    const shareText = `Doe mee in onze gezinsapp Rustpunt: ${location.origin + location.pathname}\nMaak een account en kies "Ik heb een gezinscode": ${code}`;
    const agendaTxt = { ok: "Gekoppeld ✓ (enkel lezen)", loading: "Laden…", off: "Nog niet gekoppeld", notset: "Geheim adres ontbreekt nog", error: "Tijdelijk niet bereikbaar" }[S.agendaState];
    const sub = pushSupported() ? await currentSubscription() : null;
    const hereOn = !!sub && Notification.permission === "granted";
    const morning = (S.me.notify_morning || "06:30").slice(0, 5), evening = (S.me.notify_evening || "").slice(0, 5);
    let pushHtml;
    if (!pushSupported()) {
      pushHtml = isIOS() && !isStandalone()
        ? `<p class="small" style="margin:0">Op een iPhone werken meldingen alleen als Rustpunt op je beginscherm staat. Zet de app via de deelknop op je beginscherm, open ze van daar, en kom hier terug.</p>`
        : `<p class="small muted" style="margin:0">Deze browser ondersteunt geen meldingen. Probeer Chrome, of zet de app op je startscherm.</p>`;
    } else {
      pushHtml = `<p class="small" style="margin:0 0 8px">${hereOn ? "Meldingen staan aan op dit toestel ✓" : "Nog geen meldingen op dit toestel."}</p>
        <div class="row"><label class="small" style="min-width:150px">☀️ Ochtendoverzicht om</label><input class="input" type="time" id="n-morning" value="${morning}" style="max-width:130px"></div>
        <div class="row" style="margin-top:8px"><label class="small" style="min-width:150px">🌙 Avondafsluiting om</label><input class="input" type="time" id="n-evening" value="${evening}" style="max-width:130px"><span class="small muted">leeg = geen</span></div>
        <div class="row" style="margin-top:10px">${hereOn ? `<button class="btn small" id="n-save">Bewaar uren</button><button class="btn ghost small" id="n-test">Stuur een testmelding</button><button class="btn ghost small" id="n-off">Uit op dit toestel</button>`
          : `<button class="btn" id="n-on">Meldingen aanzetten</button><button class="link small" id="n-no">Nee, dank je</button>`}</div>
        <div class="small err" id="n-msg"></div>`;
    }
    openSheet(`<h3>Instellingen</h3>
      <label class="lbl">Meldingen op je gsm</label>${pushHtml}
      ${!isStandalone() && (installEvt || isAndroid()) ? `<div class="nudge lav" style="margin-top:12px"><div class="txt small"><b>Tip:</b> installeer Rustpunt als echte app. Dan krijgen je meldingen het Rustpunt-blaadje en de naam Rustpunt, in plaats van het internet-icoontje.
        ${installEvt ? "" : "<br>Open Rustpunt in Chrome → menu ⋮ → <i>App installeren</i>. Verwijder daarna de oude snelkoppeling op je startscherm."}</div>
        ${installEvt ? `<button class="btn small" id="s-install">Installeer</button>` : ""}</div>` : ""}
      <label class="lbl" for="s-name">Jouw naam</label>
      <div class="quick-add"><input class="input" id="s-name" value="${esc(S.me.display_name)}"><button class="btn" id="s-name-save">Bewaar</button></div>
      <label class="lbl">Gezinscode</label>
      <div class="spread"><span class="code">${esc(code)}</span><button class="btn small" id="s-share">Deel met je partner</button></div>
      <p class="small muted" style="margin:4px 0 0">Wie deze code heeft én een account maakt, ziet jullie gezinsgegevens. Deel ze dus enkel met je partner.</p>
      <label class="lbl">Gezinsagenda</label><p style="margin:0">${agendaTxt}</p>
      <label class="lbl">Op je startscherm zetten</label>
      <p class="small" style="margin:0"><b>Android (Chrome):</b> menu ⋮ → <i>App installeren</i>.<br><b>iPhone (Safari):</b> deelknop → <i>Zet op beginscherm</i>.<br><b>Chromebook:</b> in de adresbalk op het installeer-icoontje klikken.</p>
      <label class="lbl">Gezin</label>
      <p class="small" style="margin:0">${S.members.map((m) => `<span class="who" style="margin-right:12px"><span class="dot" style="background:${esc(m.color)}"></span>${esc(m.display_name)}</span>`).join("")}</p>
      <button class="btn ghost full" id="s-out" style="margin-top:20px">Uitloggen</button>`, (sh) => {
      const msg = (t, ok) => { const m = sh.querySelector("#n-msg"); if (m) { m.textContent = t; m.className = "small " + (ok ? "muted" : "err"); } };
      const times = () => ({ notify_morning: sh.querySelector("#n-morning").value || null, notify_evening: sh.querySelector("#n-evening").value || null });
      sh.querySelector("#s-install")?.addEventListener("click", async () => { if (!installEvt) return; installEvt.prompt(); await installEvt.userChoice.catch(() => {}); installEvt = null; closeSheet(); });
      sh.querySelector("#n-on")?.addEventListener("click", async (e) => {
        e.target.disabled = true; msg("Even geduld…", true);
        try {
          await enablePush();
          await sb.from("members").update(times()).eq("user_id", S.user.id); await reloadMembers();
          closeSheet(); toast("Meldingen staan aan. 🌿"); openSettings();
        } catch (err) { e.target.disabled = false; msg(err.message || String(err)); }
      });
      sh.querySelector("#n-no")?.addEventListener("click", () => { store.set("push-nudge", "nee"); closeSheet(); render(); });
      sh.querySelector("#n-save")?.addEventListener("click", async () => {
        await sb.from("members").update({ ...times(), notify_enabled: true }).eq("user_id", S.user.id); await reloadMembers(); msg("Bewaard ✓", true);
      });
      sh.querySelector("#n-test")?.addEventListener("click", async () => {
        msg("Testmelding verstuurd… die komt binnen enkele seconden.", true);
        const { data, error } = await sb.functions.invoke("meldingen", { body: { mode: "test" } });
        if (error || !data?.sent) msg("De testmelding lukte niet. Zet meldingen eens uit en weer aan.");
      });
      sh.querySelector("#n-off")?.addEventListener("click", async () => {
        await disablePushHere();
        const { count } = await sb.from("push_subscriptions").select("id", { count: "exact", head: true });
        if (!count) { await sb.from("members").update({ notify_enabled: false }).eq("user_id", S.user.id); await reloadMembers(); }
        closeSheet(); toast("Meldingen uit op dit toestel.");
      });
      sh.querySelector("#s-name-save").addEventListener("click", async () => {
        const v = sh.querySelector("#s-name").value.trim(); if (!v) return;
        await sb.from("members").update({ display_name: v }).eq("user_id", S.user.id);
        await reloadMembers(); closeSheet(); render(); toast("Naam aangepast.");
      });
      sh.querySelector("#s-share").addEventListener("click", async () => {
        if (navigator.share) { try { await navigator.share({ title: "Rustpunt", text: shareText }); return; } catch (_) { /* geannuleerd */ } }
        window.open("https://wa.me/?text=" + encodeURIComponent(shareText), "_blank", "noopener");
      });
      sh.querySelector("#s-out").addEventListener("click", async () => { closeSheet(); await sb.auth.signOut(); });
    });
  }

  function openShopSection(item) {
    openSheet(`<h3>${esc(item.name)}</h3><p class="small muted" style="margin:0 0 8px">In welke afdeling?</p>
      <div class="chips" id="sec">${SECTION_ORDER.map((s) => `<button class="chip ${item.section === s ? "on" : ""}" data-v="${esc(s)}">${SECTION_ICON[s]} ${esc(s)}</button>`).join("")}</div>
      <button class="btn ghost full" id="sec-del" style="margin-top:16px">Verwijder van de lijst</button>`, (sh) => {
      sh.querySelector("#sec").addEventListener("click", async (e) => {
        const b = e.target.closest(".chip"); if (!b) return;
        await sb.from("shopping_items").update({ section: b.dataset.v }).eq("id", item.id);
        closeSheet(); await reloadNow("shopping_items"); render();
      });
      sh.querySelector("#sec-del").addEventListener("click", async () => {
        await sb.from("shopping_items").delete().eq("id", item.id); closeSheet(); await reloadNow("shopping_items"); render();
      });
    });
  }

  function openMiniPicker() {
    openSheet(`<h3>Kies een minimoment</h3><p class="small muted" style="margin:0 0 10px">Alles duurt 1 tot 3 minuten en kan ook met de kinderen in de buurt.</p>
      <div class="rest-grid">${DAILY.map(tile).join("")}</div>`, (sh) => {
      sh.addEventListener("click", (e) => { const b = e.target.closest("[data-act^='mini:']"); if (!b) return; closeSheet(); playMini(MINIS.find((x) => x.key === b.dataset.act.slice(5))); });
    });
  }

  function openWorryLater(w) {
    const opts = [[addDays(todayStr(), 1), "Morgen"], [nextSaturday(), "Zaterdag"], [addDays(todayStr(), 7), "Over een week"], ["", "Gewoon laten staan"]];
    openSheet(`<h3>Wanneer kijk je ernaar?</h3><p class="small muted" style="margin:0 0 8px">${esc(w.text)}</p>
      <div class="chips" id="wl">${opts.map(([v, l]) => `<button class="chip lav" data-v="${v}">${l}</button>`).join("")}</div>`, (sh) => {
      sh.querySelector("#wl").addEventListener("click", async (e) => {
        const b = e.target.closest(".chip"); if (!b) return;
        await sb.from("worries").update({ look_at: b.dataset.v || null }).eq("id", w.id);
        closeSheet(); await reloadNow("worries"); render(); toast("Oké. Tot dan mag het rusten.");
      });
    });
  }

  // ── Toast ──────────────────────────────────────────────────────
  let toastTimer;
  function toast(msg, actionLabel, action) {
    document.querySelector(".toast")?.remove();
    const el = document.createElement("div"); el.className = "toast";
    const span = document.createElement("span"); span.textContent = msg; el.appendChild(span);
    if (actionLabel) { const b = document.createElement("button"); b.textContent = actionLabel; b.onclick = () => { el.remove(); action(); }; el.appendChild(b); }
    document.body.appendChild(el);
    clearTimeout(toastTimer); toastTimer = setTimeout(() => el.remove(), actionLabel ? 6000 : 3600);
  }

  // ── Klikken & formulieren ──────────────────────────────────────
  root.addEventListener("click", async (e) => {
    const el = e.target.closest("[data-act]"); if (!el) return;
    const act = el.dataset.act, id = el.dataset.id;
    if (act.startsWith("go:")) { location.hash = act.slice(3); return; }
    if (act.startsWith("tab:")) { S.takenTab = act.slice(4); return render(); }
    if (act.startsWith("filter:")) { S.takenFilter = act.slice(7); return render(); }
    if (act.startsWith("mini:")) { const m = MINIS.find((x) => x.key === act.slice(5)); return m && playMini(m); }
    switch (act) {
      case "dump": return openDump();
      case "settings": return openSettings();
      case "evening": return openEvening();
      case "breathe": return startBreathing();
      case "plan-rest": return openPlanRest();
      case "new-event": return openEvent();
      case "mini-skip": store.set("mini-skip", todayStr()); return render();
      case "mini-other": return openMiniPicker();
      case "agenda-retry": S.agendaState = "loading"; render(); return loadAgenda();
      case "toggle-done": S.showDone = !S.showDone; return render();
      case "edit-task": return openTask(S.tasks.find((x) => x.id === id));
      case "toggle-task": {
        const t = S.tasks.find((x) => x.id === id); if (!t) return;
        const done = !t.done_at;
        t.done_at = done ? new Date().toISOString() : null; t.done_by = done ? S.user.id : null; render();
        await sb.from("tasks").update({ done_at: t.done_at, done_by: t.done_by }).eq("id", id);
        if (done) {
          const left = openTasks().filter((x) => dueToday(x) && isMine(x)).length;
          if (left === 0 && !miniDoneToday()) toast("Alles van vandaag is af. Tijd voor een minimoment? 🌿", "Ja", () => playMini(miniOfDay()));
          else toast("Afgevinkt. Weer iets minder in je hoofd.");
        }
        return;
      }
      case "take": {
        const t = S.tasks.find((x) => x.id === id); t.assignee = S.user.id; render();
        await sb.from("tasks").update({ assignee: S.user.id }).eq("id", id);
        return toast("Genomen. Dank je!");
      }
      case "toggle-shop": {
        const x = S.shopping.find((y) => y.id === id); x.done = !x.done; render();
        await sb.from("shopping_items").update({ done: x.done }).eq("id", id); return;
      }
      case "shop-section": return openShopSection(S.shopping.find((y) => y.id === id));
      case "clear-shop": {
        const ids = S.shopping.filter((x) => x.done).map((x) => x.id);
        S.shopping = S.shopping.filter((x) => !x.done); render();
        await sb.from("shopping_items").delete().in("id", ids); return;
      }
      case "sort-task": { const x = S.inbox.find((y) => y.id === id); return openTask({ title: x.text || "", photo_path: x.photo_path }, x); }
      case "sort-shop": {
        const x = S.inbox.find((y) => y.id === id); if (!x.text) return toast("Een foto kan geen boodschap worden.");
        const names = x.text.split(/[,;\n]/).map((s) => s.trim()).filter(Boolean);
        await sb.from("shopping_items").insert(names.map((name) => ({ name, section: guessSection(name) })));
        await sb.from("inbox_items").delete().eq("id", id);
        await Promise.all([reloadNow("inbox_items"), reloadNow("shopping_items")]); render();
        return toast(names.length > 1 ? `${names.length} boodschappen toegevoegd.` : "Op de boodschappenlijst.");
      }
      case "sort-event": { const x = S.inbox.find((y) => y.id === id); return openEvent({ title: x.text || "" }, x); }
      case "sort-worry": {
        const x = S.inbox.find((y) => y.id === id); if (!x.text) return;
        await sb.from("worries").insert({ text: x.text });
        await sb.from("inbox_items").delete().eq("id", id);
        await Promise.all([reloadNow("inbox_items"), reloadNow("worries")]); render();
        return toast("Geparkeerd in je piekerparking. Alleen jij ziet het.");
      }
      case "sort-drop": {
        const x = S.inbox.find((y) => y.id === id);
        S.inbox = S.inbox.filter((y) => y.id !== id); render();
        await sb.from("inbox_items").delete().eq("id", id);
        return toast("Losgelaten.", "Ongedaan maken", async () => {
          await sb.from("inbox_items").insert({ text: x.text, photo_path: x.photo_path }); await reloadNow("inbox_items"); render();
        });
      }
      case "view-photo": { const p = el.dataset.photo; return openSheet(`<img class="photo-big" data-photo="${esc(p)}" alt="foto"><button class="btn ghost full" style="margin-top:12px" id="ph-close">Sluiten</button>`, (sh) => sh.querySelector("#ph-close").addEventListener("click", closeSheet)); }
      case "rest-done": {
        await sb.from("rest_moments").update({ done_at: new Date().toISOString() }).eq("id", id);
        await reloadNow("rest_moments"); render(); return toast("Fijn dat je dit voor jezelf deed. 🌿");
      }
      case "rest-edit": return openPlanRest(S.rest.find((r) => r.id === id));
      case "rest-skip": {
        await sb.from("rest_moments").delete().eq("id", id);
        await reloadNow("rest_moments"); S.suggestSkip++; render(); return toast("Geen probleem. Er komt een nieuwe kans.");
      }
      case "worry-done": {
        await sb.from("worries").update({ resolved_at: new Date().toISOString() }).eq("id", id);
        await reloadNow("worries"); render(); return toast("Losgelaten. 🌿");
      }
      case "worry-task": { const w = S.worries.find((x) => x.id === id); return openTask({ title: w.text }, null, w); }
      case "worry-later": return openWorryLater(S.worries.find((x) => x.id === id));
    }
  });

  root.addEventListener("submit", async (e) => {
    const form = e.target.closest("form[data-form]"); if (!form) return;
    e.preventDefault();
    const input = form.querySelector("input");
    if (form.dataset.form === "quick-task") {
      const title = input.value.trim(); if (!title) return;
      input.value = "";
      const f = S.takenFilter;
      const row = { title, assignee: f === "mij" ? S.user.id : f.startsWith("u:") ? f.slice(2) : null, together: f === "samen" };
      await sb.from("tasks").insert(row);
      await reloadNow("tasks"); render();
      root.querySelector('form[data-form="quick-task"] input')?.focus();
    }
    if (form.dataset.form === "quick-shop") {
      const names = input.value.split(/[,;]/).map((s) => s.trim()).filter(Boolean); if (!names.length) return;
      input.value = "";
      await sb.from("shopping_items").insert(names.map((name) => ({ name, section: guessSection(name) })));
      await reloadNow("shopping_items"); render();
      root.querySelector('form[data-form="quick-shop"] input')?.focus();
    }
    if (form.dataset.form === "quick-worry") {
      const text = input.value.trim(); if (!text) return;
      input.value = "";
      await sb.from("worries").insert({ text });
      await reloadNow("worries"); render();
      toast("Geparkeerd. Je mag het even loslaten.");
    }
  });

  // ── Inloggen & gezin ───────────────────────────────────────────
  function renderAuth(mode = "login", msg = "") {
    overlay.innerHTML = "";
    root.innerHTML = `<div class="auth"><div class="logo">${ICON.logo}</div><h1>Rustpunt</h1>
      <p class="muted" style="margin-top:0">Minder in je hoofd, meer rust in huis.</p>
      <div class="seg"><button class="${mode === "login" ? "on" : ""}" data-mode="login">Inloggen</button><button class="${mode === "signup" ? "on" : ""}" data-mode="signup">Account maken</button></div>
      <form id="auth-form">
        <label class="lbl" for="a-email">E-mailadres</label><input class="input" id="a-email" type="email" autocomplete="email" required>
        <label class="lbl" for="a-pw">Wachtwoord</label><input class="input" id="a-pw" type="password" minlength="8" autocomplete="${mode === "login" ? "current-password" : "new-password"}" required>
        ${mode === "signup" ? `<p class="small muted">Minstens 8 tekens.</p>` : ""}
        <button class="btn full" style="margin-top:16px">${mode === "login" ? "Inloggen" : "Account maken"}</button>
      </form>
      ${mode === "login" ? `<button class="link" id="a-forgot">Wachtwoord vergeten?</button>` : ""}
      <div class="${msg.startsWith("✓") ? "muted" : "err"}" id="a-msg">${esc(msg)}</div></div>`;
    root.querySelectorAll("[data-mode]").forEach((b) => b.addEventListener("click", () => renderAuth(b.dataset.mode)));
    root.querySelector("#auth-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const email = root.querySelector("#a-email").value.trim(), password = root.querySelector("#a-pw").value;
      const m = root.querySelector("#a-msg"); m.textContent = "Even geduld…"; m.className = "muted";
      if (mode === "login") {
        const { error } = await sb.auth.signInWithPassword({ email, password });
        if (error) { m.className = "err"; m.textContent = error.message.includes("Invalid") ? "E-mailadres of wachtwoord klopt niet." : error.message.includes("confirmed") ? "Bevestig eerst je e-mailadres via de mail die je kreeg." : error.message; }
      } else {
        const { data, error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + location.pathname } });
        if (error) { m.className = "err"; m.textContent = error.message; return; }
        if (!data.session) renderAuth("login", "✓ Bijna klaar! Klik op de link in de mail die je net kreeg om je e-mailadres te bevestigen. Daarna kan je inloggen.");
      }
    });
    root.querySelector("#a-forgot")?.addEventListener("click", async () => {
      const email = root.querySelector("#a-email").value.trim(); const m = root.querySelector("#a-msg");
      if (!email) { m.className = "err"; m.textContent = "Vul eerst je e-mailadres in."; return; }
      await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
      m.className = "muted"; m.textContent = "✓ Als dit adres gekend is, krijg je een mail om een nieuw wachtwoord te kiezen.";
    });
  }

  function openNewPassword() {
    root.innerHTML = `<div class="auth"><div class="logo">${ICON.logo}</div><h1>Nieuw wachtwoord</h1>
      <form id="np"><label class="lbl" for="np-pw">Kies een nieuw wachtwoord</label><input class="input" id="np-pw" type="password" minlength="8" required autocomplete="new-password">
      <button class="btn full" style="margin-top:16px">Bewaar</button></form><div class="err" id="np-msg"></div></div>`;
    root.querySelector("#np").addEventListener("submit", async (e) => {
      e.preventDefault();
      const { error } = await sb.auth.updateUser({ password: root.querySelector("#np-pw").value });
      if (error) { root.querySelector("#np-msg").textContent = error.message; return; }
      history.replaceState(null, "", location.pathname); boot();
    });
  }

  function renderOnboarding() {
    root.innerHTML = `<div class="auth"><div class="logo">${ICON.logo}</div><h1>Welkom!</h1>
      <p class="muted" style="margin-top:0">Nog twee kleine stapjes.</p>
      <label class="lbl" for="o-name">Hoe heet je?</label><input class="input" id="o-name" autocomplete="given-name">
      <div class="seg" style="margin-top:18px"><button class="on" data-o="new">Nieuw gezin starten</button><button data-o="join">Ik heb een gezinscode</button></div>
      <div id="o-new"><label class="lbl" for="o-hh">Naam van jullie gezin</label><input class="input" id="o-hh" placeholder="Bv. Gezin De Kock"></div>
      <div id="o-join" hidden><label class="lbl" for="o-code">Gezinscode</label><input class="input" id="o-code" placeholder="6 tekens" style="text-transform:uppercase;letter-spacing:.2em"></div>
      <button class="btn full" id="o-go" style="margin-top:18px">Verder</button>
      <div class="err" id="o-msg"></div>
      <button class="link" id="o-out">Uitloggen</button></div>`;
    let mode = "new";
    root.querySelectorAll("[data-o]").forEach((b) => b.addEventListener("click", () => {
      mode = b.dataset.o; root.querySelectorAll("[data-o]").forEach((x) => x.classList.toggle("on", x === b));
      root.querySelector("#o-new").hidden = mode !== "new"; root.querySelector("#o-join").hidden = mode !== "join";
    }));
    root.querySelector("#o-out").addEventListener("click", () => sb.auth.signOut());
    root.querySelector("#o-go").addEventListener("click", async () => {
      const name = root.querySelector("#o-name").value.trim(); const msg = root.querySelector("#o-msg");
      if (!name) { msg.textContent = "Vul je naam in."; return; }
      const { error } = mode === "new"
        ? await sb.rpc("create_household", { p_display_name: name, p_name: root.querySelector("#o-hh").value.trim() || "Ons gezin" })
        : await sb.rpc("join_household", { p_code: root.querySelector("#o-code").value, p_display_name: name });
      if (error) { msg.textContent = error.message; return; }
      boot();
    });
  }

  init();
})();
