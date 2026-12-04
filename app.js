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
    tasks: [], inbox: [], shopping: [], rest: [],
    agenda: [], agendaState: "loading",
    view: "vandaag", takenTab: "taken", takenFilter: "alles", showDone: false,
    photoUrls: {}, pendingRender: false, channel: null,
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
  const MONTHS = ["jan", "feb", "mrt", "apr", "mei", "jun", "jul", "aug", "sep", "okt", "nov", "dec"];

  function fmtDay(s) {
    const t = todayStr();
    if (s === t) return "vandaag";
    if (s === addDays(t, 1)) return "morgen";
    if (s === addDays(t, -1)) return "gisteren";
    const d = parseYmd(s);
    return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
  }
  function weekStart(s = todayStr()) { const d = parseYmd(s); const wd = (d.getDay() + 6) % 7; d.setDate(d.getDate() - wd); return ymd(d); }
  function nextSaturday() { const t = todayStr(); const wd = parseYmd(t).getDay(); return addDays(t, wd === 6 ? 7 : (6 - wd)); }
  function nextMonday() { return addDays(weekStart(), 7); }
  const memberById = (id) => S.members.find((m) => m.user_id === id);
  const others = () => S.members.filter((m) => m.user_id !== S.user?.id);
  const firstName = (m) => (m?.display_name || "").split(" ")[0];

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
    logo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 18c2.5-1.6 5.2-2.4 8-2.4s5.5.8 8 2.4"/><path d="M7 14.5c1.5-.9 3.2-1.3 5-1.3s3.5.4 5 1.3"/><circle cx="12" cy="7.5" r="2.8"/></svg>',
  };

  // ── Opstart ────────────────────────────────────────────────────
  async function init() {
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

  async function loadAll() {
    const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString();
    const monthAgo = new Date(Date.now() - 45 * 86400000).toISOString();
    const [m, h, t, i, s, r] = await Promise.all([
      sb.from("members").select("*").order("created_at"),
      sb.from("households").select("*").maybeSingle(),
      sb.from("tasks").select("*").or(`done_at.is.null,done_at.gt.${weekAgo}`).order("created_at"),
      sb.from("inbox_items").select("*").order("created_at", { ascending: false }),
      sb.from("shopping_items").select("*").order("created_at"),
      sb.from("rest_moments").select("*").gt("created_at", monthAgo).order("planned_at"),
    ]);
    for (const res of [m, h, t, i, s, r]) if (res.error) throw res.error;
    S.members = m.data; S.household = h.data; S.tasks = t.data; S.inbox = i.data; S.shopping = s.data; S.rest = r.data;
    S.me = S.members.find((x) => x.user_id === S.user.id) || S.me;
  }

  const reloaders = {
    tasks: async () => { const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString(); const { data } = await sb.from("tasks").select("*").or(`done_at.is.null,done_at.gt.${weekAgo}`).order("created_at"); if (data) S.tasks = data; },
    inbox_items: async () => { const { data } = await sb.from("inbox_items").select("*").order("created_at", { ascending: false }); if (data) S.inbox = data; },
    shopping_items: async () => { const { data } = await sb.from("shopping_items").select("*").order("created_at"); if (data) S.shopping = data; },
    rest_moments: async () => { const monthAgo = new Date(Date.now() - 45 * 86400000).toISOString(); const { data } = await sb.from("rest_moments").select("*").gt("created_at", monthAgo).order("planned_at"); if (data) S.rest = data; },
  };
  const timers = {};
  function reload(table) {
    clearTimeout(timers[table]);
    timers[table] = setTimeout(async () => { await reloaders[table](); safeRender(); }, 250);
  }

  function setupRealtime() {
    teardownRealtime();
    const hid = S.household?.id; if (!hid) return;
    S.channel = sb.channel("gezin-" + hid);
    for (const table of Object.keys(reloaders)) {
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
    if (S.agendaState === "off") return safeRender();
    try {
      const { data, error } = await sb.functions.invoke("agenda", { body: { days: 21 } });
      if (error) {
        const status = error.context?.status;
        S.agendaState = status === 403 ? "off" : status === 503 ? "notset" : "error";
      } else { S.agenda = data.events || []; S.agendaState = "ok"; }
    } catch (_) { S.agendaState = "error"; }
    safeRender();
  }

  function eventsOn(dayKey) {
    return S.agenda.filter((e) => {
      if (e.allDay) return e.start <= dayKey && dayKey < (e.end > e.start ? e.end : addDays(e.start, 1));
      return tzDayKey(new Date(e.start)) === dayKey;
    }).sort((a, b) => (a.allDay === b.allDay ? (a.start < b.start ? -1 : 1) : a.allDay ? -1 : 1));
  }

  // ── Routering & render ─────────────────────────────────────────
  function route() {
    const v = (location.hash || "#vandaag").slice(1);
    S.view = ["vandaag", "bakje", "taken", "rust"].includes(v) ? v : "vandaag";
    render();
  }
  window.addEventListener("hashchange", () => { if (S.me) route(); });

  function safeRender() {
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

  // ── Vandaag ────────────────────────────────────────────────────
  function openTasks() { return S.tasks.filter((t) => !t.done_at); }
  function myWeekMoment() {
    const ws = weekStart(), we = addDays(ws, 7);
    return S.rest.filter((r) => r.user_id === S.user.id && r.kind === "week" && r.planned_at)
      .filter((r) => { const k = tzDayKey(new Date(r.planned_at)); return k >= ws && k < we; })
      .sort((a, b) => (a.done_at ? 1 : 0) - (b.done_at ? 1 : 0))[0];
  }

  function viewVandaag() {
    const h = new Date().getHours();
    const greet = h < 12 ? "Goeiemorgen" : h < 18 ? "Goeiemiddag" : "Goeieavond";
    const d = new Date();
    const dateLine = new Intl.DateTimeFormat("nl-BE", { weekday: "long", day: "numeric", month: "long" }).format(d);
    const t = todayStr();
    const mine = (x) => !x.assignee || x.assignee === S.user.id;
    const late = openTasks().filter((x) => x.due_date && x.due_date < t && mine(x));
    const todayTasks = openTasks().filter((x) => x.due_date && x.due_date <= t)
      .sort((a, b) => (a.due_date < b.due_date ? -1 : 1));
    const wm = myWeekMoment();

    let nudges = "";
    if (S.inbox.length) nudges += nudge(`Er ${S.inbox.length === 1 ? "ligt 1 briefje" : `liggen ${S.inbox.length} briefjes`} in je bakje om te sorteren.`, "Sorteren", "go:bakje");
    if (late.length) nudges += nudge(`${late.length === 1 ? "1 taak is" : `${late.length} taken zijn`} over datum. Even herplannen of doorgeven?`, "Bekijken", "go:taken", "warn");
    if (!wm) nudges += nudge("Nog geen moment voor jezelf gepland deze week. Het mag klein zijn.", "Kies er één", "plan-rest", "lav");
    else if (!wm.done_at && tzDayKey(new Date(wm.planned_at)) === t) nudges += nudge(`Vandaag is jouw moment: <b>${esc(wm.activity)}</b> om ${fmtTime(new Date(wm.planned_at))}. Geniet ervan.`, "Bekijken", "go:rust", "lav");

    const busy = eventsOn(t).filter((e) => !e.allDay).length + todayTasks.length;
    const mini = busy >= 5 ? "Volle dag vandaag. Twee minuten ademen past er altijd tussen." : busy >= 2 ? "Even tussendoor: een minimoment voor jezelf?" : "Rustig dagje? Gun jezelf iets kleins.";

    return `${top(`${greet}, ${esc(firstName(S.me))}`, dateLine)}
      ${nudges}
      ${agendaCard()}
      <section class="card"><h2>Vandaag te doen <span class="count">${todayTasks.length || ""}</span></h2>
        ${todayTasks.length ? `<ul class="list">${todayTasks.slice(0, 6).map(taskItem).join("")}</ul>
          ${todayTasks.length > 6 ? `<a class="small" href="#taken">en nog ${todayTasks.length - 6} →</a>` : ""}`
          : `<p class="empty">Niets dringends vandaag. Fijn.</p>`}
      </section>
      <section class="card soft-lav"><h2>Minimoment</h2>
        <p class="small" style="margin:0 0 10px">${mini}</p>
        <div class="row"><button class="btn lav small" data-act="breathe">2 min ademen</button>
        <a class="btn ghost small" href="#rust" style="text-decoration:none;display:inline-flex;align-items:center">Iets anders kiezen</a></div>
      </section>`;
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

  // ── Taken ──────────────────────────────────────────────────────
  function whoHtml(t) {
    if (!t.assignee) return `<span class="muted">nog niemand</span> <button class="btn small ghost" style="min-height:28px;padding:2px 10px" data-act="take" data-id="${t.id}">Neem ik</button>`;
    const m = memberById(t.assignee);
    return `<span class="who"><span class="dot" style="background:${esc(m?.color || "#999")}"></span>${t.assignee === S.user.id ? "ik" : esc(firstName(m) || "?")}</span>`;
  }

  function taskItem(t) {
    const tday = todayStr();
    const late = t.due_date && t.due_date < tday && !t.done_at;
    const meta = [];
    if (t.due_date) meta.push(`<span class="badge ${late ? "late" : ""}">${fmtDay(t.due_date)}</span>`);
    if (t.size === "groot") meta.push(`<span class="badge groot">groot</span>`);
    if (t.photo_path) meta.push("📎");
    if (!t.done_at) meta.push(whoHtml(t));
    else { const by = memberById(t.done_by); meta.push(`<span class="muted">gedaan${by ? " door " + (t.done_by === S.user.id ? "mij" : esc(firstName(by))) : ""}</span>`); }
    return `<li class="item ${t.done_at ? "done" : ""}">
      <button class="check ${t.done_at ? "on" : ""}" data-act="toggle-task" data-id="${t.id}" aria-label="Afvinken"></button>
      <div class="main tap" data-act="edit-task" data-id="${t.id}"><div class="title">${esc(t.title)}</div><div class="meta">${meta.join("")}</div></div></li>`;
  }

  function viewTaken() {
    const seg = `<div class="seg"><button class="${S.takenTab === "taken" ? "on" : ""}" data-act="tab:taken">Taken</button>
      <button class="${S.takenTab === "boodschappen" ? "on" : ""}" data-act="tab:boodschappen">Boodschappen${S.shopping.filter((x) => !x.done).length ? ` (${S.shopping.filter((x) => !x.done).length})` : ""}</button></div>`;
    return top(S.takenTab === "taken" ? "Taken" : "Boodschappen", S.takenTab === "taken" ? "Groot en klein, zichtbaar voor jullie allebei." : "Gegroepeerd per afdeling in de winkel.") + seg +
      (S.takenTab === "taken" ? tasksBody() : shoppingBody());
  }

  function tasksBody() {
    const f = S.takenFilter;
    const chips = [["alles", "Alles"], ["mij", "Van mij"], ...others().map((m) => ["u:" + m.user_id, "Van " + esc(firstName(m))]), ["niemand", "Nog niemand"]]
      .map(([k, l]) => `<button class="chip ${f === k ? "on" : ""}" data-act="filter:${k}">${l}</button>`).join("");
    const pass = (t) => f === "alles" || (f === "mij" && t.assignee === S.user.id) || (f === "niemand" && !t.assignee) || (f.startsWith("u:") && t.assignee === f.slice(2));
    const open = openTasks().filter(pass);
    const t = todayStr(), wEnd = addDays(weekStart(), 7);
    const groups = [
      ["Over datum", open.filter((x) => x.due_date && x.due_date < t)],
      ["Vandaag", open.filter((x) => x.due_date === t)],
      ["Deze week", open.filter((x) => x.due_date && x.due_date > t && x.due_date < wEnd)],
      ["Later", open.filter((x) => x.due_date && x.due_date >= wEnd)],
      ["Zonder datum", open.filter((x) => !x.due_date)],
    ].filter(([, l]) => l.length);
    groups.forEach(([, l]) => l.sort((a, b) => (a.due_date || "9") < (b.due_date || "9") ? -1 : 1));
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
    ["Vlees, vis & veggie", ["kip", "gehakt", "vlees", "worst", "ham", "spek", "vis", "zalm", "tonijn", "kabeljauw", "burger", "balletjes", "tofu", "tempeh", "filet", "salami", "scampi", "garnaal", "kalkoen", "veggie", "quorn"]],
    ["Droge voeding", ["pasta", "spaghetti", "macaroni", "rijst", "meel", "bloem", "suiker", "zout", "peper", "olie", "azijn", "saus", "soep", "bouillon", "kruiden", "blik", "noten", "rozijn", "couscous", "linzen", "kikkererwt", "tomatenpuree", "passata", "ketchup", "mayo", "mosterd", "honing", "thee", "koffie", "chips", "tortilla", "wraps", "nootjes"]],
    ["Dranken", ["water", "spuitwater", "sap", "limonade", "bier", "wijn", "cola", "frisdrank", "siroop"]],
    ["Overige", []],
  ];
  const SECTION_ICON = { "Baby & kids": "🍼", "Diepvries": "🧊", "Drogisterij": "🧴", "Huishouden": "🧽", "Groenten & fruit": "🥕", "Brood & ontbijt": "🥖", "Zuivel & eieren": "🧀", "Vlees, vis & veggie": "🍗", "Droge voeding": "🥫", "Dranken": "🧃", "Overige": "🛒" };
  const SECTION_ORDER = ["Groenten & fruit", "Brood & ontbijt", "Zuivel & eieren", "Vlees, vis & veggie", "Droge voeding", "Diepvries", "Dranken", "Baby & kids", "Drogisterij", "Huishouden", "Overige"];

  function guessSection(name) {
    const n = " " + name.toLowerCase() + " ";
    for (const [sec, kws] of SECTIONS) {
      for (const kw of kws) if (n.includes(" " + kw)) return sec;
    }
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
          <button class="btn small ghost" data-act="sort-drop" data-id="${x.id}">Laat los</button>
        </div></div></li>`;
  }

  // ── Rust ───────────────────────────────────────────────────────
  const ACTIVITIES = ["📖 Boek lezen", "🧩 Puzzelen", "🧘 Yoga", "🛁 Bad nemen", "🚶 Wandeling"];
  const MINIS = [
    { key: "adem", ico: "🌬️", t: "Ademen", d: "2 minuten, rustig in en uit", min: 2, breathe: true },
    { key: "lezen", ico: "📖", t: "Even lezen", d: "10 minuten, één hoofdstuk", min: 10, msg: "Pak je boek. Niets anders hoeft nu." },
    { key: "rek", ico: "🧘", t: "Rek & strek", d: "5 minuten zachte yoga", min: 5, msg: "Strek je armen, rol je schouders, adem mee." },
    { key: "buiten", ico: "🌳", t: "Even naar buiten", d: "5 minuten in de tuin", min: 5, msg: "Frisse lucht. Kijk omhoog, voel de grond." },
    { key: "thee", ico: "🍵", t: "Thee in stilte", d: "5 minuten zonder scherm", min: 5, msg: "Warm kopje, telefoon weg. Gewoon zijn." },
    { key: "puzzel", ico: "🧩", t: "Puzzelstukjes", d: "10 minuten puzzelen", min: 10, msg: "Een paar stukjes leggen. Het hoeft niet af." },
  ];

  function viewRust() {
    const wm = myWeekMoment();
    const ws = weekStart(), we = addDays(ws, 7);
    const inWeek = (r) => { const k = tzDayKey(new Date(r.done_at || r.planned_at || r.created_at)); return k >= ws && k < we; };
    const myMinis = S.rest.filter((r) => r.user_id === S.user.id && r.kind === "mini" && r.done_at && inWeek(r));
    const weekDone = S.rest.filter((r) => r.user_id === S.user.id && r.kind === "week" && r.done_at && inWeek(r));

    let momentCard;
    if (wm && !wm.done_at) {
      const dt = new Date(wm.planned_at);
      momentCard = `<p style="margin:0 0 4px;font-size:1.15rem;font-weight:800">${esc(wm.activity)}</p>
        <p class="muted" style="margin:0 0 12px">${fmtDay(tzDayKey(dt))} om ${fmtTime(dt)} · ${wm.duration_min} min</p>
        <div class="row"><button class="btn lav small" data-act="rest-done" data-id="${wm.id}">Gedaan ✓</button>
        <button class="btn ghost small" data-act="rest-edit" data-id="${wm.id}">Verschuiven</button>
        <button class="btn ghost small" data-act="rest-skip" data-id="${wm.id}">Lukt niet deze week</button></div>`;
    } else if (wm && wm.done_at) {
      momentCard = `<p style="margin:0 0 10px">Je nam deze week tijd voor jezelf: <b>${esc(wm.activity)}</b>. Mooi zo. 🌿</p>
        <button class="btn ghost small" data-act="plan-rest">Nog een moment plannen</button>`;
    } else {
      momentCard = `<p style="margin:0 0 12px">Kies één moment voor jezelf deze week. Het mag klein zijn, en het mag schuiven.</p>
        <button class="btn lav" data-act="plan-rest">Plan mijn moment</button>`;
    }

    const partnerMoments = S.rest.filter((r) => r.user_id !== S.user.id && r.kind === "week" && r.planned_at && !r.done_at && inWeek(r));
    const partnerLine = partnerMoments.length ? `<p class="small muted" style="margin:12px 0 0">${partnerMoments.map((r) => `${esc(firstName(memberById(r.user_id)))} plande: ${esc(r.activity)} (${fmtDay(tzDayKey(new Date(r.planned_at)))})`).join("<br>")}</p>` : "";

    const total = myMinis.length + weekDone.length;
    const summary = total === 0 ? "Deze week nog niets. Dat is oké, er is altijd een volgende kleine kans."
      : `Deze week: ${weekDone.length ? `${weekDone.length} moment${weekDone.length > 1 ? "en" : ""} voor jezelf` : ""}${weekDone.length && myMinis.length ? " en " : ""}${myMinis.length ? `${myMinis.length} minimoment${myMinis.length > 1 ? "en" : ""}` : ""}. Elk moment telt.`;

    return `${top("Rust", "Kleine en grote momenten voor jezelf. Zonder moeten.")}
      <section class="card soft-lav"><h2>Jouw moment deze week</h2>${momentCard}${partnerLine}</section>
      <div class="section-title">Minimoment (2–10 min)</div>
      <div class="rest-grid">${MINIS.map((m) => `<button class="rest-tile" data-act="mini:${m.key}"><div class="ico">${m.ico}</div><div class="t">${m.t}</div><div class="d">${m.d}</div></button>`).join("")}</div>
      <section class="card soft-sage" style="margin-top:16px"><p style="margin:0">${summary}</p></section>`;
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

  // Dump
  let recog = null;
  function stopRecognition() { try { recog && recog.stop(); } catch (_) { /* */ } recog = null; }

  function openDump() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    let photoBlob = null;
    openSheet(`<h3>Hoofd leegmaken</h3>
      <p class="small muted" style="margin:0 0 10px">Schrijf, spreek in of fotografeer. Elke regel wordt een apart briefje in je bakje.</p>
      <textarea class="input" id="dump-text" placeholder="Turnzak wassen&#10;Cadeau voor feestje zaterdag&#10;Oma vragen voor woensdag…"></textarea>
      <div class="media-btns">
        ${SR ? `<button class="btn ghost" id="dump-mic" type="button">${ICON.mic} Inspreken</button>` : ""}
        <button class="btn ghost" id="dump-cam" type="button">${ICON.camera} Foto</button>
        <input type="file" id="dump-file" accept="image/*" capture="environment" hidden>
      </div>
      ${SR ? "" : `<p class="small muted">Tip: gebruik het microfoontje van je toetsenbord om in te spreken.</p>`}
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
      const file = sheet.querySelector("#dump-file");
      sheet.querySelector("#dump-cam").addEventListener("click", () => file.click());
      file.addEventListener("change", async () => {
        const f = file.files[0]; if (!f) return;
        photoBlob = await compressImage(f);
        const url = URL.createObjectURL(photoBlob);
        sheet.querySelector("#dump-preview").innerHTML = `<img class="photo-big" src="${url}" alt="foto">`;
      });
      sheet.querySelector("#dump-save").addEventListener("click", async (e) => {
        stopRecognition();
        const lines = ta.value.split("\n").map((l) => l.trim()).filter(Boolean);
        if (!lines.length && !photoBlob) { closeSheet(); return; }
        e.target.disabled = true; e.target.textContent = "Bewaren…";
        try {
          let photo_path = null;
          if (photoBlob) photo_path = await uploadPhoto(photoBlob);
          const rows = lines.length ? lines.map((text, i) => ({ text, photo_path: i === 0 ? photo_path : null })) : [{ text: null, photo_path }];
          const { error } = await sb.from("inbox_items").insert(rows);
          if (error) throw error;
          closeSheet();
          await reloaders.inbox_items(); render();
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
  function openTask(task, fromInbox) {
    const isNew = !task.id;
    const t = { title: "", notes: "", size: "klein", due_date: null, assignee: null, photo_path: null, ...task };
    const dateChips = [["", "Geen"], [todayStr(), "Vandaag"], [addDays(todayStr(), 1), "Morgen"], [nextSaturday(), "Weekend"], [nextMonday(), "Volgende week"]];
    const who = [...S.members.map((m) => [m.user_id, m.user_id === S.user.id ? "Ik" : firstName(m)]), ["", "Nog niemand"]];
    openSheet(`<h3>${isNew ? "Nieuwe taak" : "Taak"}</h3>
      <label class="lbl" for="t-title">Wat?</label><input class="input" id="t-title" value="${esc(t.title)}" autocomplete="off">
      <label class="lbl">Wanneer?</label>
      <div class="chips" id="t-dates">${dateChips.map(([v, l]) => `<button type="button" class="chip ${(t.due_date || "") === v ? "on" : ""}" data-v="${v}">${l}</button>`).join("")}</div>
      <input class="input" type="date" id="t-date" value="${t.due_date || ""}" style="margin-top:8px">
      <label class="lbl">Wie?</label>
      <div class="chips" id="t-who">${who.map(([v, l]) => `<button type="button" class="chip ${(t.assignee || "") === v ? "on" : ""}" data-v="${v}">${esc(l)}</button>`).join("")}</div>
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
      pick("#t-dates", (v) => { t.due_date = v || null; sh.querySelector("#t-date").value = v; });
      sh.querySelector("#t-date").addEventListener("change", (e) => { t.due_date = e.target.value || null; sh.querySelectorAll("#t-dates .chip").forEach((c) => c.classList.toggle("on", c.dataset.v === (t.due_date || ""))); });
      pick("#t-who", (v) => { t.assignee = v || null; });
      pick("#t-size", (v) => { t.size = v; });
      if (isNew) setTimeout(() => sh.querySelector("#t-title").focus(), 120);
      sh.querySelector("#t-save").addEventListener("click", async (e) => {
        const title = sh.querySelector("#t-title").value.trim();
        if (!title) { sh.querySelector("#t-title").focus(); return; }
        e.target.disabled = true;
        const row = { title, notes: sh.querySelector("#t-notes").value.trim() || null, size: t.size, due_date: t.due_date, assignee: t.assignee, photo_path: t.photo_path };
        const res = isNew ? await sb.from("tasks").insert(row) : await sb.from("tasks").update(row).eq("id", t.id);
        if (res.error) { e.target.disabled = false; return toast("Bewaren lukte niet."); }
        if (fromInbox) await sb.from("inbox_items").delete().eq("id", fromInbox.id);
        closeSheet(); await Promise.all([reloaders.tasks(), reloaders.inbox_items()]); render();
        toast(isNew ? (t.assignee && t.assignee !== S.user.id ? `Doorgegeven aan ${firstName(memberById(t.assignee))}.` : "Taak bewaard.") : "Bewaard.");
      });
      const del = sh.querySelector("#t-del");
      if (del) del.addEventListener("click", async () => {
        const copy = { ...S.tasks.find((x) => x.id === t.id) };
        await sb.from("tasks").delete().eq("id", t.id);
        closeSheet(); await reloaders.tasks(); render();
        toast("Taak verwijderd.", "Ongedaan maken", async () => {
          const { id, household_id, ...rest } = copy; await sb.from("tasks").insert({ id, ...rest }); await reloaders.tasks(); render();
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
        if (fromInbox) { await sb.from("inbox_items").delete().eq("id", fromInbox.id); await reloaders.inbox_items(); }
        closeSheet(); render();
        toast("Vergeet niet in Google Agenda op Opslaan te tikken.");
        setTimeout(loadAgenda, 20000);
      });
    });
  }

  // Rustmoment plannen
  function openPlanRest(existing) {
    const now = new Date();
    const p = existing
      ? { activity: existing.activity, day: tzDayKey(new Date(existing.planned_at)), time: fmtTime(new Date(existing.planned_at)), dur: existing.duration_min }
      : { activity: ACTIVITIES[0].slice(3), day: todayStr(), time: now.getHours() >= 20 ? "21:00" : "20:30", dur: 30 };
    const days = Array.from({ length: 7 }, (_, i) => addDays(todayStr(), i));
    const actLabels = ACTIVITIES.map((a) => a.slice(3));
    const custom = !actLabels.includes(p.activity);
    openSheet(`<h3>${existing ? "Moment verschuiven" : "Een moment voor jezelf"}</h3>
      <p class="small muted" style="margin:0">Kies wat je deugd doet. Het mag kort zijn.</p>
      <label class="lbl">Wat?</label>
      <div class="chips" id="r-act">${ACTIVITIES.map((a) => `<button type="button" class="chip lav ${p.activity === a.slice(3) ? "on" : ""}" data-v="${esc(a.slice(3))}">${a}</button>`).join("")}
        <button type="button" class="chip lav ${custom ? "on" : ""}" data-v="__eigen">✏️ Iets anders</button></div>
      <input class="input" id="r-custom" placeholder="Bv. muziek luisteren" value="${custom ? esc(p.activity) : ""}" ${custom ? "" : "hidden"} style="margin-top:8px">
      <label class="lbl">Wanneer?</label>
      <div class="chips" id="r-day">${days.map((d) => `<button type="button" class="chip lav ${p.day === d ? "on" : ""}" data-v="${d}">${fmtDay(d)}</button>`).join("")}</div>
      <div class="row" style="margin-top:8px"><input class="input" type="time" id="r-time" value="${p.time}" style="max-width:160px"></div>
      <label class="lbl">Hoe lang?</label>
      <div class="chips" id="r-dur">${[15, 30, 60, 90].map((m) => `<button type="button" class="chip lav ${p.dur === m ? "on" : ""}" data-v="${m}">${m} min</button>`).join("")}</div>
      <label class="row small" style="margin-top:16px;gap:10px"><input type="checkbox" id="r-cal" style="width:20px;height:20px"> Ook in de gezinsagenda zetten, zodat iedereen weet dat je dan even "bezet" bent</label>
      <button class="btn lav full" id="r-save" style="margin-top:16px">${existing ? "Verschuif" : "Plan het"}</button>`, (sh) => {
      const pick = (id, cb) => sh.querySelector(id).addEventListener("click", (e) => {
        const b = e.target.closest(".chip"); if (!b) return;
        sh.querySelectorAll(id + " .chip").forEach((c) => c.classList.toggle("on", c === b)); cb(b.dataset.v);
      });
      pick("#r-act", (v) => { const c = sh.querySelector("#r-custom"); c.hidden = v !== "__eigen"; if (v === "__eigen") { c.focus(); p.activity = c.value; } else p.activity = v; });
      sh.querySelector("#r-custom").addEventListener("input", (e) => { p.activity = e.target.value; });
      pick("#r-day", (v) => { p.day = v; });
      pick("#r-dur", (v) => { p.dur = Number(v); });
      sh.querySelector("#r-save").addEventListener("click", async (e) => {
        const activity = (p.activity || "").trim() || "Tijd voor mezelf";
        const time = sh.querySelector("#r-time").value || "20:30";
        const [y, mo, d] = p.day.split("-").map(Number); const [hh, mm] = time.split(":").map(Number);
        const planned = new Date(y, mo - 1, d, hh, mm);
        e.target.disabled = true;
        const row = { activity, planned_at: planned.toISOString(), duration_min: p.dur, kind: "week" };
        const res = existing ? await sb.from("rest_moments").update(row).eq("id", existing.id) : await sb.from("rest_moments").insert(row);
        if (res.error) { e.target.disabled = false; return toast("Bewaren lukte niet."); }
        if (sh.querySelector("#r-cal").checked) {
          const endD = new Date(planned.getTime() + p.dur * 60000);
          window.open(gcalLink({ title: `${firstName(S.me)}: ${activity} (me-time)`, details: "Even tijd voor mezelf 🌿", date: p.day, start: time, end: `${pad(endD.getHours())}:${pad(endD.getMinutes())}`, allDay: false }), "_blank", "noopener");
        }
        closeSheet(); await reloaders.rest_moments(); render();
        toast(existing ? "Verschoven. Flexibel is ook goed." : "Gepland. Dit moment is van jou.");
      });
    });
  }

  // Ademen en minimoment-timer
  let calmTimer = null, calmTick = null;
  function clearCalm() { clearInterval(calmTimer); clearTimeout(calmTimer); clearInterval(calmTick); calmTimer = null; calmTick = null; }
  function stopCalm() { clearCalm(); overlay.innerHTML = ""; }

  function startBreathing() {
    const total = 120; let left = total, phase = 0;
    overlay.innerHTML = `<div class="calm"><div class="phase" id="c-phase">Maak het je even gemakkelijk</div><div class="breath" id="c-ball"></div>
      <div class="muted" id="c-left">2:00</div><button class="btn ghost" id="c-stop">Stoppen</button></div>`;
    const ball = overlay.querySelector("#c-ball"), ph = overlay.querySelector("#c-phase"), lt = overlay.querySelector("#c-left");
    overlay.querySelector("#c-stop").addEventListener("click", () => { const did = total - left; stopCalm(); if (did >= 30) logMini("Ademen"); });
    const cycle = () => {
      if (!calmTick) return;
      if (phase % 2 === 0) { ph.textContent = "Adem in…"; ball.style.transition = "transform 4s ease-in-out"; ball.style.transform = "scale(1)"; calmTimer = setTimeout(() => { phase++; cycle(); }, 4000); }
      else { ph.textContent = "En rustig uit…"; ball.style.transition = "transform 6s ease-in-out"; ball.style.transform = "scale(.55)"; calmTimer = setTimeout(() => { phase++; cycle(); }, 6000); }
    };
    calmTick = setInterval(() => {
      left--; lt.textContent = `${Math.floor(left / 60)}:${pad(left % 60)}`;
      if (left <= 0) finishCalm("Ademen", "Goed gedaan. Wat voel je nu?");
    }, 1000);
    calmTimer = setTimeout(cycle, 1500);
  }

  function startMini(m) {
    let left = m.min * 60;
    overlay.innerHTML = `<div class="calm"><div style="font-size:3rem">${m.ico}</div><div class="phase">${esc(m.t)}</div>
      <p class="muted" style="max-width:320px;margin:0">${esc(m.msg)}</p><div class="clock" id="c-left">${m.min}:00</div>
      <div class="row" style="justify-content:center"><button class="btn lav" id="c-done">Klaar</button><button class="btn ghost" id="c-stop">Stoppen</button></div></div>`;
    const lt = overlay.querySelector("#c-left");
    calmTick = setInterval(() => {
      left--; lt.textContent = `${Math.floor(left / 60)}:${pad(left % 60)}`;
      if (left <= 0) { chime(); finishCalm(m.t, "De tijd is om. Neem rustig de draad weer op."); }
    }, 1000);
    overlay.querySelector("#c-done").addEventListener("click", () => finishCalm(m.t, "Mooi. Elk moment telt."));
    overlay.querySelector("#c-stop").addEventListener("click", stopCalm);
  }

  function finishCalm(activity, msg) {
    clearCalm();
    logMini(activity);
    overlay.innerHTML = `<div class="calm"><div style="font-size:3rem">🌿</div><div class="phase">${esc(msg)}</div><button class="btn" id="c-close">Terug</button></div>`;
    overlay.querySelector("#c-close").addEventListener("click", () => { overlay.innerHTML = ""; render(); });
  }

  async function logMini(activity) {
    await sb.from("rest_moments").insert({ activity, kind: "mini", done_at: new Date().toISOString(), duration_min: 5 });
    await reloaders.rest_moments(); safeRender();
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

  // Instellingen
  function openSettings() {
    const code = S.household?.join_code || "";
    const shareText = `Doe mee in onze gezinsapp Rustpunt: ${location.origin + location.pathname}\nMaak een account en kies "Ik heb een gezinscode": ${code}`;
    const agendaTxt = { ok: "Gekoppeld ✓ (enkel lezen)", loading: "Laden…", off: "Nog niet gekoppeld", notset: "Geheim adres ontbreekt nog", error: "Tijdelijk niet bereikbaar" }[S.agendaState];
    openSheet(`<h3>Instellingen</h3>
      <label class="lbl" for="s-name">Jouw naam</label>
      <div class="quick-add"><input class="input" id="s-name" value="${esc(S.me.display_name)}"><button class="btn" id="s-name-save">Bewaar</button></div>
      <label class="lbl">Gezinscode</label>
      <div class="spread"><span class="code">${esc(code)}</span><button class="btn small" id="s-share">Deel met je partner</button></div>
      <p class="small muted" style="margin:4px 0 0">Wie deze code heeft én een account maakt, ziet jullie gezinsgegevens. Deel ze dus enkel met je partner.</p>
      <label class="lbl">Gezinsagenda</label><p style="margin:0">${agendaTxt}</p>
      <label class="lbl">Op je startscherm zetten</label>
      <p class="small" style="margin:0"><b>Android (Chrome):</b> menu ⋮ → <i>Toevoegen aan startscherm</i>.<br><b>iPhone (Safari):</b> deelknop → <i>Zet op beginscherm</i>.<br><b>Chromebook:</b> in de adresbalk op het installeer-icoontje klikken.</p>
      <label class="lbl">Gezin</label>
      <p class="small" style="margin:0">${S.members.map((m) => `<span class="who" style="margin-right:12px"><span class="dot" style="background:${esc(m.color)}"></span>${esc(m.display_name)}</span>`).join("")}</p>
      <button class="btn ghost full" id="s-out" style="margin-top:20px">Uitloggen</button>`, (sh) => {
      sh.querySelector("#s-name-save").addEventListener("click", async () => {
        const v = sh.querySelector("#s-name").value.trim(); if (!v) return;
        await sb.from("members").update({ display_name: v }).eq("user_id", S.user.id);
        await loadAll(); closeSheet(); render(); toast("Naam aangepast.");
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
        closeSheet(); await reloaders.shopping_items(); render();
      });
      sh.querySelector("#sec-del").addEventListener("click", async () => {
        await sb.from("shopping_items").delete().eq("id", item.id); closeSheet(); await reloaders.shopping_items(); render();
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
    clearTimeout(toastTimer); toastTimer = setTimeout(() => el.remove(), actionLabel ? 6000 : 3200);
  }

  // ── Klikken & formulieren ──────────────────────────────────────
  root.addEventListener("click", async (e) => {
    const el = e.target.closest("[data-act]"); if (!el) return;
    const act = el.dataset.act, id = el.dataset.id;
    if (act.startsWith("go:")) { location.hash = act.slice(3); return; }
    if (act.startsWith("tab:")) { S.takenTab = act.slice(4); return render(); }
    if (act.startsWith("filter:")) { S.takenFilter = act.slice(7); return render(); }
    if (act.startsWith("mini:")) { const m = MINIS.find((x) => x.key === act.slice(5)); return m.breathe ? startBreathing() : startMini(m); }
    switch (act) {
      case "dump": return openDump();
      case "settings": return openSettings();
      case "breathe": return startBreathing();
      case "plan-rest": return openPlanRest();
      case "new-event": return openEvent();
      case "agenda-retry": S.agendaState = "loading"; render(); return loadAgenda();
      case "toggle-done": S.showDone = !S.showDone; return render();
      case "edit-task": return openTask(S.tasks.find((x) => x.id === id));
      case "toggle-task": {
        const t = S.tasks.find((x) => x.id === id); if (!t) return;
        const done = !t.done_at;
        t.done_at = done ? new Date().toISOString() : null; t.done_by = done ? S.user.id : null; render();
        await sb.from("tasks").update({ done_at: t.done_at, done_by: t.done_by }).eq("id", id);
        if (done) toast("Afgevinkt. Weer iets minder in je hoofd.");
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
        await Promise.all([reloaders.inbox_items(), reloaders.shopping_items()]); render();
        return toast(names.length > 1 ? `${names.length} boodschappen toegevoegd.` : "Op de boodschappenlijst.");
      }
      case "sort-event": { const x = S.inbox.find((y) => y.id === id); return openEvent({ title: x.text || "" }, x); }
      case "sort-drop": {
        const x = S.inbox.find((y) => y.id === id);
        S.inbox = S.inbox.filter((y) => y.id !== id); render();
        await sb.from("inbox_items").delete().eq("id", id);
        return toast("Losgelaten.", "Ongedaan maken", async () => {
          await sb.from("inbox_items").insert({ text: x.text, photo_path: x.photo_path }); await reloaders.inbox_items(); render();
        });
      }
      case "view-photo": { const p = el.dataset.photo; return openSheet(`<img class="photo-big" data-photo="${esc(p)}" alt="foto"><button class="btn ghost full" style="margin-top:12px" id="ph-close">Sluiten</button>`, (sh) => sh.querySelector("#ph-close").addEventListener("click", closeSheet)); }
      case "rest-done": {
        await sb.from("rest_moments").update({ done_at: new Date().toISOString() }).eq("id", id);
        await reloaders.rest_moments(); render(); return toast("Fijn dat je dit voor jezelf deed. 🌿");
      }
      case "rest-edit": return openPlanRest(S.rest.find((r) => r.id === id));
      case "rest-skip": {
        await sb.from("rest_moments").delete().eq("id", id);
        await reloaders.rest_moments(); render(); return toast("Geen probleem. Volgende week een nieuwe kans.");
      }
    }
  });

  // Klikken binnen de nudges op Vandaag die buiten root vallen? (niet nodig) — formulieren:
  root.addEventListener("submit", async (e) => {
    const form = e.target.closest("form[data-form]"); if (!form) return;
    e.preventDefault();
    if (form.dataset.form === "quick-task") {
      const input = form.querySelector("input"); const title = input.value.trim(); if (!title) return;
      input.value = "";
      const assignee = S.takenFilter === "mij" ? S.user.id : S.takenFilter.startsWith("u:") ? S.takenFilter.slice(2) : null;
      await sb.from("tasks").insert({ title, assignee });
      await reloaders.tasks(); render();
      root.querySelector('form[data-form="quick-task"] input')?.focus();
    }
    if (form.dataset.form === "quick-shop") {
      const input = form.querySelector("input"); const names = input.value.split(/[,;]/).map((s) => s.trim()).filter(Boolean); if (!names.length) return;
      input.value = "";
      await sb.from("shopping_items").insert(names.map((name) => ({ name, section: guessSection(name) })));
      await reloaders.shopping_items(); render();
      root.querySelector('form[data-form="quick-shop"] input')?.focus();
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
