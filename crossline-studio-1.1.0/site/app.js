"use strict";
/* CROSSLINE STUDIO v6 — cœur : config, état, connexion, données, temps réel, routeur, accueil, annonces
   Fichiers : fx.js (effets/utilitaires) · app.js (ce fichier) · chat.js (messagerie) · ui.js (profil, paramètres, admin, palette, démarrage) */

/* ====================== CONFIG ====================== */
const SUPABASE_URL = "https://qjchjkjwdhaqfuxawxhs.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFqY2hqa2p3ZGhhcWZ1eGF3eGhzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc3MTcwMjIsImV4cCI6MjExMzI5MzAyMn0.CHu6DCSVMNt6pXUpAvk_3Vgvyvk23xfVQ52DS3B1g6g";
const SUPABASE_CDN = "vendor/supabase.js";
const CONFIGURED = !SUPABASE_URL.includes("YOUR_PROJECT") && !SUPABASE_ANON_KEY.includes("YOUR_SUPABASE");
// Sans clés Supabase (ou avec ?demo dans l'URL) le site tourne en mode démo, 100 % local, pour tester le design.
const DEMO = !CONFIGURED || new URLSearchParams(location.search).has("demo");

const CATEGORIES = ["UI Maker", "SFX Maker", "VFX Designer", "Blender Designer", "Builder", "Scripter / Programmer", "Animator", "GFX Designer", "3D Modeler", "Map Designer", "Game Designer", "Autre"];
const THEMES = [
  { id: "sombre", name: "Sombre", desc: "Ardoise", bg: "#1b1d22", panel: "#23262d", accent: "#f2b33d" },
  { id: "clair", name: "Clair", desc: "Papier blanc", bg: "#eef0f3", panel: "#ffffff", accent: "#2f54d6" },
  { id: "noel", name: "Noël", desc: "Sapin et rouge", bg: "#10251d", panel: "#173228", accent: "#d8454a" },
];
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === "x" ? r : (r & 3 | 8)).toString(16); }));

/* ====================== PRÉFÉRENCES ====================== */
const PREFS_KEY = "nexus_talents_prefs_v6";
const DEF_PREFS = { theme: "sombre", siteBgUrl: "", chatBgUrl: "", siteBlur: 18, chatBlur: 12, veil: 55, snow: false, snowDensity: 60, reduceMotion: false, compact: false, sounds: true, desktopNotif: false, enterToSend: true, showOnline: true, stayLoggedIn: true, _t: 0 };
const LOCAL_ONLY = ["stayLoggedIn", "desktopNotif"]; // pas synchronisés entre appareils
function loadPrefs() {
  try {
    const cur = JSON.parse(localStorage.getItem(PREFS_KEY) || "null");
    if (cur) return { ...DEF_PREFS, ...cur };
    const old = JSON.parse(localStorage.getItem("nexus_talents_prefs_v42") || localStorage.getItem("nexus_talents_prefs_v4") || "{}");
    return { ...DEF_PREFS, siteBgUrl: old.siteBgUrl || "", chatBgUrl: old.chatBgUrl || "", siteBlur: old.siteBlur === false ? 0 : 18, chatBlur: old.chatBlur === false ? 0 : 12, stayLoggedIn: old.stayLoggedIn !== false, theme: old.theme || "sombre" };
  } catch { return { ...DEF_PREFS }; }
}
let prefs = loadPrefs();
function savePrefs(sync = true) {
  prefs._t = Date.now();
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch { /* stockage bloqué */ }
  if (sync) syncPrefsSoon();
}
const syncPrefsSoon = debounce(async () => {
  if (!S.user || !S.schemaOk || !db) return;
  const out = { ...prefs }; LOCAL_ONLY.forEach(k => delete out[k]);
  const { error } = await db.from("profiles").update({ settings: out }).eq("id", S.user.id);
  if (error) console.warn("Synchro des réglages impossible :", error.message);
}, 1200);

