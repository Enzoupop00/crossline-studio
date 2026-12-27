"use strict";
/* CROSSLINE STUDIO v6 — messagerie : conversations, messages en direct, "vu", écriture, envoi optimiste */

const PAGE = 60;
S.cache = new Map(); // conversations déjà ouvertes : réaffichage immédiat
const isChatVisible = () => S.route === "messages" && !document.hidden && !!S.activeConv;

/* ---------- Conversations ---------- */
async function fetchConvs() {
  let rows;
  const r = await db.rpc("get_my_conversations");
  if (!r.error) rows = r.data || [];
  else rows = await convsFallback(); // SQL pas encore mis à jour
  const next = new Map();
  for (const x of rows) {
    next.set(x.conversation_id, {
      id: x.conversation_id, isGroup: !!x.is_group, name: x.name, ownerId: x.owner_id, memberIds: x.member_ids || [x.other_user_id].filter(Boolean),
      otherId: x.is_group ? null : x.other_user_id, lastId: x.last_id, lastBody: x.last_body || "", lastSender: x.last_sender, lastAt: x.last_at, lastDeleted: !!x.last_deleted,
      unread: Number(x.unread_count || 0), myRead: x.my_last_read, otherRead: x.other_last_read,
    });
  }
  S.convs = next;
  await ensureProfiles([...next.values()].flatMap(c => c.memberIds));
  if (S.activeConv && S.convs.has(S.activeConv)) S.convs.get(S.activeConv).unread = 0;
  else if (S.activeConv) go("messages"); // retiré du groupe
  renderConvList(); updateBadges();
  if (S.activeConv) updateChatHeader();
}
const convTitle = c => !c ? "" : c.isGroup ? c.name || "Groupe" : prof(c.otherId).display_name || "Créateur";
const convAvatar = (c, cls = "") => c.isGroup ? html`<span class="av group ${cls}">${ico("users")}</span>` : avatar(prof(c.otherId), cls);
async function convsFallback() {
  toast("Base de données pas à jour : exécute le fichier supabase.sql.", { type: "err", ttl: 8000 });
  return [];
}
const refreshConvsSoon = debounce(() => fetchConvs(), 250);

function convPreview(c) {
  if (c.lastDeleted) return "Message supprimé";
  if (!c.lastBody) return "Aucun message";
  const who = c.lastSender === me() ? "Toi : " : c.isGroup ? nameOf(c.lastSender) + " : " : "";
  if (voiceOf(c.lastBody) || fileOf(c.lastBody)) return who + voiceLabel(c.lastBody);
  if (c.lastBody.trim() === "/rate") return "Demande d'avis";
  return who + c.lastBody.replace(/\s+/g, " ");
}
function renderConvList() {
  const q = norm($("#conv-search").value);
  const all = [...S.convs.values()].sort((a, b) => new Date(b.lastAt || 0) - new Date(a.lastAt || 0));
  const list = all.filter(c => !q || norm(convTitle(c)).includes(q));
  $("#conv-total").textContent = all.length ? `${all.length} conversation${all.length > 1 ? "s" : ""}` : "";
  renderList($("#conv-list"), list.map(c => {
    return { key: "c-" + c.id, enter: false, html: html`<button class="conv ${S.activeConv === c.id ? "on" : ""} ${c.unread ? "unread" : ""}" data-act="open-conv" data-id="${c.id}">
      ${convAvatar(c, "av-lg")}<span class="conv-text"><span class="conv-top"><strong>${convTitle(c)}</strong><time>${c.lastBody || c.lastDeleted ? shortStamp(c.lastAt) : ""}</time></span>
      <span class="conv-last"><span>${convPreview(c)}</span>${c.unread ? html`<em class="count">${c.unread > 99 ? "99+" : c.unread}</em>` : ""}</span></span></button>` };
  }), html`<div class="conv-empty">${all.length ? "Aucun résultat." : "Aucune conversation. Clique sur « Message » depuis une annonce, ou crée un groupe."}</div>`, { animate: false });
}
$("#conv-search").addEventListener("input", renderConvList);
ACT["open-conv"] = el => go("messages/" + el.dataset.id);
$("#chat-back").addEventListener("click", () => go("messages"));

