"use strict";
/* CROSSLINE STUDIO v6 — profil, paramètres, admin, recherche rapide (Ctrl+K), démarrage */

/* ====================== PROFIL ====================== */
ENTER.profile = async args => {
  S.profileId = args[0] || me(); S.ptab = "posts";
  renderProfile();
  await ensureProfiles([S.profileId], true);
  await ensureProfiles(ratingOf(S.profileId).list.map(r => r.reviewer_id));
  renderProfile();
};
function renderProfile() {
  const uid = S.profileId || me(), u = prof(uid), mine = uid === me(), r = ratingOf(uid);
  const posts = [...S.posts.values()].filter(p => p.user_id === uid).sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  $("#page-title").textContent = mine ? "Mon profil" : (u.display_name || "Profil");
  const banner = safeUrl(u.banner_url);
  const canRate = !mine && hasConversationWith(uid);
  $("#profile-card").innerHTML = html`
    <div class="profile-banner" ${banner ? raw(`style="background-image:url('${banner}')"`) : ""}></div>
    <div class="profile-main">
      ${avatar(u, "av-xl")}
      <div class="profile-info">
        <h1>${u.display_name || "Créateur"}</h1>
        <div class="profile-handle">@${u.roblox_username || "roblox"} ${u.roblox_username ? html`<a href="https://www.roblox.com/search/users?keyword=${encodeURIComponent(u.roblox_username)}" target="_blank" rel="noopener noreferrer">Voir sur Roblox ${ico("out")}</a>` : ""} ${u.is_admin ? html`<span class="tag">Admin</span>` : ""}</div>
        ${u.bio ? html`<p class="profile-bio">${u.bio}</p>` : mine ? html`<p class="profile-bio muted">Ajoute une bio dans les paramètres pour te présenter.</p>` : ""}
        <div class="profile-skills">${(u.skills || []).map(s => html`<span class="tag">${s}</span>`)}</div>
        <div class="profile-stats"><div><strong>${posts.length}</strong><span>annonce${posts.length > 1 ? "s" : ""}</span></div><div><strong>${r.count ? r.avg.toFixed(1) : "–"}</strong><span>note moyenne</span></div><div><strong>${r.count}</strong><span>avis</span></div></div>
      </div>
      <div class="profile-actions">
        ${mine ? html`<button class="btn btn-primary" data-go="settings/profil">${ico("edit")} Modifier mon profil</button>` : html`<button class="btn btn-primary" data-act="dm" data-id="${uid}">${ico("chat")} Message</button>${collabButton(uid)}<button class="btn btn-soft" data-act="rate-user" data-id="${uid}" ${canRate ? "" : raw('disabled title="Discute d\'abord avec cette personne"')}>${ico("star")} Noter</button>`}
      </div>
    </div>`.toString();
  $("#ptab-posts-n").textContent = posts.length; $("#ptab-reviews-n").textContent = r.count;
  $$("#profile-tabs .tab").forEach(t => { const on = t.dataset.ptab === S.ptab; t.classList.toggle("on", on); t.setAttribute("aria-selected", on); });
  $("#profile-posts").classList.toggle("hidden", S.ptab !== "posts"); $("#profile-reviews").classList.toggle("hidden", S.ptab !== "reviews");
  renderList($("#profile-posts"), posts.map(p => ({ key: "p-" + p.id, html: postCard(p, mine ? "mine" : "grid") })),
    html`<div class="empty"><div class="empty-orb">${ico("plus")}</div><strong>${mine ? "Tu n'as pas encore d'annonce" : "Aucune annonce"}</strong>${mine ? html`<button class="btn btn-primary" data-go="publish">${ico("plus")} Publier</button>` : ""}</div>`);
  const dist = [5, 4, 3, 2, 1].map(n => ({ n, c: r.list.filter(x => x.stars === n).length }));
  $("#profile-reviews").innerHTML = r.count ? html`
    <div class="dist"><div class="dist-big"><strong>${r.avg.toFixed(1)}</strong>${starsHtml(Math.round(r.avg))}</div>
      ${dist.map(d => html`<div class="dist-row"><span>${d.n}★</span><i style="--w:${(d.c / r.count) * 100}%"></i><span>${d.c}</span></div>`)}</div>
    <div class="review-list">${r.list.map(x => { const w = prof(x.reviewer_id); return html`<div class="review">${avatar(w, "av-lg")}<div class="review-body"><div class="review-top"><strong>${w.display_name}</strong>${starsHtml(x.stars)}<time>${timeAgo(x.created_at)}</time>${window.clFounder ? html`<button type="button" class="btn btn-danger small" data-act="cl-del-review" data-id="${x.id}">Supprimer</button>` : ""}</div><p>${x.comment || "Bon travail."}</p></div></div>`; })}</div>`.toString()
    : html`<div class="empty" style="grid-column:1/-1"><div class="empty-orb">${ico("star")}</div><strong>Pas encore d'avis</strong><span>${mine ? "Après une collaboration, demande un avis depuis le chat." : "Les avis apparaissent après une collaboration."}</span></div>`.toString();
}
$("#profile-tabs").addEventListener("click", e => { const t = e.target.closest(".tab"); if (t) { S.ptab = t.dataset.ptab; renderProfile(); } });