const xmasSeason = () => { const d = new Date(); return d.getMonth() === 11 || (d.getMonth() === 0 && d.getDate() <= 6); };
// les anciens thèmes enregistrés retombent sur le plus proche
const themeId = () => THEMES.some(t => t.id === prefs.theme) ? prefs.theme : /christmas|noel/.test(prefs.theme) ? "noel" : "sombre";
const safeUrl = u => /^(https?:\/\/|blob:|data:image\/)/i.test(u || "") ? u.replace(/["\\\n\r]/g, "") : "";

function applyAppearance() {
  const t = themeId(), b = document.body, root = document.documentElement;
  b.dataset.theme = t;
  b.classList.toggle("compact", !!prefs.compact);
  b.classList.toggle("reduce-motion", !!prefs.reduceMotion);
  root.style.setProperty("--site-blur", prefs.siteBlur + "px");
  root.style.setProperty("--chat-blur", prefs.chatBlur + "px");
  root.style.setProperty("--veil", String(prefs.veil / 100));
  const sb = window.clBg ? safeUrl(prefs.siteBgUrl) : "", cb = safeUrl(prefs.chatBgUrl);
  $("#site-bg").style.backgroundImage = sb ? `url("${sb}")` : ""; $("#site-bg").classList.toggle("has", !!sb);
  $("#chat-bg").style.backgroundImage = cb ? `url("${cb}")` : ""; $("#chat-bg").classList.toggle("has", !!cb);
  Snow.set(prefs.snow, prefs.snowDensity);
  $("#meta-theme").content = getComputedStyle(b).getPropertyValue("--bg0").trim() || "#1b1d22";
  if (typeof syncSettingsUI === "function") syncSettingsUI();
}
const readyQueue = [];
const onReady = fn => readyQueue.push(fn); // exécuté une fois connecté
function setTheme(id) {
  const go = () => { prefs.theme = id; savePrefs(); applyAppearance(); };
  if (document.startViewTransition && !reducedMotion()) document.startViewTransition(go); else go();
}

/* ====================== ÉTAT ====================== */
let db = null;
const S = {
  user: null, profile: null, booting: false, route: "home", routeArgs: [],
  profiles: new Map(), posts: new Map(), ratings: new Map(), ratingIdx: new Map(), convs: new Map(), msgs: new Map(), reports: new Map(),
  activeConv: null, hasOlder: false, editing: null, fabCount: 0, tmpN: 0,
  online: new Set(), typing: new Map(), favs: new Set(), activity: [], seen: 0, fresh: new Set(),
  filter: { q: "", cat: "", avail: "", sort: "recent", fav: false }, limit: 12,
  channel: null, live: "off", poll: null, lastRefresh: 0, hadDisconnect: false, schemaOk: true, rtab: "open", profileId: null, ptab: "posts",
  draft: { title: "", category: "", description: "", busy: false, image: null, url: "" }, editPost: null, editImg: { file: null, remove: false },
};
function resetState() {
  Object.assign(S, { user: null, profile: null, profiles: new Map(), posts: new Map(), ratings: new Map(), ratingIdx: new Map(), convs: new Map(), msgs: new Map(), reports: new Map(), activeConv: null, online: new Set(), typing: new Map(), favs: new Set(), collabs: new Map(), activity: [], seen: 0, fresh: new Set(), limit: 12, hadDisconnect: false, schemaOk: true });
}
const me = () => S.user?.id;
// Mode admin : éteint par défaut, à activer depuis le menu du compte.
const adminMode = () => { try { return sessionStorage.getItem("cl-admin-mode") === "1"; } catch { return false; } };
const isAdmin = () => !!S.profile?.is_admin && adminMode();
const prof = id => S.profiles.get(id) || { id, display_name: "Créateur", roblox_username: "", skills: [] };
const nameOf = id => prof(id).display_name || "Créateur";
const initial = p => (p?.display_name || "?").trim()[0]?.toUpperCase() || "?";
const avatar = (p, cls = "") => {
  const id = p?.id || "";
  return html`<span class="av ${cls} ${S.online.has(id) ? "online" : ""}" data-uid="${id}">${p?.avatar_url ? html`<img src="${p.avatar_url}" alt="" loading="lazy">` : initial(p)}</span>`;
};
function renderOnlineDots() {
  $$(".av[data-uid]").forEach(el => el.classList.toggle("online", S.online.has(el.dataset.uid)));
  if (S.route === "messages") updateChatHeader();
}
function rebuildRatingIdx() {
  S.ratingIdx = new Map();
  for (const r of S.ratings.values()) { const a = S.ratingIdx.get(r.target_user_id) || []; a.push(r); S.ratingIdx.set(r.target_user_id, a); }
}
function ratingOf(uid) {
  const l = S.ratingIdx.get(uid) || [];
  return { count: l.length, avg: l.length ? l.reduce((s, r) => s + r.stars, 0) / l.length : 0, list: l };
}
const ratingHtml = uid => { const r = ratingOf(uid); return r.count ? html`<span class="rating">${ico("star")} ${r.avg.toFixed(1)} <em>(${r.count})</em></span>` : html`<span class="rating none">${ico("star")} Pas noté</span>`; };
const starsHtml = n => html`<span class="stars" aria-label="${n} sur 5">${[1, 2, 3, 4, 5].map(i => html`<svg class="i ${i <= n ? "" : "off"}"><use href="#i-star"/></svg>`)}</span>`;
const hash = s => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); };

/* ====================== BACKEND (Supabase ou démo) ====================== */
function loadScript(src) {
  return new Promise((res, rej) => { const s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = () => rej(new Error("Impossible de charger " + src)); document.head.append(s); });
}
const authStorage = {
  // Dans l'application Windows, la session est chiffrée par Windows avant d'être écrite sur le disque.
  getItem: async k => { try { const [a, b] = prefs.stayLoggedIn ? [localStorage, sessionStorage] : [sessionStorage, localStorage]; const v = a.getItem(k) ?? b.getItem(k); return v?.startsWith("enc:") ? await window.clApp?.unseal(v) ?? null : v; } catch { return null; } },
  setItem: async (k, v) => { try { v = await window.clApp?.seal(v) ?? v; const [a, b] = prefs.stayLoggedIn ? [localStorage, sessionStorage] : [sessionStorage, localStorage]; a.setItem(k, v); b.removeItem(k); } catch { /* ignore */ } },
  removeItem: k => { try { localStorage.removeItem(k); sessionStorage.removeItem(k); } catch { /* ignore */ } },
};
async function loadBackend() {
  if (DEMO) { await loadScript("demo-backend.js"); db = window.createDemoClient(); return; }
  if (!window.supabase) await loadScript(SUPABASE_CDN);
  db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storage: authStorage }, realtime: { params: { eventsPerSecond: 20 } } });
}

/* ====================== CONNEXION ====================== */
function showAuth(msg = "") {
  $("#app").hidden = true; $("#auth").hidden = false; $("#auth-msg").textContent = msg;
  $("#google-btn").hidden = DEMO; $("#demo-btn").hidden = !DEMO;
  const hint = $("#auth-hint");
  hint.hidden = !DEMO;
  if (DEMO) hint.textContent = CONFIGURED ? "Mode démo activé par l'adresse (?demo). Rien n'est envoyé à Supabase." : "Supabase n'est pas configuré : le site tourne en mode démo, entièrement dans ton navigateur. Remplis SUPABASE_URL et SUPABASE_ANON_KEY dans app.js pour passer en vrai.";
  $("#auth-stay").checked = prefs.stayLoggedIn;
}
async function signIn(btn) {
  prefs.stayLoggedIn = $("#auth-stay").checked; savePrefs(false);
  btn.classList.add("loading");
  const { error } = await db.auth.signInWithOAuth({ provider: "google", options: { redirectTo: location.origin + location.pathname + (DEMO && CONFIGURED ? "?demo" : "") } });
  btn.classList.remove("loading");
  if (error) $("#auth-msg").textContent = niceError(error);
}
async function logout() {
  Call.leave();
  try { await db.auth.signOut(); } catch { /* ignore */ }
  teardown();
  location.reload(); // repart propre (abonnements temps réel, appels)
}
function teardown() {
  stopRealtime(); resetState();
  $$("dialog[open]").forEach(d => d.close());
  S.activeConv = null; document.title = "Crossline Studio"; history.replaceState(null, "", location.pathname + location.search);
  showAuth();
}