ENTER.messages = async args => {
  const id = args[0];
  renderConvList();
  if (id && !S.convs.has(id)) await fetchConvs();
  if (id && S.convs.has(id)) await openConv(id);
  else { closeConvUI(); }
};
function closeConvUI() {
  S.activeConv = null; S.msgs = new Map();
  $("#chat-layout").classList.remove("show-chat"); $("#chat-active").classList.add("hidden"); $("#chat-empty").classList.remove("hidden");
  renderConvList();
}
async function openConv(id) {
  const c = S.convs.get(id); if (!c) return;
  const switching = S.activeConv !== id;
  S.activeConv = id;
  $("#chat-layout").classList.add("show-chat"); $("#chat-empty").classList.add("hidden"); $("#chat-active").classList.remove("hidden");
  updateChatHeader(); renderConvList();
  if (switching) {
    S.msgs = new Map(S.cache.get(id)); S.editing = null; S.fabCount = 0; S.hasOlder = false;
    const flow = $("#chat-flow"); flow.innerHTML = ""; flow._rendered = false;
    $("#typing-row").classList.add("hidden"); $("#scroll-fab").classList.add("hidden");
    $("#msg-input").value = ""; autosize();
    const cached = S.msgs.size > 0;
    if (cached) { renderChat({ animate: false }); $("#chat-scroll").scrollTop = $("#chat-scroll").scrollHeight; }
    await loadMessages(id);
    if (!matchMedia("(pointer: coarse)").matches) $("#msg-input").focus();
  }
  markReadSoon();
}
function updateChatHeader() {
  const c = S.convs.get(S.activeConv); if (!c) return;
  const u = prof(c.otherId), online = !c.isGroup && S.online.has(u.id), typing = (S.typing.get(c.id) || 0) > Date.now();
  const av = $("#chat-av");
  av.className = `av av-lg ${c.isGroup ? "group" : ""} ${online ? "online" : ""}`;
  if (c.isGroup) { delete av.dataset.uid; av.innerHTML = String(ico("users")); }
  else { av.dataset.uid = u.id; av.innerHTML = u.avatar_url ? `<img src="${esc(u.avatar_url)}" alt="">` : esc(initial(u)); }
  $("#chat-name").textContent = convTitle(c);
  const n = c.memberIds.length + 1, live = c.memberIds.filter(id => S.online.has(id)).length;
  const st = $("#chat-status");
  st.textContent = typing ? "écrit…" : c.isGroup ? `${n} membres${live ? `, ${live} en ligne` : ""}` : online ? "En ligne" : "Conversation privée";
  st.classList.toggle("on", typing || online);
  $("#rate-btn").hidden = c.isGroup;
  $("#chat-peer").onclick = () => c.isGroup ? openGroupInfo(c.id) : go("profile/" + u.id);
}

/* ---------- Messages ---------- */
async function loadMessages(cid, { older = false, merge = false } = {}) {
  let q = db.from("messages").select("*").eq("conversation_id", cid);
  if (older) { const first = [...S.msgs.values()].filter(m => !m._pending).sort((a, b) => new Date(a.created_at) - new Date(b.created_at))[0]; if (first) q = q.lt("created_at", first.created_at); }
  const { data, error } = await q.order("created_at", { ascending: false }).limit(PAGE);
  if (error) return toast(niceError(error), { type: "err" });
  if (S.activeConv !== cid) return;
  if (!older && !merge) S.msgs = new Map();
  (data || []).forEach(m => S.msgs.set(m.id, m));
  if (!merge) S.hasOlder = (data || []).length === PAGE;
  S.cache.set(cid, S.msgs);
  renderChat({ scroll: !older, animate: false, keepScroll: older });
}
ACT.older = async () => { const box = $("#chat-scroll"), h = box.scrollHeight; await loadMessages(S.activeConv, { older: true }); box.scrollTop = box.scrollHeight - h; };