/* ====================== PARAMÈTRES ====================== */
function renderSkillChips(box, selected) {
  box.innerHTML = CATEGORIES.map(c => `<button type="button" class="chip ${selected.includes(c) ? "on" : ""}" data-act="skill" data-v="${esc(c)}" aria-pressed="${selected.includes(c)}">${esc(c)}</button>`).join("");
}
ACT.skill = el => { const on = !el.classList.contains("on"); el.classList.toggle("on", on); el.setAttribute("aria-pressed", on); if (el.closest("#skills-chips")) markProfileDirty(); };
const pickedSkills = box => $$(".chip.on", box).map(c => c.dataset.v);

const SEC_NAMES = ["profil", "apparence", "messagerie", "confidentialite", "compte"];
ENTER.settings = args => {
  const sec = SEC_NAMES.includes(args[0]) ? args[0] : "profil";
  $$("#settings-nav button").forEach(b => b.classList.toggle("on", b.dataset.sec === sec));
  $$(".set-sec").forEach(s => s.classList.toggle("on", s.dataset.sec === sec));
  fillProfileForm(); renderThemeGrid(); syncSettingsUI(); fillAccount();
  $("#schema-warn").classList.toggle("hidden", S.schemaOk);
};
$("#settings-nav").addEventListener("click", e => { const b = e.target.closest("button"); if (b) go("settings/" + b.dataset.sec); });

