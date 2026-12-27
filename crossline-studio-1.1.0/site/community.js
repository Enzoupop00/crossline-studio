"use strict";
/* Discord (connexion + rôles), outils admin, annonces à tous */
(() => {
  const call = body => db.functions.invoke("discord-roles", { body });
  const SCOPES = "identify email guilds.members.read";
  const redirectTo = () => location.origin + location.pathname;

  // Bouton « Continuer avec Discord » sur l'écran de connexion
  $("#discord-btn").addEventListener("click", async e => {
    prefs.stayLoggedIn = $("#auth-stay").checked; savePrefs(false);
    e.currentTarget.classList.add("loading");
    const { error } = await db.auth.signInWithOAuth({ provider: "discord", options: { redirectTo: redirectTo() + (DEMO && CONFIGURED ? "?demo" : ""), scopes: SCOPES } });
    $("#discord-btn").classList.remove("loading");
    if (error) $("#auth-msg").textContent = niceError(error);
  });

  $('.set-sec[data-sec="compte"]').insertAdjacentHTML("afterbegin", `<div class="card set-card" id="nt-verif"><h3>Discord et rôles</h3>
    <p class="muted" id="nt-state">Vérification en cours…</p>
    <div class="inline-actions"><button type="button" class="btn btn-primary" id="nt-link">Revérifier mes rôles</button></div></div>`);
  $("#nt-link").onclick = async () => {
    const { data } = await db.auth.getUser();
    const linked = data?.user?.identities?.some(i => i.provider === "discord");
    const opts = { provider: "discord", options: { redirectTo: redirectTo(), scopes: SCOPES } };
    const { error } = linked ? await db.auth.signInWithOAuth(opts) : await db.auth.linkIdentity(opts);
    if (error) toast(niceError(error), { type: "err", ttl: 7000 });
  };

  const lockBg = ok => {
    window.clBg = ok; applyAppearance();
    const box = $("#site-bg-url").closest(".bg-picker");
    box.classList.toggle("locked", !ok);
    box.querySelectorAll("#site-bg-url,#site-bg-file").forEach(el => el.disabled = !ok);
    $("#cl-lock")?.remove();
    if (!ok) box.insertAdjacentHTML("beforebegin", `<p id="cl-lock" class="muted">Fond personnalisé réservé : connecte-toi avec Discord avec le rôle requis, puis vérifie tes rôles dans l'onglet Compte.</p>`);
  };
  lockBg(false);

  async function syncRoles() {
    const { data: { session } } = await db.auth.getSession();
    const { data, error } = await call({ action: "sync", provider_token: session?.provider_token || null });
    const state = $("#nt-state");
    lockBg(!error && !!(data?.custom || data?.admin)); // les admins ont tous les avantages VIP
    window.clRank = data?.rank || "";
    window.clFounder = data?.rank === "Fondateur";
    if (S.route === "profile") renderProfile();
    window.clSeller = !!(data?.seller || data?.admin);
    window.clPaint?.();
    if (S.profile) updateChrome();
    if (error || !data) { state.textContent = "La vérification Discord ne répond pas. La fonction « discord-roles » doit être déployée sur Supabase (voir le README)."; return; }
    if (data.banned) { alert("Ce compte est banni."); await db.auth.signOut(); return location.reload(); }
    const role = `Ton rôle : ${data.rank || "Membre"}.` + (data.admin && !adminMode() ? " Active le mode admin depuis ton avatar, en haut à droite." : "");
    state.textContent = data.warning || (!data.linked ? "Aucun compte Discord lié. " + role : data.checked ? "Discord vérifié. " + role : role + " Clique pour revérifier tes rôles.");
    const { data: p } = await db.from("profiles").select("*").eq("id", me()).maybeSingle();
    if (p) { S.profile = { ...S.profile, ...p }; S.profiles.set(p.id, S.profile); updateChrome(); if (isAdmin()) fetchReports(); if (parseHash().name === "admin") route(); }
  }

  const news = (n, live) => {
    if (!n || localStorage.getItem("nt-news") === String(n.id)) return;
    $("#nt-news")?.remove();
    const d = document.createElement("div"); d.id = "nt-news";
    const t = document.createElement("span"); t.textContent = n.body;
    const b = document.createElement("button"); b.className = "btn btn-soft small"; b.textContent = "Fermer";
    b.onclick = () => { localStorage.setItem("nt-news", n.id); d.remove(); };
    d.append(t, b); document.body.append(d);
    if (live) ntNotify("Crossline Studio", n.body, { tag: "news" });
  };

  async function admin() {
    let box = $("#nt-admin");
    if (!box) { $("#view-admin").insertAdjacentHTML("beforeend", `<div id="nt-admin"></div>`); box = $("#nt-admin"); }
    const { data: reports } = await db.from("post_reports").select("*").order("created_at", { ascending: false });
    const row = (p, extra = "") => html`<div class="set-row"><div><strong>${p.title}</strong><small>${nameOf(p.user_id)}${extra}</small></div><div class="inline-actions">
      <button class="btn btn-soft small" data-act="nt-del" data-id="${p.id}">Supprimer l'annonce</button>
      <button class="btn btn-danger small" data-act="nt-ban" data-id="${p.user_id}">Bannir</button></div></div>`;
    const posts = [...S.posts.values()];
    box.innerHTML = String(html`<div class="card set-card"><h3>Message à tout le monde</h3><textarea id="nt-msg" maxlength="500" rows="3"></textarea>
      <div class="inline-actions"><button class="btn btn-primary" data-act="nt-send">Envoyer à tout le monde</button></div></div>`)
      + `<div class="card set-card"><h3>Annonces signalées</h3>` + ((reports || []).map(r => { const p = posts.find(x => String(x.id) === r.post_id); return p ? String(row(p, " : " + r.reason)) : ""; }).join("") || `<p class="muted">Aucun signalement.</p>`)
      + `</div><div class="card set-card"><h3>Toutes les annonces</h3>` + (posts.map(p => String(row(p))).join("") || `<p class="muted">Aucune annonce.</p>`) + `</div>`;
  }
  ACT["nt-send"] = async () => {
    const body = $("#nt-msg").value.trim(); if (!body) return;
    const { error } = await db.from("announcements").insert({ body });
    if (!error) $("#nt-msg").value = "";
    toast(error ? niceError(error) : "Message envoyé", { type: error ? "err" : "ok" });
  };
  ACT["nt-del"] = async el => {
    if (!(await confirmDlg({ title: "Supprimer cette annonce ?", yes: "Supprimer" }))) return;
    const { error } = await db.from("posts").delete().eq("id", el.dataset.id);
    if (error) return toast(niceError(error), { type: "err" });
    S.posts.delete(el.dataset.id); admin(); toast("Annonce supprimée", { type: "ok" });
  };
  ACT["nt-ban"] = async el => {
    const reason = await ntAsk("Raison du bannissement (le compte sera supprimé)"); if (!reason) return;
    const { data, error } = await call({ action: "ban", user_id: el.dataset.id, reason });
    if (error || data?.error) return toast("Bannissement impossible", { type: "err" });
    location.reload();
  };
  ACT["nt-report"] = async el => {
    const reason = await ntAsk("Pourquoi signaler cette annonce ?"); if (!reason) return;
    const { error } = await db.from("post_reports").insert({ post_id: el.dataset.id, reason });
    toast(error ? niceError(error) : "Signalement envoyé aux admins", { type: error ? "err" : "ok" });
  };

  onReady(async () => {
    const previous = ENTER.admin;
    ENTER.admin = async a => { await previous?.(a); admin(); };
    if (S.route === "admin") admin();
    if (DEMO) { lockBg(true); $("#nt-state").textContent = "Mode démo : Discord n'est pas contacté."; return; }
    syncRoles();
    const last = await db.from("announcements").select("*").order("id", { ascending: false }).limit(1);
    news(last.data?.[0]);
    db.channel("nt-news").on("postgres_changes", { event: "INSERT", schema: "public", table: "announcements" }, p => news(p.new, true)).subscribe();
  });
})();