function applyMessage(m) {
  S.msgs.set(m.id, m);
}
function onMessageChange(p) {
  if (p.eventType === "DELETE") { const id = p.old?.id; if (id && S.msgs.delete(id)) renderChat(); return; }
  const m = p.new; if (!m) return;
  const c = S.convs.get(m.conversation_id);
  if (!c) { if (p.eventType === "INSERT") { fetchConvs().then(() => { if (S.convs.has(m.conversation_id)) onMessageChange(p); }); } return; }
  const mine = m.sender_id === me();
  if (p.eventType === "INSERT") {
    c.lastId = m.id; c.lastBody = m.body; c.lastAt = m.created_at; c.lastSender = m.sender_id; c.lastDeleted = false;
    if (!mine) {
      S.typing.delete(c.id); if (S.activeConv === c.id) showTyping();
      if (S.activeConv === c.id && isChatVisible()) markReadSoon();
      else { c.unread = (c.unread || 0) + 1; notifyMessage(c, m); }
    }
  } else if (c.lastId === m.id) { c.lastBody = m.body; c.lastDeleted = !!m.is_deleted; }
  if (S.activeConv === m.conversation_id) {
    const box = $("#chat-scroll"), near = box.scrollHeight - box.scrollTop - box.clientHeight < 140;
    const isNew = !S.msgs.has(m.id);
    applyMessage(m); renderChat({ scroll: near || mine });
    if (isNew && !mine && !near) { S.fabCount++; $("#fab-count").textContent = S.fabCount; $("#fab-count").classList.remove("hidden"); $("#scroll-fab").classList.remove("hidden"); }
    updateChatHeader();
  }
  renderConvList(); updateBadges();
}
function onMemberChange(p) {
  if (p.eventType === "DELETE") { if (S.convs.has(p.old?.conversation_id)) refreshConvsSoon(); return; }
  const r = p.new; if (!r) return;
  if (p.eventType === "INSERT") return void refreshConvsSoon();
  if (p.eventType === "UPDATE") {
    const c = S.convs.get(r.conversation_id); if (!c) return;
    if (r.user_id === me()) c.myRead = r.last_read_at; else { c.otherRead = r.last_read_at; if (S.activeConv === c.id) renderChat(); }
  }
}
function notifyMessage(c, m) {
  const title = c.isGroup ? `${nameOf(m.sender_id)} (${convTitle(c)})` : convTitle(c), text = m.body.trim() === "/rate" ? "t'a demandé un avis" : voiceLabel(m.body);
  addActivity({ kind: "message", text: title, sub: text, route: "messages/" + c.id, key: "msg-" + c.id });
  if (prefs.sounds) blip();
  if (S.route !== "messages" || S.activeConv !== c.id) toast(`${title} : ${text.slice(0, 80)}`, { icon: "chat", ttl: 4800, action: "Ouvrir", onAction: () => go("messages/" + c.id) });
  if (document.hidden && prefs.desktopNotif && "Notification" in window && Notification.permission === "granted") {
    try { const n = new Notification(title, { body: text.slice(0, 120), tag: "msg-" + c.id }); n.onclick = () => { focus(); go("messages/" + c.id); n.close(); }; } catch { /* ignore */ }
  }
}
const markReadSoon = debounce(async () => {
  const cid = S.activeConv; if (!cid || !isChatVisible()) return;
  const c = S.convs.get(cid); if (c && c.unread) { c.unread = 0; renderConvList(); updateBadges(); }
  await db.rpc("mark_conversation_read", { cid });
}, 350);
document.addEventListener("visibilitychange", () => { if (!document.hidden && S.user) { markReadSoon(); refreshAll(true); } });
addEventListener("online", () => refreshAll(true));