function fillProfileForm() {
  const p = S.profile; if (!p || $("#profile-form").dataset.dirty === "1") return;
  $("#display-name").value = p.display_name || ""; $("#roblox-name").value = p.roblox_username || ""; $("#bio").value = p.bio || "";
  $("#bio-n").textContent = `${$("#bio").value.length}/280`; $("#bio").closest(".field").classList.toggle("hidden", !S.schemaOk);
  renderSkillChips($("#skills-chips"), p.skills || []);
  $("#banner-prev").style.backgroundImage = safeUrl(p.banner_url) ? `url("${safeUrl(p.banner_url)}")` : "";
  $("#avatar-prev").innerHTML = p.avatar_url ? `<img src="${esc(p.avatar_url)}" alt="">` : esc(initial(p));
  $("#profile-dirty").classList.add("hidden");
}
function markProfileDirty() { $("#profile-form").dataset.dirty = "1"; $("#profile-dirty").classList.remove("hidden"); }
["#display-name", "#roblox-name", "#bio"].forEach(s => $(s).addEventListener("input", () => { markProfileDirty(); $("#bio-n").textContent = `${$("#bio").value.length}/280`; }));
$("#profile-form").addEventListener("submit", async e => {
  e.preventDefault();
  const dn = $("#display-name").value.trim(), rb = $("#roblox-name").value.trim(), msg = $("#profile-message");
  if (dn.length < 2) return void (msg.textContent = "Ton pseudo doit faire au moins 2 caractères.");
  if (!rb) return void (msg.textContent = "Indique ton pseudo Roblox.");
  msg.textContent = ""; const btn = $("#profile-save"); btn.classList.add("loading");
  const patch = { display_name: dn, roblox_username: rb, skills: pickedSkills($("#skills-chips")), onboarding_completed: true };
  if (S.schemaOk) patch.bio = $("#bio").value.trim();
  const { data, error } = await db.from("profiles").update(patch).eq("id", me()).select().single();
  btn.classList.remove("loading");
  if (error) return void (msg.textContent = niceError(error));
  S.profile = { ...S.profile, ...data }; S.profiles.set(me(), S.profile);
  $("#profile-form").dataset.dirty = ""; $("#profile-dirty").classList.add("hidden");
  updateChrome(); renderCurrent(); toast("Profil enregistré", { type: "ok" });
});
// Onboarding
$("#onboard-form").addEventListener("submit", async e => {
  e.preventDefault();
  const dn = $("#onboard-name").value.trim(), rb = $("#onboard-roblox").value.trim(), msg = $("#onboard-message");
  if (dn.length < 2) return void (msg.textContent = "Choisis un pseudo d'au moins 2 caractères.");
  if (!rb) return void (msg.textContent = "Indique ton pseudo Roblox.");
  const { data, error } = await db.from("profiles").update({ display_name: dn, roblox_username: rb, skills: pickedSkills($("#onboard-skills")), onboarding_completed: true }).eq("id", me()).select().single();
  if (error) return void (msg.textContent = niceError(error));
  S.profile = { ...S.profile, ...data }; S.profiles.set(me(), S.profile);
  closeDlg("#dlg-onboard"); updateChrome(); renderCurrent(); toast(`Bienvenue ${dn}`, { type: "ok" });
});
$("#dlg-onboard").addEventListener("cancel", e => e.preventDefault()); // impossible de passer l'étape pseudo

// Médias de profil (envoi immédiat)
async function uploadImage(bucket, file, opts) {
  const out = await prepareImage(file, opts);
  const path = `${me()}/${uuid()}.${extOf(out)}`;
  const { error } = await db.storage.from(bucket).upload(path, out, { contentType: out.type, upsert: false });
  if (error) throw error;
  return db.storage.from(bucket).getPublicUrl(path).data.publicUrl;
}
async function saveMedia(kind, file) {
  try {
    toast("Envoi de l'image…", { icon: "upload", ttl: 1500 });
    const url = await uploadImage(kind === "avatar" ? "avatars" : "banners", file, kind === "avatar" ? { square: 512 } : { max: 1600 });
    const { data, error } = await db.from("profiles").update({ [kind === "avatar" ? "avatar_url" : "banner_url"]: url }).eq("id", me()).select().single();
    if (error) throw error;
    S.profile = { ...S.profile, ...data }; S.profiles.set(me(), S.profile);
    fillProfileForm(); updateChrome(); renderCurrent(); toast(kind === "avatar" ? "Photo mise à jour" : "Bannière mise à jour", { type: "ok" });
  } catch (e) { toast(niceError(e), { type: "err", ttl: 6000 }); }
}
$("#avatar-file").addEventListener("change", e => { if (e.target.files[0]) saveMedia("avatar", e.target.files[0]); e.target.value = ""; });
$("#banner-file").addEventListener("change", e => { if (e.target.files[0]) saveMedia("banner", e.target.files[0]); e.target.value = ""; });

// Thèmes
function renderThemeGrid() {
  $("#theme-grid").innerHTML = THEMES.map(t => `<button class="theme-card ${themeId() === t.id ? "on" : ""}" data-act="theme" data-id="${t.id}" aria-pressed="${themeId() === t.id}">
    <span class="tc-prev" style="background:${t.bg}"><s style="background:${t.panel}"></s><i style="background:${t.accent}"></i></span>
    <span class="tc-name">${esc(t.name)}<small>${esc(t.desc)}</small></span></button>`).join("");
}
ACT.theme = el => { setTheme(el.dataset.id); renderThemeGrid(); };

