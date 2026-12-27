"use strict";
/* Collaborateurs et groupes */
S.collabs = new Map(); // autre personne -> { status, mine }
async function fetchCollabs() {
  const { data, error } = await db.from("collaborations").select("*");
  if (error) return console.warn("Collaborateurs :", error.message);
  S.collabs = new Map((data || []).map(r => { const mine = r.requester_id === me(); return [mine ? r.addressee_id : r.requester_id, { status: r.status, mine }]; }));
  await ensureProfiles([...S.collabs.keys()]);
}
const incomingRequests = () => [...S.collabs].filter(([, c]) => c.status === "pending" && !c.mine).map(([id]) => id);
async function onCollabChange() {
  const before = new Map(S.collabs);
  await fetchCollabs();
  for (const [id, c] of S.collabs) {
    const old = before.get(id);
    if (!old && !c.mine && c.status === "pending") { addActivity({ kind: "collab", text: `${nameOf(id)} veut collaborer avec toi`, route: "collabs" }); toast(`${nameOf(id)} veut collaborer avec toi`, { icon: "users", ttl: 6000, action: "Voir", onAction: () => go("collabs") }); if (prefs.sounds) blip(); }
    if (old?.status === "pending" && old.mine && c.status === "accepted") toast(`${nameOf(id)} a accepté ta demande`, { type: "ok" });
  }
  refreshSocial();
}
function refreshSocial() {
  updateBadges();
  if (S.route === "collabs") renderCollabs();
  if (S.route === "profile") renderProfile();
}
function collabButton(uid) {
  const c = S.collabs.get(uid);
  if (!c) return html`<button class="btn btn-soft" data-act="collab-ask" data-id="${uid}">${ico("user-plus")} Collaborer</button>`;
  if (c.status === "accepted") return html`<button class="btn btn-soft" data-act="collab-remove" data-id="${uid}">${ico("check")} Collaborateur</button>`;
  return c.mine ? html`<button class="btn btn-soft" data-act="collab-remove" data-id="${uid}">Demande envoyée, annuler</button>`
    : html`<button class="btn btn-primary" data-act="collab-accept" data-id="${uid}">Accepter la collaboration</button>`;
}
function personRow(id, actions) {
  const u = prof(id);
  return html`<div class="person"><button class="creator" data-act="open-profile" data-id="${id}">${avatar(u, "av-lg")}<span class="c-text"><strong>${u.display_name || "Créateur"}</strong><small>${(u.skills || []).slice(0, 2).join(", ") || "@" + (u.roblox_username || "roblox")}</small></span></button><div class="person-actions">${actions}</div></div>`;
}
function renderCollabs() {
  const accepted = [...S.collabs].filter(([, c]) => c.status === "accepted").map(([id]) => id);
  const sent = [...S.collabs].filter(([, c]) => c.status === "pending" && c.mine).map(([id]) => id);
  const inc = incomingRequests();
  const block = (title, ids, actions) => ids.length ? html`<section><h2>${title}</h2><div class="people">${ids.map(id => personRow(id, actions(id)))}</div></section>` : "";
  $("#collab-lists").innerHTML = String(html`
    ${block("Demandes reçues", inc, id => html`<button class="btn btn-primary small" data-act="collab-accept" data-id="${id}">Accepter</button><button class="btn btn-ghost small" data-act="collab-remove" data-id="${id}">Refuser</button>`)}
    ${block("Mes collaborateurs", accepted, id => html`<button class="btn btn-soft small" data-act="dm" data-id="${id}">${ico("chat")} Message</button><button class="btn btn-soft small" data-act="collab-call" data-id="${id}">${ico("phone")} Appeler</button><button class="icon-btn" data-act="collab-remove" data-id="${id}" aria-label="Retirer">${ico("x")}</button>`)}
    ${block("Demandes envoyées", sent, id => html`<button class="btn btn-ghost small" data-act="collab-remove" data-id="${id}">Annuler</button>`)}
    ${!inc.length && !accepted.length && !sent.length ? html`<div class="empty"><strong>Pas encore de collaborateur</strong><span>Cherche quelqu'un par son pseudo, ou clique sur « Collaborer » sur son profil.</span></div>` : ""}`);
}
ENTER.collabs = async () => { renderCollabs(); await fetchCollabs(); renderCollabs(); };
$("#collab-search").addEventListener("input", debounce(async e => {
  const q = e.target.value.trim().replace(/[%_,()]/g, ""), box = $("#collab-results");
  if (q.length < 2) return void (box.innerHTML = "");
  const [a, b] = await Promise.all(["display_name", "roblox_username"].map(col => db.from("profiles").select("*").ilike(col, `%${q}%`).limit(8)));
  const found = new Map([...(a.data || []), ...(b.data || [])].filter(p => p.id !== me()).map(p => [p.id, p]));
  found.forEach(p => S.profiles.set(p.id, p));
  box.innerHTML = String(found.size ? html`<div class="people">${[...found.keys()].map(id => personRow(id, collabButton(id)))}</div>` : html`<p class="muted">Personne ne correspond à « ${q} ».</p>`);
}, 250));
const searchAgain = () => $("#collab-search").dispatchEvent(new Event("input"));
async function collabDone(error, msg) {
  if (error) return toast(niceError(error), { type: "err" });
  await fetchCollabs(); refreshSocial(); searchAgain(); if (msg) toast(msg, { type: "ok" });
}
ACT["collab-ask"] = async el => collabDone((await db.from("collaborations").insert({ requester_id: me(), addressee_id: el.dataset.id, status: "pending" })).error, "Demande envoyée");
ACT["collab-accept"] = async el => collabDone((await db.from("collaborations").update({ status: "accepted" }).eq("requester_id", el.dataset.id).eq("addressee_id", me())).error, "Vous êtes collaborateurs");
ACT["collab-remove"] = async el => {
  const id = el.dataset.id, c = S.collabs.get(id); if (!c) return;
  if (c.status === "accepted" && !await confirmDlg({ title: "Retirer ce collaborateur ?", text: nameOf(id), yes: "Retirer" })) return;
  const [from, to] = c.mine ? [me(), id] : [id, me()];
  collabDone((await db.from("collaborations").delete().eq("requester_id", from).eq("addressee_id", to)).error);
};
ACT["collab-call"] = async el => { await startConversation(el.dataset.id); const c = [...S.convs.values()].find(x => !x.isGroup && x.otherId === el.dataset.id); if (c) Call.start(c.id); };

/* ---------- Groupes ---------- */
function contactIds(exclude = []) {
  const ids = new Set([...S.collabs].filter(([, c]) => c.status === "accepted").map(([id]) => id));
  S.convs.forEach(c => { if (!c.isGroup && c.otherId) ids.add(c.otherId); });
  return [...ids].filter(id => !exclude.includes(id)).sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
}
const pickList = ids => ids.length ? html`<div class="pick-list">${ids.map(id => html`<label class="pick">${avatar(prof(id))}<span>${nameOf(id)}</span><input type="checkbox" value="${id}"></label>`)}</div>`
  : html`<p class="muted">Ajoute d'abord des collaborateurs ou démarre une conversation avec quelqu'un.</p>`;
const picked = box => $$("input:checked", box).map(i => i.value);
$("#new-group").addEventListener("click", async () => {
  await fetchCollabs(); await ensureProfiles(contactIds());
  $("#group-name").value = ""; $("#group-message").textContent = ""; $("#group-pick").innerHTML = String(pickList(contactIds()));
  openDlg("#dlg-group"); $("#group-name").focus();
});
$("#group-form").addEventListener("submit", async e => {
  e.preventDefault();
  const name = $("#group-name").value.trim(), ids = picked($("#group-pick")), msg = $("#group-message");
  if (!name) return void (msg.textContent = "Donne un nom au groupe.");
  if (!ids.length) return void (msg.textContent = "Choisis au moins une personne.");
  const btn = e.target.querySelector("[type=submit]"); if (btn.disabled) return; btn.disabled = true; // pas de double création
  const { data: cid, error } = await db.rpc("create_group", { group_name: name, member_ids: ids });
  btn.disabled = false;
  if (error) return void (msg.textContent = niceError(error));
  closeDlg("#dlg-group"); await fetchConvs(); go("messages/" + cid);
});
async function openGroupInfo(cid) {
  const c = S.convs.get(cid); if (!c?.isGroup) return;
  await ensureProfiles(c.memberIds);
  const owner = c.ownerId === me();
  $("#group-info").dataset.id = cid;
  $("#group-rename").value = c.name || "";
  $("#group-members").innerHTML = String(html`${[me(), ...c.memberIds].map(id => personRow(id, html`${id === c.ownerId ? html`<span class="tag">Créateur</span>` : owner && id !== me() ? html`<button type="button" class="btn btn-ghost small" data-act="group-kick" data-id="${id}">Retirer</button>` : ""}`))}`);
  const addable = contactIds(c.memberIds); await ensureProfiles(addable);
  $("#group-add").innerHTML = String(addable.length ? pickList(addable) : html`<p class="muted">Tous tes contacts sont déjà dans le groupe.</p>`);
  openDlg("#dlg-group-info");
}
$("#group-info").addEventListener("submit", async e => {
  e.preventDefault();
  const cid = e.currentTarget.dataset.id, c = S.convs.get(cid), name = $("#group-rename").value.trim(), ids = picked($("#group-add"));
  if (name && name !== c.name) { const r = await db.rpc("rename_group", { cid, new_name: name }); if (r.error) return toast(niceError(r.error), { type: "err" }); }
  if (ids.length) { const r = await db.rpc("add_group_members", { cid, member_ids: ids }); if (r.error) return toast(niceError(r.error), { type: "err" }); }
  closeDlg("#dlg-group-info"); await fetchConvs(); if (S.activeConv === cid) { updateChatHeader(); renderChat(); }
});
ACT["group-kick"] = async el => {
  const cid = $("#group-info").dataset.id;
  const { error } = await db.rpc("remove_group_member", { cid, member: el.dataset.id });
  if (error) return toast(niceError(error), { type: "err" });
  await fetchConvs(); updateChatHeader(); openGroupInfo(cid);
};
$("#group-leave").addEventListener("click", async () => {
  const cid = $("#group-info").dataset.id;
  closeDlg("#dlg-group-info");
  if (!await confirmDlg({ title: "Quitter ce groupe ?", text: "Tu ne verras plus ses messages.", yes: "Quitter" })) return;
  const { error } = await db.rpc("leave_group", { cid });
  if (error) return toast(niceError(error), { type: "err" });
  S.cache.delete(cid); S.convs.delete(cid); go("messages"); fetchConvs();
});