/* ---------- Rendu du chat ---------- */
const linkify = s => s.replace(/(https?:\/\/[^\s<]+)/g, m => { const t = m.match(/[.,;:!?)]+$/)?.[0] || ""; const u = t ? m.slice(0, -t.length) : m; return `<a href="${u}" target="_blank" rel="noopener noreferrer">${u}</a>${t}`; });
const emojiOnly = s => { const t = s.trim(); return t.length <= 16 && /^(?:\p{Extended_Pictographic}\uFE0F?(?:\u200D\p{Extended_Pictographic}\uFE0F?)*|\s){1,5}$/u.test(t); };

function msgHtml(m, { grouped, last, seen, lastMine }) {
  const mine = m.sender_id === me(), del = !!m.is_deleted, rate = !del && m.body.trim() === "/rate", editing = S.editing === m.id;
  const conv = S.convs.get(m.conversation_id), peer = prof(conv?.otherId);
  let inner;
  if (del) inner = html`<div class="bubble deleted">${m.deleted_by_name || "Un utilisateur"} a supprimé ce message</div>`;
  else if (rate) {
    const mineRating = [...S.ratings.values()].find(r => r.reviewer_id === me() && r.target_user_id === m.sender_id);
    inner = mine ? html`<div class="rate-card"><strong>${ico("star")} Demande d'avis envoyée</strong><p>${peer.display_name} peut maintenant te noter.</p></div>`
      : html`<div class="rate-card"><strong>${ico("star")} ${prof(m.sender_id).display_name} te demande un avis</strong><p>Tu as bossé ensemble ? Laisse une note, ça aide la communauté.</p><button type="button" class="btn btn-primary small" data-act="rate-from-msg" data-id="${m.sender_id}">${mineRating ? `Modifier mon avis (${mineRating.stars}★)` : "Noter en étoiles"}</button></div>`;
  } else if (editing) inner = html`<div class="edit-box"><textarea id="edit-input" maxlength="2000">${m.body}</textarea><div class="edit-actions"><button class="btn btn-ghost small" data-act="edit-cancel">Annuler</button><button class="btn btn-primary small" data-act="edit-save" data-id="${m.id}">Enregistrer</button></div></div>`;
  else if (fileOf(m.body)) inner = fileHtml(m.body);
  else if (voiceOf(m.body)) inner = voiceHtml(m.body);
  else inner = html`<div class="bubble ${emojiOnly(m.body) ? "jumbo" : ""}">${raw(linkify(esc(m.body)))}</div>`;
  const tools = (!del && !m._pending && !m._failed && !editing) ? html`<div class="msg-tools">
      ${voiceOf(m.body) || fileOf(m.body) ? "" : html`<button data-act="msg-copy" data-id="${m.id}" aria-label="Copier">${ico("copy")}</button>`}
      ${mine && !rate && !voiceOf(m.body) && !fileOf(m.body) ? html`<button data-act="msg-edit" data-id="${m.id}" aria-label="Modifier">${ico("edit")}</button>` : ""}
      ${(mine || isAdmin()) ? html`<button class="del" data-act="msg-del" data-id="${m.id}" aria-label="Supprimer">${ico("trash")}</button>` : ""}
      ${!mine ? html`<button class="del" data-act="msg-report" data-id="${m.id}" aria-label="Signaler">${ico("flag")}</button>` : ""}</div>` : "";
  const status = m._pending ? "" : m._failed ? html`<button class="retry" data-act="retry" data-id="${m.id}">Échec, réessayer</button>` : (mine && lastMine ? (seen ? html`<span class="seen">Vu</span>` : "Envoyé") : "");
  return html`<div class="msg ${mine ? "mine" : "theirs"} ${grouped ? "grouped" : ""} ${last ? "last" : ""} ${m._pending ? "pending" : ""} ${m._failed ? "failed" : ""}" data-id="${m.id}">
    ${conv?.isGroup && !mine && !grouped ? html`<button type="button" class="msg-author" data-act="open-profile" data-id="${m.sender_id}">${avatar(prof(m.sender_id))}<strong>${nameOf(m.sender_id)}</strong></button>` : ""}
    ${inner}${tools}
    <div class="msg-meta"><time>${clock(m.created_at)}</time>${m.edited_at && !del ? html`<span>· modifié</span>` : ""}${status ? html`<span>${status}</span>` : ""}</div></div>`;
}
function renderChat({ scroll = false, animate = true, keepScroll = false } = {}) {
  const cid = S.activeConv; if (!cid) return;
  const c = S.convs.get(cid), box = $("#chat-scroll"), flow = $("#chat-flow");
  const near = box.scrollHeight - box.scrollTop - box.clientHeight < 140;
  const list = [...S.msgs.values()].sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
  const lastMineId = [...list].reverse().find(m => m.sender_id === me() && !m.is_deleted)?.id;
  const items = [];
  if (S.hasOlder) items.push({ key: "older", html: html`<button class="btn btn-soft small older-btn" data-act="older">Voir les messages plus anciens</button>`, enter: false });
  if (!list.length && !S.hasOlder) items.push({ key: "hello", enter: false, html: html`<div class="date-sep"><span>Début de la conversation ${c?.isGroup ? "du groupe" : "avec"} ${convTitle(c)}</span></div>` });
  let prevDay = "", prev = null;
  list.forEach((m, i) => {
    const day = new Date(m.created_at).toDateString(), next = list[i + 1];
    if (day !== prevDay) { items.push({ key: "d-" + day, enter: false, html: html`<div class="date-sep"><span>${dayLabel(m.created_at)}</span></div>` }); prevDay = day; prev = null; }
    const grouped = !!prev && prev.sender_id === m.sender_id && !prev.is_deleted && !m.is_deleted && new Date(m.created_at) - new Date(prev.created_at) < 3e5;
    const last = !next || next.sender_id !== m.sender_id || new Date(next.created_at).toDateString() !== day || new Date(next.created_at) - new Date(m.created_at) >= 3e5 || !!next.is_deleted;
    const seen = !!(c?.otherRead && new Date(c.otherRead) >= new Date(m.created_at));
    items.push({ key: "m-" + m.id, html: msgHtml(m, { grouped, last, seen, lastMine: m.id === lastMineId }), enterClass: "msg enter-msg" });
    prev = m;
  });
  // enterClass : on ajoute seulement la classe d'animation
  items.forEach(it => { if (it.enterClass) it.enterClass = "enter-msg"; });
  reconcile(flow, items, { animate });
  paintVoices(); paintFiles();
  if (keepScroll) return;
  if (scroll || near) requestAnimationFrame(() => box.scrollTo({ top: box.scrollHeight, behavior: "auto" }));
}
function updateFab() {
  const box = $("#chat-scroll"), far = box.scrollHeight - box.scrollTop - box.clientHeight > 220;
  $("#scroll-fab").classList.toggle("hidden", !far);
  if (!far) { S.fabCount = 0; $("#fab-count").classList.add("hidden"); }
}
$("#chat-scroll").addEventListener("scroll", updateFab, { passive: true });
$("#scroll-fab").addEventListener("click", () => { const b = $("#chat-scroll"); b.scrollTo({ top: b.scrollHeight, behavior: "smooth" }); });