// Réglages liés aux préférences
const BIND = [["#set-snow", "snow", "b"], ["#set-snow-density", "snowDensity", "n"], ["#set-site-blur", "siteBlur", "n"], ["#set-veil", "veil", "n"], ["#set-chat-blur", "chatBlur", "n"],
  ["#set-reduce", "reduceMotion", "b"], ["#set-compact", "compact", "b"], ["#set-sounds", "sounds", "b"], ["#set-enter", "enterToSend", "b"], ["#set-online", "showOnline", "b"], ["#set-stay", "stayLoggedIn", "b"]];
function syncSettingsUI() {
  for (const [sel, key, type] of BIND) { const el = $(sel); if (!el || document.activeElement === el) continue; if (type === "b") el.checked = !!prefs[key]; else el.value = prefs[key]; }
  $("#snow-density-val").textContent = prefs.snowDensity < 40 ? "Légère" : prefs.snowDensity < 110 ? "Normale" : "Tempête";
  $("#site-blur-val").textContent = prefs.siteBlur + " px"; $("#veil-val").textContent = prefs.veil + " %"; $("#chat-blur-val").textContent = prefs.chatBlur + " px";
  for (const [k, thumb, input] of [["siteBgUrl", "#site-bg-thumb", "#site-bg-url"], ["chatBgUrl", "#chat-bg-thumb", "#chat-bg-url"]]) {
    const u = safeUrl(prefs[k]); $(thumb).style.backgroundImage = u ? `url("${u}")` : ""; $(thumb).classList.toggle("has", !!u);
    if (document.activeElement !== $(input)) $(input).value = u.startsWith("blob:") || u.startsWith("data:") ? "" : u;
  }
  const notif = $("#set-notif"); if (notif) { notif.checked = !!prefs.desktopNotif && "Notification" in window && Notification.permission === "granted"; $("#notif-state").textContent = !("Notification" in window) ? "Non supporté par ce navigateur" : Notification.permission === "denied" ? "Bloquées dans les réglages du navigateur" : "Prévient quand un message arrive onglet en arrière-plan"; }
}
for (const [sel, key, type] of BIND) {
  $(sel).addEventListener("input", e => {
    prefs[key] = type === "b" ? e.target.checked : Number(e.target.value);
    savePrefs(key !== "stayLoggedIn"); if (key === "stayLoggedIn") savePrefs(false);
    applyAppearance();
    if (key === "showOnline" && S.channel) { e.target.checked ? S.channel.track({ id: me(), t: Date.now() }) : S.channel.untrack?.(); }
    if (key === "sounds" && prefs.sounds) blip();
  });
}
$("#set-notif").addEventListener("change", async e => {
  if (!e.target.checked) { prefs.desktopNotif = false; savePrefs(false); return syncSettingsUI(); }
  if (!("Notification" in window)) { e.target.checked = false; return toast("Ce navigateur ne gère pas les notifications.", { type: "err" }); }
  const perm = await Notification.requestPermission();
  prefs.desktopNotif = perm === "granted"; savePrefs(false); syncSettingsUI();
  toast(perm === "granted" ? "Notifications activées" : "Notifications refusées par le navigateur", { type: perm === "granted" ? "ok" : "err" });
});
// Fonds
async function setBg(kind, file) {
  const key = kind === "site" ? "siteBgUrl" : "chatBgUrl";
  try {
    toast("Envoi de l'image…", { icon: "upload", ttl: 1500 });
    prefs[key] = await uploadImage("banners", file, { max: 1920, quality: .8 }); savePrefs(); applyAppearance(); toast("Fond appliqué", { type: "ok" });
  } catch (e) { toast(niceError(e), { type: "err", ttl: 6000 }); }
}
$("#site-bg-file").addEventListener("change", e => { if (e.target.files[0]) setBg("site", e.target.files[0]); e.target.value = ""; });
$("#chat-bg-file").addEventListener("change", e => { if (e.target.files[0]) setBg("chat", e.target.files[0]); e.target.value = ""; });
$("#site-bg-url").addEventListener("change", e => { prefs.siteBgUrl = e.target.value.trim(); savePrefs(); applyAppearance(); });
$("#chat-bg-url").addEventListener("change", e => { prefs.chatBgUrl = e.target.value.trim(); savePrefs(); applyAppearance(); });
$("#site-bg-clear").addEventListener("click", () => { prefs.siteBgUrl = ""; savePrefs(); applyAppearance(); });
$("#chat-bg-clear").addEventListener("click", () => { prefs.chatBgUrl = ""; savePrefs(); applyAppearance(); });
$("#reset-appearance").addEventListener("click", async () => {
  if (!await confirmDlg({ title: "Réinitialiser l'apparence ?", text: "Thème, fonds, neige et confort reviennent aux valeurs d'origine.", yes: "Réinitialiser", danger: false })) return;
  const keys = ["theme", "siteBgUrl", "chatBgUrl", "siteBlur", "chatBlur", "veil", "snow", "snowDensity", "reduceMotion", "compact"];
  keys.forEach(k => prefs[k] = DEF_PREFS[k]); savePrefs(); applyAppearance(); renderThemeGrid(); toast("Apparence réinitialisée", { type: "ok" });
});
function fillAccount() {
  $("#acct-email").textContent = S.user?.email || "Compte Google"; $("#acct-id").textContent = me() || "—"; $("#acct-role").textContent = window.clRank || (S.profile?.is_admin ? "Administrateur" : "Membre");
}
$("#copy-id").addEventListener("click", async () => { try { await navigator.clipboard.writeText(me()); toast("Identifiant copié", { type: "ok", ttl: 1600 }); } catch { toast(me()); } });