async function boot(authUser) {
  if (S.booting || S.user?.id === authUser.id) return;
  S.booting = true;
  try {
    S.user = authUser;
    $("#auth").hidden = true; $("#app").hidden = false;
    renderSkeletons();
    await loadProfile();
    applyRemoteSettings(S.profile.settings);
    try { S.favs = new Set(JSON.parse(localStorage.getItem("nexus_favs_" + me()) || "[]")); } catch { S.favs = new Set(); }
    await Promise.all([fetchPosts(), fetchRatings(), fetchConvs()]);
    await fetchCollabs();
    startRealtime();
    updateChrome();
    route();
    maybeOnboard();
    readyQueue.splice(0).forEach(fn => fn());
  } catch (e) {
    console.error(e); toast(niceError(e), { type: "err", ttl: 6000 });
  } finally { S.booting = false; }
}
async function loadProfile() {
  let { data } = await db.from("profiles").select("*").eq("id", me()).maybeSingle();
  if (!data) {
    const guess = (S.user.user_metadata?.full_name || S.user.email?.split("@")[0] || "").slice(0, 32);
    const r = await db.from("profiles").insert({ id: me(), display_name: guess, roblox_username: "", onboarding_completed: false }).select().single();
    data = r.data;
    if (!data) data = (await db.from("profiles").select("*").eq("id", me()).maybeSingle()).data; // créé entre-temps par le trigger
  }
  if (!data) throw new Error("Impossible de charger ton profil. As-tu exécuté supabase.sql ?");
  S.profile = data; S.profiles.set(data.id, data);
  S.schemaOk = "bio" in data && "settings" in data;
}
function applyRemoteSettings(rs) {
  if (!rs || typeof rs !== "object" || !(rs._t > (prefs._t || 0))) return;
  const keep = {}; LOCAL_ONLY.forEach(k => keep[k] = prefs[k]);
  prefs = { ...DEF_PREFS, ...rs, ...keep };
  savePrefs(false); applyAppearance();
}
function maybeOnboard() {
  if (S.profile.onboarding_completed && S.profile.display_name) return;
  $("#onboard-name").value = S.profile.display_name || S.user.user_metadata?.full_name || "";
  $("#onboard-roblox").value = S.profile.roblox_username || "";
  renderSkillChips($("#onboard-skills"), S.profile.skills || []);
  openDlg("#dlg-onboard");
}

/* ====================== DONNÉES ====================== */
async function ensureProfiles(ids, force = false) {
  const need = [...new Set(ids)].filter(id => id && (force || !S.profiles.has(id)));
  if (!need.length) return;
  const { data } = await db.from("profiles").select("*").in("id", need);
  (data || []).forEach(p => S.profiles.set(p.id, me() === p.id ? { ...p } : p));
}
async function fetchPosts() {
  const { data, error } = await db.from("posts").select("*").order("created_at", { ascending: false }).limit(300);
  if (error) { toast(niceError(error), { type: "err" }); return; }
  S.posts = new Map((data || []).map(p => [p.id, p]));
  await ensureProfiles((data || []).map(p => p.user_id));
}
async function fetchRatings() {
  const { data } = await db.from("ratings").select("*").order("created_at", { ascending: false });
  S.ratings = new Map((data || []).map(r => [r.id, r])); rebuildRatingIdx();
  await ensureProfiles((data || []).map(r => r.reviewer_id));
}
async function refreshAll(quiet = false) {
  if (!S.user || Date.now() - S.lastRefresh < 2500) return;
  S.lastRefresh = Date.now();
  try {
    await Promise.all([fetchPosts(), fetchRatings(), fetchConvs()]);
    if (S.activeConv) await loadMessages(S.activeConv, { merge: true });
    if (isAdmin()) await fetchReports();
    await fetchCollabs();
    renderCurrent();
    if (!quiet) toast("Données mises à jour", { type: "ok", ttl: 1800 });
  } catch (e) { console.warn(e); }
}

/* ====================== TEMPS RÉEL ====================== */
function setLive(status) {
  const pill = $("#live-pill"); S.live = status === "SUBSCRIBED" ? "on" : "off";
  pill.classList.toggle("off", S.live === "off"); pill.classList.toggle("demo", DEMO && S.live === "on");
  $("span", pill).textContent = S.live === "off" ? "Reconnexion…" : DEMO ? "Démo en direct" : "En direct";
}
function startRealtime() {
  stopRealtime();
  const ch = db.channel("nexus-live", { config: { presence: { key: me() }, broadcast: { self: false } } });
  const pg = (table, cb) => ch.on("postgres_changes", { event: "*", schema: "public", table }, cb);
  pg("posts", onPostChange); pg("ratings", onRatingChange); pg("profiles", onProfileChange); pg("messages", onMessageChange); pg("conversation_members", onMemberChange); pg("conversations", () => refreshConvsSoon()); pg("collaborations", onCollabChange);
  if (isAdmin()) pg("message_reports", onReportChange);
  ch.on("presence", { event: "sync" }, () => { S.online = new Set(Object.keys(ch.presenceState())); renderOnlineDots(); });
  ch.on("broadcast", { event: "typing" }, ({ payload }) => onTyping(payload));
  ch.subscribe(async status => {
    setLive(status);
    if (status === "SUBSCRIBED") {
      if (prefs.showOnline) { try { await ch.track({ id: me(), t: Date.now() }); } catch { /* ignore */ } }
      if (S.hadDisconnect) { S.hadDisconnect = false; refreshAll(true); }
    } else if (/ERROR|TIMED_OUT|CLOSED/.test(status)) S.hadDisconnect = true;
  });
  S.channel = ch;
  S.poll = setInterval(() => { if (S.live !== "on") refreshAll(true); }, 12000);
}
function stopRealtime() {
  if (S.channel && db) { try { db.removeChannel(S.channel); } catch { /* ignore */ } }
  S.channel = null; clearInterval(S.poll); S.live = "off";
}
async function onPostChange(p) {
  if (p.eventType === "DELETE") { if (S.posts.delete(p.old?.id)) renderCurrent(); return; }
  const row = p.new, existed = S.posts.has(row.id);
  await ensureProfiles([row.user_id]);
  S.posts.set(row.id, { ...S.posts.get(row.id), ...row });
  if (p.eventType === "INSERT" && !existed) {
    S.fresh.add(row.id); setTimeout(() => S.fresh.delete(row.id), 6000);
    if (row.user_id !== me()) {
      const n = nameOf(row.user_id);
      addActivity({ kind: "post", text: `${n} a publié une annonce`, sub: row.title, route: "post/" + row.id });
      toast(`${n} vient de publier « ${row.title} »`, { icon: "bell", ttl: 5200, action: "Voir", onAction: () => go("post/" + row.id) });
    }
  }
  renderCurrent();
  if (S.fresh.has(row.id)) requestAnimationFrame(() => $$(`.post-card[data-id="${row.id}"]`).forEach(el => el.classList.add("flash")));
}
function onRatingChange(p) {
  if (p.eventType === "DELETE") S.ratings.delete(p.old?.id); else S.ratings.set(p.new.id, p.new);
  rebuildRatingIdx();
  const r = p.new;
  if (r && p.eventType !== "DELETE") {
    ensureProfiles([r.reviewer_id]).then(() => {
      if (r.target_user_id === me() && r.reviewer_id !== me()) {
        const n = nameOf(r.reviewer_id);
        addActivity({ kind: "rating", text: `${n} t'a donné ${r.stars} ★`, sub: r.comment || "", route: "profile" });
        toast(`${n} t'a noté ${r.stars}/5`, { icon: "star", type: "ok" }); if (prefs.sounds) blip(1040);
      }
      renderCurrent();
    });
  } else renderCurrent();
}
function onProfileChange(p) {
  if (p.eventType === "DELETE") return;
  const row = p.new;
  if (row.id === me()) {
    S.profile = { ...S.profile, ...row }; S.profiles.set(row.id, S.profile);
    if (row.settings) applyRemoteSettings(row.settings);
    updateChrome();
  } else if (S.profiles.has(row.id)) S.profiles.set(row.id, { ...S.profiles.get(row.id), ...row });
  else return;
  renderCurrent(); renderConvList(); if (S.activeConv) updateChatHeader();
}
function onReportChange(p) {
  if (p.eventType === "DELETE") S.reports.delete(p.old?.id);
  else {
    const isNew = !S.reports.has(p.new.id); S.reports.set(p.new.id, p.new);
    ensureProfiles([p.new.reporter_id, p.new.reported_user_id]).then(renderAdmin);
    if (isNew && p.eventType === "INSERT") { addActivity({ kind: "report", text: "Nouveau signalement", sub: p.new.reason, route: "admin" }); toast("Nouveau signalement à traiter", { icon: "flag" }); }
  }
  updateBadges(); renderAdmin();
}