/* ---------- Écriture en cours ---------- */
let lastTypingSent = 0;
function sendTyping() {
  if (!prefs.showOnline || !S.channel || Date.now() - lastTypingSent < 900) return;
  lastTypingSent = Date.now();
  S.channel.send({ type: "broadcast", event: "typing", payload: { conv: S.activeConv, from: me() } });
}
function stopTyping() {
  if (!lastTypingSent || !S.channel) return;
  lastTypingSent = 0;
  S.channel.send({ type: "broadcast", event: "typing", payload: { conv: S.activeConv, from: me(), stop: true } });
}
function onTyping(p) {
  if (!p || p.from === me() || !S.convs.has(p.conv)) return;
  S.typingBy = p.from;
  S.typing.set(p.conv, p.stop ? 0 : Date.now() + 2500);
  if (S.activeConv === p.conv) { updateChatHeader(); showTyping(); }
  setTimeout(() => { if (S.activeConv === p.conv) { updateChatHeader(); showTyping(); } }, 2600);
}
function showTyping() {
  const c = S.convs.get(S.activeConv), on = c && (S.typing.get(c.id) || 0) > Date.now();
  $("#typing-row").classList.toggle("hidden", !on);
  if (on) { $("#typing-text").textContent = `${nameOf(S.typingBy)} écrit…`; const b = $("#chat-scroll"); if (b.scrollHeight - b.scrollTop - b.clientHeight < 160) b.scrollTop = b.scrollHeight; }
}