/* ====================== ADMIN ====================== */
async function fetchReports() {
  const { data } = await db.from("message_reports").select("*").order("created_at", { ascending: false });
  S.reports = new Map((data || []).map(r => [r.id, r]));
  await ensureProfiles((data || []).flatMap(r => [r.reporter_id, r.reported_user_id]));
  updateBadges();
}
ENTER.admin = async () => { await fetchReports(); renderAdmin(); };
function renderAdmin() {
  if (!isAdmin()) return;
  const all = [...S.reports.values()], c = s => all.filter(r => r.status === s).length;
  $("#admin-stats").innerHTML = [[c("open"), "à traiter", c("open") ? "warn" : ""], [c("resolved"), "traités", ""], [c("dismissed"), "ignorés", ""], [all.length, "au total", ""]].map(([n, l, k]) => `<div class="stat-tile ${k}"><strong>${n}</strong><span>${l}</span></div>`).join("");
  $$("#admin-tabs .tab").forEach(t => t.classList.toggle("on", t.dataset.rtab === S.rtab));
  const list = all.filter(r => S.rtab === "all" || r.status === "open");
  renderList($("#reports-list"), list.map(r => ({ key: "r-" + r.id, html: html`<div class="report ${r.status !== "open" ? "done" : ""}">
    <div class="report-top"><span class="badge ${r.status}">${{ open: "À TRAITER", resolved: "TRAITÉ", dismissed: "IGNORÉ" }[r.status]}</span><span>Signalé par <b>${nameOf(r.reporter_id)}</b></span><span>Auteur : <b>${nameOf(r.reported_user_id)}</b></span><time>${timeAgo(r.created_at)}</time></div>
    <blockquote class="quote">${voiceOf(r.message_snapshot) ? voiceHtml(r.message_snapshot) : fileOf(r.message_snapshot) ? fileHtml(r.message_snapshot) : r.message_snapshot}</blockquote><div><b>Raison :</b> ${r.reason}</div>
    <div class="report-actions">${r.status === "open" ? html`<button class="btn btn-primary small" data-act="report-set" data-id="${r.id}" data-s="resolved">${ico("check")} Marquer traité</button><button class="btn btn-soft small" data-act="report-set" data-id="${r.id}" data-s="dismissed">Ignorer</button>` : ""}
    ${r.message_id ? html`<button class="btn btn-danger small" data-act="report-del" data-id="${r.id}">${ico("trash")} Supprimer le message</button>` : ""}</div></div>` })),
    html`<div class="empty"><div class="empty-orb">${ico("shield")}</div><strong>${S.rtab === "open" ? "Rien à traiter" : "Aucun signalement"}</strong><span>Les nouveaux signalements apparaissent ici en direct.</span></div>`);
}
$("#admin-tabs").addEventListener("click", e => { const t = e.target.closest(".tab"); if (t) { S.rtab = t.dataset.rtab; renderAdmin(); } });
ACT["report-set"] = async el => {
  const r = S.reports.get(el.dataset.id); if (!r) return;
  S.reports.set(r.id, { ...r, status: el.dataset.s }); renderAdmin(); updateBadges();
  const { error } = await db.from("message_reports").update({ status: el.dataset.s }).eq("id", r.id);
  if (error) { S.reports.set(r.id, r); renderAdmin(); updateBadges(); toast(niceError(error), { type: "err" }); }
};
ACT["report-del"] = async el => {
  const r = S.reports.get(el.dataset.id); if (!r?.message_id) return;
  if (!await confirmDlg({ title: "Supprimer ce message ?", text: "Il sera remplacé par « supprimé par Admin » dans la conversation.", yes: "Supprimer" })) return;
  const { error } = await db.from("messages").update({ is_deleted: true, deleted_by_name: `Admin (${S.profile.display_name || "Modérateur"})`, body: "[supprimé]" }).eq("id", r.message_id);
  if (error) return toast(niceError(error), { type: "err" });
  await db.from("message_reports").update({ status: "resolved" }).eq("id", r.id);
  S.reports.set(r.id, { ...r, status: "resolved" }); renderAdmin(); updateBadges(); toast("Message supprimé, signalement traité", { type: "ok" });
};