/* ====================== CHROME (badges, avatar, titre) ====================== */
function updateChrome() {
  const p = S.profile; if (!p) return;
  const av = avatar(p).toString().replace(' data-uid="' + p.id + '"', "");
  $("#rail-av").innerHTML = p.avatar_url ? `<img src="${esc(p.avatar_url)}" alt="">` : esc(initial(p));
  $("#top-av").innerHTML = $("#rail-av").innerHTML;
  $("#rail-name").textContent = p.display_name || "Mon profil";
  $("#cl-mode").classList.toggle("hidden", !p.is_admin);
  $("#cl-mode").textContent = adminMode() ? "Quitter le mode admin" : "Activer le mode admin";
  $("#rail-sub").textContent = window.clRank || (p.is_admin ? "Administrateur" : "Membre");
  $("#nav-admin").classList.toggle("hidden", !isAdmin());
  updateBadges(); moveIndicator();
}
function updateBadges() {
  const unread = [...S.convs.values()].reduce((n, c) => n + (c.unread || 0), 0);
  [$("#badge-messages"), $("#badge-messages-m")].forEach(b => { b.textContent = unread > 99 ? "99+" : unread; b.classList.toggle("hidden", !unread); });
  const open = [...S.reports.values()].filter(r => r.status === "open").length;
  const asks = incomingRequests().length;
  [$("#badge-collabs"), $("#badge-collabs-m")].forEach(b => { b.textContent = asks; b.classList.toggle("hidden", !asks); });
  $("#badge-admin").textContent = open; $("#badge-admin").classList.toggle("hidden", !open);
  document.title = (unread ? `(${unread}) ` : "") + "Crossline Studio";
}
function moveIndicator() {
  const on = $(".rail-nav .nav-item.on"), ind = $("#nav-indicator");
  if (!on || !on.offsetHeight) { ind.style.opacity = 0; return; }
  ind.style.height = on.offsetHeight + "px"; ind.style.transform = `translateY(${on.offsetTop}px)`; ind.style.opacity = 1;
}
addEventListener("resize", debounce(moveIndicator, 120));

/* ====================== ROUTEUR ====================== */
const TITLES = { home: "Accueil", publish: "Publier", mine: "Mes annonces", messages: "Messages", collabs: "Collaborateurs", profile: "Profil", settings: "Paramètres", admin: "Modération" };
const ENTER = {};
function parseHash() {
  const h = location.hash;
  if (!h.startsWith("#/")) return { name: "home", args: [] };
  const [name, ...args] = h.slice(2).split("/").map(decodeURIComponent);
  return { name: name || "home", args };
}
function go(path = "") { const h = "#/" + path; if (location.hash === h) route(); else location.hash = h; }
addEventListener("hashchange", () => route());
function route() {
  if (!S.user) return;
  const { name, args } = parseHash();
  if (name === "post") { history.replaceState(null, "", location.pathname + location.search + "#/"); showView("home"); openPost(args[0]); return; }
  let view = TITLES[name] ? name : "home";
  if (view === "admin" && !isAdmin()) view = "home";
  showView(view, args);
}
function showView(name, args = []) {
  const changed = S.route !== name;
  S.route = name; S.routeArgs = args; document.body.dataset.route = name;
  $$(".view").forEach(v => v.classList.toggle("active", v.id === "view-" + name));
  $$("[data-nav]").forEach(b => b.classList.toggle("on", b.dataset.nav === name));
  $("#page-title").textContent = TITLES[name];
  if (changed) $("#main").scrollTop = 0;
  closePops(); moveIndicator();
  ENTER[name]?.(args);
}
function renderCurrent() {
  if (!S.user) return;
  if (S.route === "home") renderHome();
  else if (S.route === "mine") renderMine();
  else if (S.route === "profile") renderProfile();
  else if (S.route === "publish") renderPreview();
  else if (S.route === "admin") renderAdmin();
  else if (S.route === "settings") renderThemeGrid();
  updateBadges();
}
ENTER.home = () => renderHome();
ENTER.mine = () => renderMine();
ENTER.publish = () => enterPublish();