/* ---------- Envoi ---------- */
const input = $("#msg-input");
function autosize() {
  input.style.height = "auto"; input.style.height = Math.min(input.scrollHeight, 140) + "px";
  const n = input.value.length, cnt = $("#msg-count");
  cnt.textContent = `${n}/2000`; cnt.classList.toggle("show", n > 1700);
  $("#send-btn").disabled = !input.value.trim();
  $("#composer").classList.toggle("has-text", !!input.value.trim());
}
input.addEventListener("input", () => { autosize(); if (input.value.trim()) sendTyping(); else stopTyping(); });
input.addEventListener("blur", stopTyping);
input.addEventListener("keydown", e => {
  if (e.key !== "Enter" || e.isComposing) return;
  const send = prefs.enterToSend ? !e.shiftKey : (e.ctrlKey || e.metaKey);
  if (send) { e.preventDefault(); $("#composer").requestSubmit(); }
});
$("#composer").addEventListener("submit", e => {
  e.preventDefault();
  const body = input.value.trim(); if (!body || !S.activeConv) return;
  input.value = ""; autosize(); stopTyping(); sendMessage(body);
});
async function sendMessage(body, retryId, cid = S.activeConv) {
  if (!cid) return;
  if (retryId) S.msgs.delete(retryId);
  const id = crypto.randomUUID(), tmp = { id, conversation_id: cid, sender_id: me(), body, created_at: new Date().toISOString(), is_deleted: false, _pending: true };
  const store = S.activeConv === cid ? S.msgs : (S.cache.get(cid) || new Map());
  store.set(id, tmp); if (store === S.msgs) renderChat({ scroll: true });
  const { data, error } = await db.from("messages").insert({ id, conversation_id: cid, sender_id: me(), body }).select().single();
  if (error) { store.set(id, { ...tmp, _pending: false, _failed: true }); renderChat(); return toast(niceError(error), { type: "err" }); }
  store.set(id, data);
  const c = S.convs.get(cid); if (c) { Object.assign(c, { lastId: data.id, lastBody: data.body, lastAt: data.created_at, lastSender: me(), lastDeleted: false }); }
  if (store === S.msgs) renderChat({ scroll: true });
  renderConvList();
}
ACT.retry = el => { const m = S.msgs.get(el.dataset.id); if (m) sendMessage(m.body, m.id); };
$("#rate-btn").addEventListener("click", async () => {
  const c = S.convs.get(S.activeConv); if (!c) return;
  if (!await confirmDlg({ title: "Demander un avis ?", text: `${prof(c.otherId).display_name} recevra une carte lui proposant de te noter.`, yes: "Envoyer", danger: false })) return;
  sendMessage("/rate");
});