/* ====================== RECHERCHE RAPIDE (Ctrl+K) ====================== */
let palItems = [], palIdx = 0;
function buildPalette(q) {
  const nav = [["home", "Accueil", ""], ["publish", "Publier une annonce", "plus"], ["mine", "Mes annonces", "grid"], ["messages", "Messages", "chat"], ["collabs", "Collaborateurs", "users"], ["profile", "Mon profil", "user"], ["settings", "Paramètres", "sliders"], ...(isAdmin() ? [["admin", "Modération", "shield"]] : [])]
    .map(([r, t, i]) => ({ g: "Aller à", ic: i || "home", t, run: () => go(r === "home" ? "" : r) }));
  const acts = [{ g: "Actions", ic: "snow", t: prefs.snow ? "Couper la neige" : "Activer la neige", run: () => ACT["toggle-snow"]() }, { g: "Actions", ic: "logout", t: "Se déconnecter", run: logout }];
  const themes = THEMES.map(t => ({ g: "Thèmes", ic: "palette", t: "Thème : " + t.name, run: () => setTheme(t.id) }));
  let items = [...nav, ...acts, ...themes];
  const nq = norm(q);
  if (nq) {
    items = items.filter(i => norm(i.t).includes(nq));
    const seen = new Set();
    for (const p of S.posts.values()) {
      const u = prof(p.user_id);
      if (!seen.has(u.id) && norm(`${u.display_name} ${u.roblox_username}`).includes(nq)) { seen.add(u.id); items.push({ g: "Créateurs", ic: "user", t: u.display_name, hint: "@" + (u.roblox_username || ""), run: () => go("profile/" + u.id) }); }
    }
    for (const p of S.posts.values()) if (norm(`${p.title} ${p.category}`).includes(nq)) items.push({ g: "Annonces", ic: "grid", t: p.title, hint: p.category, run: () => openPost(p.id) });
  } else items = [...nav, ...acts, ...themes.slice(0, 3)];
  return items.slice(0, 30);
}
function renderPalette() {
  palItems = buildPalette($("#palette-input").value); palIdx = clamp(palIdx, 0, Math.max(0, palItems.length - 1));
  let last = "";
  $("#palette-list").innerHTML = palItems.length ? palItems.map((it, i) => { const g = it.g !== last ? `<div class="pal-group">${esc(it.g)}</div>` : ""; last = it.g; return `${g}<button class="pal-item ${i === palIdx ? "on" : ""}" data-act="pal-run" data-i="${i}" role="option"><span class="act-ic">${ico(it.ic)}</span>${esc(it.t)}${it.hint ? `<small>${esc(it.hint)}</small>` : ""}</button>`; }).join("") : '<div class="pal-empty">Aucun résultat</div>';
  $(".pal-item.on", $("#palette-list"))?.scrollIntoView({ block: "nearest" });
}
function openPalette() { if (!S.user) return; $("#palette-input").value = ""; palIdx = 0; openDlg("#dlg-palette"); renderPalette(); $("#palette-input").focus(); }
ACT["pal-run"] = el => { const it = palItems[+el.dataset.i]; closeDlg("#dlg-palette"); setTimeout(() => it?.run(), 120); };
$("#palette-input").addEventListener("input", () => { palIdx = 0; renderPalette(); });
$("#palette-input").addEventListener("keydown", e => {
  if (e.key === "ArrowDown") { e.preventDefault(); palIdx = (palIdx + 1) % Math.max(1, palItems.length); renderPalette(); }
  else if (e.key === "ArrowUp") { e.preventDefault(); palIdx = (palIdx - 1 + palItems.length) % Math.max(1, palItems.length); renderPalette(); }
  else if (e.key === "Enter") { e.preventDefault(); const el = $(".pal-item.on", $("#palette-list")); if (el) ACT["pal-run"](el); }
});
$("#open-palette").addEventListener("click", openPalette);
document.addEventListener("keydown", e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); const d = $("#dlg-palette"); d.open ? closeDlg(d) : openPalette(); }
  else if (e.key === "Escape") closePops();
  else if (e.key === "/" && S.route === "home" && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) { e.preventDefault(); $("#search-input").focus(); }
});