/* ====================== ACCUEIL ====================== */
function renderSkeletons() {
  $("#posts-grid").innerHTML = Array.from({ length: 6 }, () => '<div class="skel"></div>').join("");
  $("#posts-grid")._rendered = false;
}
function postsList() {
  const f = S.filter, q = norm(f.q);
  let list = [...S.posts.values()].filter(p => {
    if (f.cat && p.category !== f.cat) return false;
    if (f.avail === "busy" && !p.is_busy) return false;
    if (f.avail === "available" && p.is_busy) return false;
    if (f.fav && !S.favs.has(p.id)) return false;
    if (q) { const u = prof(p.user_id); if (!norm(`${p.title} ${p.description} ${p.category} ${u.display_name} ${u.roblox_username}`).includes(q)) return false; }
    return true;
  });
  const t = p => new Date(p.created_at).getTime();
  if (f.sort === "rated") list.sort((a, b) => { const ra = ratingOf(a.user_id), rb = ratingOf(b.user_id); return (rb.avg - ra.avg) || (rb.count - ra.count) || (t(b) - t(a)); });
  else if (f.sort === "available") list.sort((a, b) => (a.is_busy - b.is_busy) || (t(b) - t(a)));
  else list.sort((a, b) => t(b) - t(a));
  return list;
}
const norm = s => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

function postCard(p, mode = "grid") {
  const u = prof(p.user_id), owner = p.user_id === me(), isNew = Date.now() - new Date(p.created_at) < 864e5 && mode === "grid";
  const fav = S.favs.has(p.id), busy = !!p.is_busy;
  const actions = mode === "preview" ? "" : owner
    ? html`<button class="btn btn-soft" data-act="busy" data-id="${p.id}" title="Changer mon statut">${busy ? "Je suis dispo" : "Je suis occupé"}</button><button class="btn btn-soft" data-act="edit-post" data-id="${p.id}" aria-label="Modifier">${ico("edit")}</button><button class="btn btn-danger" data-act="del-post" data-id="${p.id}" aria-label="Supprimer">${ico("trash")}</button>`
    : html`${busy ? html`<button class="btn btn-soft" disabled>Occupé</button>` : html`<button class="btn btn-primary" data-act="dm" data-id="${p.user_id}" data-post="${p.id}">${ico("chat")} Message</button>`}${isAdmin() ? html`<button class="btn btn-danger" data-act="del-post" data-id="${p.id}" aria-label="Supprimer (admin)">${ico("trash")}</button>` : ""}`;
  return html`<article class="post-card" data-id="${p.id}" ${mode === "grid" || mode === "mine" ? raw('data-act="open-post" tabindex="0"') : ""}>
    <div class="pc-media ${p.image_url ? "" : "bare"}">
      ${p.image_url ? html`<img src="${p.image_url}" alt="" loading="lazy">` : ""}
      <span class="chip-cat">${p.category || "Métier"}</span>
      ${isNew ? html`<span class="tag-new">Nouveau</span>` : ""}
      ${mode !== "preview" ? html`<button class="pc-fav ${fav ? "on" : ""}" data-act="fav" data-id="${p.id}" aria-pressed="${fav}" aria-label="${fav ? "Retirer des favoris" : "Ajouter aux favoris"}">${ico("heart")}</button>` : ""}
      <span class="status ${busy ? "busy" : ""}"><i></i>${busy ? "Occupé" : "Disponible"}</span>
    </div>
    <div class="pc-body">
      <h3>${p.title || "Titre de ton annonce"}</h3>
      <p class="pc-desc">${p.description || "Ta description apparaîtra ici."}</p>
      <div class="pc-creator">
        <button class="creator" data-act="open-profile" data-id="${u.id}">${avatar(u)}<span class="c-text"><strong>${u.display_name || "Créateur"}</strong><small>@${u.roblox_username || "roblox"}</small></span></button>
        ${ratingHtml(u.id)}
      </div>
      <div class="pc-foot"><time data-ago="${p.created_at || ""}">${p.created_at ? timeAgo(p.created_at) : "à l'instant"}</time><div class="pc-actions">${mode === "preview" ? "" : html`<button class="btn btn-soft" data-act="discord-copy" data-id="${p.id}" title="Copier l'annonce pour Discord">Copier</button><button class="btn btn-soft" data-act="nt-report" data-id="${p.id}">Signaler</button>`}${actions}</div></div>
    </div></article>`;
}