/* ---------- Actions sur un message ---------- */
ACT["msg-copy"] = async el => { const m = S.msgs.get(el.dataset.id); if (!m) return; try { await navigator.clipboard.writeText(m.body); toast("Message copié", { type: "ok", ttl: 1500 }); } catch { /* ignore */ } };
ACT["msg-edit"] = el => { S.editing = el.dataset.id; renderChat(); const t = $("#edit-input"); if (t) { t.focus(); t.setSelectionRange(t.value.length, t.value.length); } };
ACT["edit-cancel"] = () => { S.editing = null; renderChat(); };
ACT["edit-save"] = async el => {
  const m = S.msgs.get(el.dataset.id), next = $("#edit-input")?.value.trim();
  if (!m) return;
  if (!next || next === m.body) { S.editing = null; return renderChat(); }
  S.editing = null; const prev = m; S.msgs.set(m.id, { ...m, body: next, edited_at: new Date().toISOString() }); renderChat();
  const { data, error } = await db.from("messages").update({ body: next, edited_at: new Date().toISOString() }).eq("id", m.id).select().single();
  if (error) { S.msgs.set(m.id, prev); renderChat(); return toast(niceError(error), { type: "err" }); }
  S.msgs.set(m.id, data); renderChat();
};
document.addEventListener("keydown", e => {
  if (e.target.id === "edit-input") {
    if (e.key === "Escape") { e.preventDefault(); ACT["edit-cancel"](); }
    else if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); ACT["edit-save"]({ dataset: { id: S.editing } }); }
  }
});
ACT["msg-del"] = async el => {
  const m = S.msgs.get(el.dataset.id); if (!m) return;
  if (!await confirmDlg({ title: "Supprimer ce message ?", text: "Il sera remplacé par « message supprimé » pour vous deux.", yes: "Supprimer" })) return;
  const by = m.sender_id === me() ? (S.profile.display_name || "Un utilisateur") : `Admin (${S.profile.display_name || "Modérateur"})`;
  const { data, error } = await db.from("messages").update({ is_deleted: true, deleted_by_name: by, body: "[supprimé]" }).eq("id", m.id).select().single();
  if (error) return toast(niceError(error), { type: "err" });
  S.msgs.set(m.id, data); const c = S.convs.get(m.conversation_id); if (c?.lastId === m.id) { c.lastDeleted = true; renderConvList(); }
  renderChat(); toast("Message supprimé", { type: "ok", ttl: 1800 });
};
let reporting = null;
ACT["msg-report"] = el => {
  const m = S.msgs.get(el.dataset.id); if (!m) return;
  reporting = m; $("#report-preview").textContent = voiceLabel(m.body); $("#report-reason").value = ""; openDlg("#dlg-report"); $("#report-reason").focus();
};
$("#report-form").addEventListener("submit", async e => {
  e.preventDefault(); if (!reporting) return;
  const reason = $("#report-reason").value.trim();
  if (reason.length < 3) return toast("Explique en quelques mots ce qui ne va pas.", { type: "err" });
  const { error } = await db.from("message_reports").insert({ message_id: reporting.id, conversation_id: reporting.conversation_id, reporter_id: me(), reported_user_id: reporting.sender_id, message_snapshot: reporting.body, reason });
  if (error) return toast(niceError(error), { type: "err" });
  closeDlg("#dlg-report"); toast("Signalement envoyé aux admins", { type: "ok", icon: "flag" });
});