/* ====================== DÉMARRAGE ====================== */
async function init() {
  initDialogs(); applyAppearance(); renderThemeGrid();
  $("#google-btn").onclick = e => signIn(e.currentTarget);
  $("#demo-btn").onclick = e => signIn(e.currentTarget);
  const params = new URLSearchParams(location.search + "&" + location.hash.replace(/^#\/?/, "").replace(/^\?/, ""));
  const authErr = params.get("error_description");
  try {
    await loadBackend();
    const { data: { session } } = await db.auth.getSession();
    db.auth.onAuthStateChange((ev, s) => {
      if (ev === "SIGNED_OUT") { if (S.user) teardown(); }
      else if (s?.user && S.user?.id !== s.user.id) setTimeout(() => boot(s.user), 0);
    });
    if (session?.user) await boot(session.user); else showAuth(authErr ? authErr.replace(/\+/g, " ") : "");
  } catch (e) { console.error(e); showAuth(niceError(e)); }
  setInterval(() => $$("[data-ago]").forEach(el => { if (el.dataset.ago) el.textContent = timeAgo(el.dataset.ago); }), 30000);
}
init();

/* Seul le fondateur peut supprimer un avis (la base de données le vérifie aussi) */
ACT["cl-del-review"] = async el => {
  if (!(await confirmDlg({ title: "Supprimer cet avis ?", yes: "Supprimer" }))) return;
  const { data, error } = await db.from("ratings").delete().eq("id", el.dataset.id).select();
  if (error || !data?.length) return toast(error ? niceError(error) : "Suppression refusée : réservée au fondateur.", { type: "err" });
  for (const k of S.ratings.keys()) if (String(k) === el.dataset.id) S.ratings.delete(k);
  renderProfile(); toast("Avis supprimé", { type: "ok" });
};