function renderHome() {
  const all = [...S.posts.values()];
  countTo($("#stat-posts"), all.length);
  countTo($("#stat-creators"), new Set(all.map(p => p.user_id)).size);
  countTo($("#stat-avail"), new Set(all.filter(p => !p.is_busy).map(p => p.user_id)).size);
  renderCreators();
  // chips métiers
  const counts = {}; all.forEach(p => counts[p.category] = (counts[p.category] || 0) + 1);
  reconcile($("#category-chips"), [{ key: "all", html: html`<button class="chip ${!S.filter.cat ? "on" : ""}" data-act="cat" data-cat="">Tous <em>${all.length}</em></button>` },
    ...CATEGORIES.filter(c => counts[c] || S.filter.cat === c).map(c => ({ key: c, html: html`<button class="chip ${S.filter.cat === c ? "on" : ""}" data-act="cat" data-cat="${c}">${c} <em>${counts[c] || 0}</em></button>` }))], { animate: false });
  $("#fav-count").textContent = [...S.favs].filter(id => S.posts.has(id)).length;
  $("#fav-toggle").setAttribute("aria-pressed", S.filter.fav);
  $$("#avail-seg button").forEach(b => b.classList.toggle("on", b.dataset.avail === S.filter.avail));
  // grille
  const list = postsList(), shown = list.slice(0, S.limit);
  $("#results-count").textContent = `${list.length} annonce${list.length > 1 ? "s" : ""}`;
  const filtered = S.filter.q || S.filter.cat || S.filter.avail || S.filter.fav;
  renderList($("#posts-grid"), shown.map(p => ({ key: "p-" + p.id, html: postCard(p) })),
    html`<div class="empty"><div class="empty-orb">${ico(filtered ? "search" : "plus")}</div><strong>${filtered ? "Aucune annonce ne correspond" : "Aucune annonce pour l'instant"}</strong><span>${filtered ? "Essaie d'autres mots ou retire un filtre." : "Sois la première personne à publier."}</span>${filtered ? html`<button class="btn btn-soft" data-act="clear-filters">Effacer les filtres</button>` : html`<button class="btn btn-primary" data-go="publish">${ico("plus")} Publier une annonce</button>`}</div>`,
    { stagger: true });
  $("#load-sentinel").hidden = list.length <= S.limit;
}
function renderCreators() {
  const by = new Map();
  for (const p of S.posts.values()) by.set(p.user_id, (by.get(p.user_id) || 0) + 1);
  let list = [...by.entries()].map(([id, n]) => { const r = ratingOf(id); return { id, n, r, score: (r.avg || 0) * Math.log(2 + r.count) + n * .01 }; }).sort((a, b) => b.score - a.score).slice(0, 10);
  const anyRated = list.some(x => x.r.count);
  $("#creators-head").classList.toggle("hidden", !list.length);
  $("#creators-sub").textContent = anyRated ? "Les mieux notés en ce moment" : "Les plus actifs en ce moment";
  renderList($("#creators-row"), list.map(x => { const u = prof(x.id); return { key: "c-" + x.id, html: html`<button class="creator-card" data-act="open-profile" data-id="${x.id}"><span class="cc-top">${avatar(u, "av-lg")}<span class="cc-name"><strong>${u.display_name}</strong><small>@${u.roblox_username || "roblox"}</small></span></span><span class="cc-meta">${ratingHtml(x.id)}<span>${x.n} annonce${x.n > 1 ? "s" : ""}</span></span></button>` }; }), "", { animate: false });
}
const syncFilterFromUI = () => { S.limit = 12; renderHome(); };
const ACT = {};
$("#search-input").addEventListener("input", debounce(e => { S.filter.q = e.target.value; syncFilterFromUI(); }, 140));
$("#sort-select").addEventListener("change", e => { S.filter.sort = e.target.value; syncFilterFromUI(); });
$("#fav-toggle").addEventListener("click", () => { S.filter.fav = !S.filter.fav; syncFilterFromUI(); });
$("#avail-seg").addEventListener("click", e => { const b = e.target.closest("button"); if (b) { S.filter.avail = b.dataset.avail; syncFilterFromUI(); } });
ACT.cat = el => { S.filter.cat = el.dataset.cat; syncFilterFromUI(); };
ACT["clear-filters"] = () => { S.filter = { q: "", cat: "", avail: "", sort: "recent", fav: false }; $("#search-input").value = ""; $("#sort-select").value = "recent"; syncFilterFromUI(); };
new IntersectionObserver(es => { if (es[0].isIntersecting && S.limit < S.posts.size) { S.limit += 12; renderHome(); } }, { root: $("#main"), rootMargin: "400px" }).observe($("#load-sentinel"));
// Spotlight qui suit le curseur sur les cartes
document.addEventListener("pointermove", e => { const c = e.target.closest?.(".post-card"); if (c) { const r = c.getBoundingClientRect(); c.style.setProperty("--mx", (e.clientX - r.left) + "px"); c.style.setProperty("--my", (e.clientY - r.top) + "px"); } }, { passive: true });

/* ====================== ACTIONS SUR LES ANNONCES ====================== */
ACT["open-post"] = el => openPost(el.dataset.id);
ACT["open-profile"] = el => go("profile/" + el.dataset.id);
ACT.dm = el => startConversation(el.dataset.id);
ACT.fav = el => {
  const id = el.dataset.id, on = !S.favs.has(id);
  on ? S.favs.add(id) : S.favs.delete(id);
  try { localStorage.setItem("nexus_favs_" + me(), JSON.stringify([...S.favs])); } catch { /* ignore */ }
  $$(`.pc-fav[data-id="${id}"]`).forEach(b => { b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); });
  $("#fav-count").textContent = [...S.favs].filter(i => S.posts.has(i)).length;
  if (S.filter.fav && !on) renderHome();
  if (on) toast("Ajoutée à tes favoris", { icon: "heart", ttl: 1800 });
};
ACT.busy = async el => {
  const p = S.posts.get(el.dataset.id); if (!p) return;
  const val = !p.is_busy; S.posts.set(p.id, { ...p, is_busy: val }); renderCurrent();
  const { error } = await db.from("posts").update({ is_busy: val }).eq("id", p.id);
  if (error) { S.posts.set(p.id, p); renderCurrent(); toast(niceError(error), { type: "err" }); } else toast(val ? "Tu es marqué occupé" : "Tu es de nouveau disponible", { type: "ok", ttl: 2000 });
};
ACT["del-post"] = async el => {
  const p = S.posts.get(el.dataset.id); if (!p) return;
  if (!await confirmDlg({ title: "Supprimer cette annonce ?", text: `« ${p.title} » sera supprimée pour tout le monde. Cette action est définitive.`, yes: "Supprimer" })) return;
  closeDlg("#dlg-post");
  $$(`.post-card[data-id="${p.id}"]`).forEach(c => c.classList.add("leaving"));
  const { error } = await db.from("posts").delete().eq("id", p.id);
  if (error) { renderCurrent(); return toast(niceError(error), { type: "err" }); }
  if (p.image_path) db.storage.from("post-images").remove([p.image_path]);
  setTimeout(() => { S.posts.delete(p.id); renderCurrent(); }, 280);
  toast("Annonce supprimée", { type: "ok" });
};
ACT["copy-link"] = async el => {
  const url = location.origin + location.pathname + "#/post/" + el.dataset.id;
  try { await navigator.clipboard.writeText(url); toast("Lien copié", { type: "ok", ttl: 1800 }); } catch { toast(url); }
};
async function startConversation(otherId) {
  if (otherId === me()) return toast("C'est ta propre annonce.");
  const { data: cid, error } = await db.rpc("get_or_create_conversation", { other_user_id: otherId });
  if (error) return toast(niceError(error), { type: "err" });
  closeDlg("#dlg-post");
  await ensureProfiles([otherId]);
  if (!S.convs.has(cid)) await fetchConvs();
  if (!S.convs.has(cid)) S.convs.set(cid, { id: cid, otherId, lastBody: "", lastAt: new Date().toISOString(), unread: 0 });
  go("messages/" + cid);
}