/* ---------- Notation ---------- */
const STAR_LABELS = ["", "Décevant", "Moyen", "Bien", "Très bien", "Excellent"];
let rateTarget = null, rateStars = 5;
function paintStars(n) { $$("#stars-pick button").forEach(b => b.classList.toggle("on", +b.dataset.star <= n)); $("#star-label").textContent = STAR_LABELS[n]; }
function hasConversationWith(uid) { return [...S.convs.values()].some(c => c.otherId === uid) || S.collabs.get(uid)?.status === "accepted"; }
function openRate(uid) {
  if (!uid || uid === me()) return;
  if (!hasConversationWith(uid)) return toast("Discute d'abord avec cette personne pour pouvoir la noter.", { type: "err" });
  const existing = [...S.ratings.values()].find(r => r.reviewer_id === me() && r.target_user_id === uid);
  rateTarget = uid; rateStars = existing?.stars || 5;
  $("#rate-name").textContent = nameOf(uid); $("#rate-comment").value = existing?.comment || ""; $("#rate-message").textContent = "";
  $("#rate-send").textContent = existing ? "Modifier mon avis" : "Envoyer mon avis";
  paintStars(rateStars); openDlg("#dlg-rate");
}
ACT["rate-from-msg"] = el => openRate(el.dataset.id);
ACT["rate-user"] = el => openRate(el.dataset.id);
$("#stars-pick").addEventListener("click", e => { const b = e.target.closest("button"); if (b) { rateStars = +b.dataset.star; paintStars(rateStars); } });
$("#stars-pick").addEventListener("mouseover", e => { const b = e.target.closest("button"); if (b) paintStars(+b.dataset.star); });
$("#stars-pick").addEventListener("mouseleave", () => paintStars(rateStars));
$("#rate-form").addEventListener("submit", async e => {
  e.preventDefault(); if (!rateTarget) return;
  const btn = $("#rate-send"); btn.classList.add("loading");
  const conv = [...S.convs.values()].find(c => c.otherId === rateTarget);
  const { data, error } = await db.from("ratings").upsert({ conversation_id: conv?.id || null, reviewer_id: me(), target_user_id: rateTarget, stars: rateStars, comment: $("#rate-comment").value.trim() }, { onConflict: "reviewer_id,target_user_id" }).select().single();
  btn.classList.remove("loading");
  if (error) { $("#rate-message").textContent = niceError(error); return; }
  // supprime l'ancien avis local de ce couple (l'id peut changer) puis ajoute le nouveau
  for (const [k, r] of S.ratings) if (r.reviewer_id === me() && r.target_user_id === rateTarget) S.ratings.delete(k);
  S.ratings.set(data.id, data); rebuildRatingIdx();
  closeDlg("#dlg-rate"); toast(`Avis ${rateStars}/5 enregistré`, { type: "ok", icon: "star" });
  renderCurrent(); if (S.activeConv) renderChat();
});

/* ---------- Activité (cloche) ---------- */
function addActivity({ kind, text, sub = "", route: r = "", key }) {
  const existing = key && S.activity.find(a => a.key === key && !a.seen);
  if (existing) Object.assign(existing, { text, sub, t: Date.now() });
  else S.activity.unshift({ id: uuid(), kind, text, sub, route: r, key, t: Date.now(), seen: false });
  S.activity = S.activity.slice(0, 30);
  renderActivity();
}
function renderActivity() {
  const n = S.activity.filter(a => !a.seen).length;
  $("#bell-count").textContent = n; $("#bell-count").classList.toggle("hidden", !n);
  const icons = { post: "plus", message: "chat", rating: "star", report: "flag", collab: "users" };
  $("#activity-list").innerHTML = S.activity.length ? S.activity.map(a => html`<button class="act-item ${a.seen ? "" : "new"}" data-act="open-activity" data-id="${a.id}"><span class="act-ic">${ico(icons[a.kind] || "bell")}</span><span class="act-text"><strong>${a.text}</strong>${a.sub ? html`<span>${a.sub.slice(0, 70)}</span>` : ""}<small>${timeAgo(new Date(a.t).toISOString())}</small></span></button>`).join("") : '<div class="act-empty">Rien de neuf pour l\'instant. Les nouvelles annonces, messages et avis apparaissent ici en direct.</div>';
}
ACT["open-activity"] = el => { const a = S.activity.find(x => x.id === el.dataset.id); if (a?.route) go(a.route); closePops(); };
$("#bell-btn").addEventListener("click", () => {
  const pop = $("#activity-pop"), open = pop.hidden; closePops(); pop.hidden = !open;
  if (open) { renderActivity(); setTimeout(() => { S.activity.forEach(a => a.seen = true); const n = $("#bell-count"); n.classList.add("hidden"); }, 600); }
});
$("#activity-clear").addEventListener("click", () => { S.activity = []; renderActivity(); });
$("#avatar-btn").addEventListener("click", () => { const pop = $("#avatar-pop"), open = pop.hidden; closePops(); pop.hidden = !open; });