/* ---- Détail d'une annonce ---- */
function openPost(id) {
  const p = S.posts.get(id); if (!p) return toast("Cette annonce n'existe plus.", { type: "err" });
  const u = prof(p.user_id), owner = p.user_id === me(), fav = S.favs.has(p.id);
  $("#dlg-post-body").className = "modal-body pd";
  $("#dlg-post-body").innerHTML = html`
    <button class="modal-x" type="button" data-close aria-label="Fermer">${ico("x")}</button>
    <div class="pc-media ${p.image_url ? "" : "bare"}">${p.image_url ? html`<img src="${p.image_url}" alt="">` : ""}<span class="chip-cat">${p.category}</span><span class="status ${p.is_busy ? "busy" : ""}"><i></i>${p.is_busy ? "Occupé" : "Disponible"}</span></div>
    <div class="pd-info">
      <h2>${p.title}</h2>
      <div class="pd-meta">${ico("clock")} Publiée <time data-ago="${p.created_at}">${timeAgo(p.created_at)}</time></div>
      <p class="pd-desc">${p.description}</p>
      <div class="creator-block"><button class="creator" data-act="open-profile" data-id="${u.id}">${avatar(u, "av-lg")}<span class="c-text"><strong>${u.display_name}</strong><small>@${u.roblox_username || "roblox"}</small></span></button>${ratingHtml(u.id)}</div>
      <div class="pd-actions">
        ${owner ? html`<button class="btn btn-soft" data-act="edit-post" data-id="${p.id}">${ico("edit")} Modifier</button><button class="btn btn-soft" data-act="busy" data-id="${p.id}">${p.is_busy ? "Je suis dispo" : "Je suis occupé"}</button>` : p.is_busy ? html`<button class="btn btn-soft" disabled>Actuellement occupé</button>` : html`<button class="btn btn-primary" data-act="dm" data-id="${u.id}">${ico("chat")} Envoyer un message</button>`}
        <button class="btn btn-soft" data-act="fav" data-id="${p.id}">${ico("heart")} Favori</button>
        <button class="btn btn-soft" data-act="copy-link" data-id="${p.id}" aria-label="Copier le lien">${ico("link")}</button>
        ${(owner || isAdmin()) ? html`<button class="btn btn-danger" data-act="del-post" data-id="${p.id}" aria-label="Supprimer">${ico("trash")}</button>` : ""}
      </div>
    </div>`.toString();
  openDlg("#dlg-post");
}

/* ---- Modifier une annonce ---- */
ACT["edit-post"] = el => {
  const p = S.posts.get(el.dataset.id); if (!p) return;
  S.editPost = p; S.editImg = { file: null, remove: false };
  closeDlg("#dlg-post");
  $("#edit-category").innerHTML = CATEGORIES.map(c => `<option${c === p.category ? " selected" : ""}>${esc(c)}</option>`).join("");
  $("#edit-title").value = p.title; $("#edit-description").value = p.description; $("#edit-busy").checked = !!p.is_busy;
  $("#edit-message").textContent = ""; showEditImg(p.image_url);
  setTimeout(() => openDlg("#dlg-edit"), 200);
};
function showEditImg(url) { const i = $("#edit-img"); i.classList.toggle("hidden", !url); if (url) i.src = url; }
$("#edit-file").addEventListener("change", async e => {
  const f = e.target.files[0]; if (!f) return;
  try { const out = await prepareImage(f); S.editImg = { file: out, remove: false }; showEditImg(URL.createObjectURL(out)); } catch (err) { $("#edit-message").textContent = err.message; }
  e.target.value = "";
});
$("#edit-img-remove").addEventListener("click", () => { S.editImg = { file: null, remove: true }; showEditImg(""); });
$("#edit-form").addEventListener("submit", async e => {
  e.preventDefault();
  const p = S.editPost; if (!p) return;
  const title = $("#edit-title").value.trim(), description = $("#edit-description").value.trim();
  if (title.length < 3) return void ($("#edit-message").textContent = "Le titre doit faire au moins 3 caractères.");
  if (description.length < 10) return void ($("#edit-message").textContent = "La description doit faire au moins 10 caractères.");
  const btn = $("#edit-save"); btn.classList.add("loading");
  try {
    let { image_url, image_path } = p;
    if (S.editImg.file) {
      const path = `${me()}/${uuid()}.${extOf(S.editImg.file)}`;
      const up = await db.storage.from("post-images").upload(path, S.editImg.file, { contentType: S.editImg.file.type });
      if (up.error) throw up.error;
      if (p.image_path) db.storage.from("post-images").remove([p.image_path]);
      image_url = db.storage.from("post-images").getPublicUrl(path).data.publicUrl; image_path = path;
    } else if (S.editImg.remove) { if (p.image_path) db.storage.from("post-images").remove([p.image_path]); image_url = null; image_path = null; }
    const patch = { title, description, category: $("#edit-category").value, is_busy: $("#edit-busy").checked, image_url, image_path };
    const { data, error } = await db.from("posts").update(patch).eq("id", p.id).select().single();
    if (error) throw error;
    S.posts.set(p.id, { ...p, ...data }); renderCurrent(); closeDlg("#dlg-edit"); toast("Annonce modifiée", { type: "ok" });
  } catch (err) { $("#edit-message").textContent = niceError(err); }
  btn.classList.remove("loading");
});

/* ====================== PUBLIER ====================== */
const draftKey = () => "nexus_draft_" + me();
function enterPublish() {
  renderCategoryPicker();
  try {
    const d = JSON.parse(localStorage.getItem(draftKey()) || "null");
    if (d && !S.draft.title && !S.draft.description && (d.title || d.description)) { Object.assign(S.draft, d); $("#draft-pill").classList.remove("hidden"); }
  } catch { /* ignore */ }
  $("#post-title").value = S.draft.title; $("#post-description").value = S.draft.description; $("#post-busy").checked = S.draft.busy;
  updateCounters(); showPostImage(S.draft.url); renderPreview();
}
function renderCategoryPicker() {
  $("#post-category-chips").innerHTML = CATEGORIES.map(c => `<button type="button" class="chip ${S.draft.category === c ? "on" : ""}" role="radio" aria-checked="${S.draft.category === c}" data-act="pick-cat" data-cat="${esc(c)}">${esc(c)}</button>`).join("");
}
ACT["pick-cat"] = el => { S.draft.category = el.dataset.cat; renderCategoryPicker(); draftChanged(); };
function updateCounters() { $("#post-title-n").textContent = `${$("#post-title").value.length}/90`; $("#post-desc-n").textContent = `${$("#post-description").value.length}/2000`; }
const saveDraft = debounce(() => { try { const { title, category, description, busy } = S.draft; if (title || description) localStorage.setItem(draftKey(), JSON.stringify({ title, category, description, busy })); else localStorage.removeItem(draftKey()); } catch { /* ignore */ } }, 500);
function draftChanged() { renderPreview(); saveDraft(); }
$("#post-title").addEventListener("input", e => { S.draft.title = e.target.value; updateCounters(); draftChanged(); });
$("#post-description").addEventListener("input", e => { S.draft.description = e.target.value; updateCounters(); draftChanged(); });
$("#post-busy").addEventListener("change", e => { S.draft.busy = e.target.checked; draftChanged(); });
function renderPreview() {
  if (!S.user) return;
  const d = S.draft;
  $("#post-preview").innerHTML = postCard({ id: "", user_id: me(), title: d.title.trim(), category: d.category, description: d.description.trim(), image_url: d.url, is_busy: d.busy, created_at: new Date().toISOString() }, "preview").toString();
}
function showPostImage(url) {
  $("#post-drop-img").classList.toggle("hidden", !url); $("#post-drop-remove").classList.toggle("hidden", !url); $(".drop-empty", $("#post-drop")).classList.toggle("hidden", !!url);
  if (url) $("#post-drop-img").src = url;
}
async function setPostImage(file) {
  try {
    const out = await prepareImage(file); S.draft.image = out;
    if (S.draft.url) URL.revokeObjectURL(S.draft.url);
    S.draft.url = URL.createObjectURL(out); showPostImage(S.draft.url); renderPreview(); $("#post-message").textContent = "";
  } catch (e) { $("#post-message").textContent = e.message; }
}
$("#post-image").addEventListener("change", e => { if (e.target.files[0]) setPostImage(e.target.files[0]); e.target.value = ""; });
ACT["drop-remove"] = (el, e) => { e.preventDefault(); S.draft.image = null; S.draft.url = ""; showPostImage(""); renderPreview(); };
const dz = $("#post-drop");
["dragenter", "dragover"].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.add("drag"); }));
["dragleave", "drop"].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.remove("drag"); }));
dz.addEventListener("drop", e => { const f = e.dataTransfer.files[0]; if (f) setPostImage(f); });
dz.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); $("#post-image").click(); } });
$("#post-form").addEventListener("submit", async e => {
  e.preventDefault();
  const d = S.draft, title = d.title.trim(), description = d.description.trim(), msg = $("#post-message");
  msg.textContent = "";
  if (title.length < 3) return void (msg.textContent = "Donne un titre d'au moins 3 caractères.");
  if (!d.category) return void (msg.textContent = "Choisis ton métier principal.");
  if (description.length < 10) return void (msg.textContent = "Décris-toi en au moins 10 caractères.");
  const btn = $("#post-submit"); btn.classList.add("loading");
  try {
    let image_url = null, image_path = null;
    if (d.image) {
      image_path = `${me()}/${uuid()}.${extOf(d.image)}`;
      const up = await db.storage.from("post-images").upload(image_path, d.image, { upsert: false, contentType: d.image.type });
      if (up.error) throw up.error;
      image_url = db.storage.from("post-images").getPublicUrl(image_path).data.publicUrl;
    }
    const { data, error } = await db.from("posts").insert({ user_id: me(), title, category: d.category, description, image_url, image_path, is_busy: d.busy }).select().single();
    if (error) throw error;
    S.posts.set(data.id, data); S.fresh.add(data.id); setTimeout(() => S.fresh.delete(data.id), 6000);
    S.draft = { title: "", category: "", description: "", busy: false, image: null, url: "" };
    try { localStorage.removeItem(draftKey()); } catch { /* ignore */ }
    $("#post-form").reset(); $("#draft-pill").classList.add("hidden"); showPostImage("");
    toast("Annonce publiée, tout le monde la voit déjà", { type: "ok", icon: "check" });
    S.filter = { q: "", cat: "", avail: "", sort: "recent", fav: false }; $("#search-input").value = ""; $("#sort-select").value = "recent";
    go(""); requestAnimationFrame(() => setTimeout(() => $$(`.post-card[data-id="${data.id}"]`).forEach(el => el.classList.add("flash")), 60));
  } catch (err) { msg.textContent = niceError(err); }
  btn.classList.remove("loading");
});

/* ====================== MES ANNONCES ====================== */
function renderMine() {
  const mine = [...S.posts.values()].filter(p => p.user_id === me()).sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  const avail = mine.filter(p => !p.is_busy).length, r = ratingOf(me());
  $("#mine-stats").innerHTML = [[mine.length, "annonces publiées"], [avail, "disponibles"], [mine.length - avail, "marquées occupé"], [r.count ? r.avg.toFixed(1) + " ★" : "–", r.count ? `note sur ${r.count} avis` : "pas encore d'avis"]]
    .map(([n, l]) => `<div class="stat-tile"><strong>${esc(n)}</strong><span>${esc(l)}</span></div>`).join("");
  renderList($("#mine-grid"), mine.map(p => ({ key: "p-" + p.id, html: postCard(p, "mine") })),
    html`<div class="empty"><div class="empty-orb">${ico("plus")}</div><strong>Tu n'as pas encore d'annonce</strong><span>Présente tes compétences, les créateurs te trouveront.</span><button class="btn btn-primary" data-go="publish">${ico("plus")} Publier ma première annonce</button></div>`, { stagger: true });
}

/* ====================== CLIC GLOBAL (délégation) ====================== */
document.addEventListener("click", e => {
  const a = e.target.closest("[data-act]");
  if (a) { const fn = ACT[a.dataset.act]; if (fn) { fn(a, e); } return; }
  const g = e.target.closest("[data-go]");
  if (g) { e.preventDefault(); go(g.dataset.go); return; }
  if (!e.target.closest(".pop-wrap")) closePops();
});
document.addEventListener("keydown", e => {
  if (e.key === "Enter" && e.target.matches?.(".post-card")) { e.preventDefault(); openPost(e.target.dataset.id); }
});
function closePops() { $$(".pop").forEach(p => p.hidden = true); }
ACT.logout = () => logout();
ACT["toggle-snow"] = () => { prefs.snow = !prefs.snow; savePrefs(); applyAppearance(); closePops(); toast(prefs.snow ? "Il neige !" : "Neige coupée", { icon: "snow", ttl: 1600 }); };
