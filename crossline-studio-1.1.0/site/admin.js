"use strict";
/* Centre de contrôle admin. Chaque action passe par la base : c'est elle qui décide ce qui est autorisé. */
(() => {
  const TABS = [["dash", "Tableau de bord"], ["members", "Membres"], ["posts", "Annonces"], ["ratings", "Avis"], ["news", "Messages globaux"], ["export", "Exports"]];
  const A = { tab: "dash", q: "", filter: "", sort: "recent", sel: new Set(), members: [], news: [] };
  const all = () => [...S.posts.values()], rates = () => [...S.ratings.values()];
  const since = (iso, days) => iso && Date.now() - new Date(iso) < days * 864e5;
  const date = iso => iso ? new Date(iso).toLocaleDateString("fr-FR") : "—";
  const match = text => text.toLowerCase().includes(A.q.toLowerCase());
  const hasLink = p => /https?:\/\/|discord\.gg|www\./i.test(p.title + " " + p.description);
  const duplicates = () => { const n = {}; all().forEach(p => { const k = p.title.trim().toLowerCase(); n[k] = (n[k] || 0) + 1; }); return n; };
  const notes = {
    read: () => { try { return JSON.parse(localStorage.getItem("cl-admin-notes") || "{}"); } catch { return {}; } },
    set: (id, text) => { try { const n = notes.read(); text ? n[id] = text : delete n[id]; localStorage.setItem("cl-admin-notes", JSON.stringify(n)); } catch {} }
  };
  const tile = (n, label) => html`<div class="stat-tile"><strong>${n}</strong><span>${label}</span></div>`;
  const btn = (act, label, id = "", cls = "btn-soft") => html`<button type="button" class="btn ${cls} small" data-adm="${act}" data-id="${id}">${label}</button>`;
  const empty = '<p class="muted">Rien à afficher.</p>';

  async function load() {
    const members = [];
    for (let from = 0; from < 10000; from += 1000) {
      const { data, error } = await db.from("profiles").select("*").order("created_at", { ascending: false }).range(from, from + 999);
      if (error) { toast(niceError(error), { type: "err" }); break; }
      members.push(...data);
      if (data.length < 1000) break;
    }
    A.members = members;
    members.forEach(p => S.profiles.set(p.id, { ...S.profiles.get(p.id), ...p }));
    const news = await db.from("announcements").select("*").order("id", { ascending: false }).limit(30);
    A.news = news.data || [];
  }

  /* ---------- listes ---------- */
  const views = {
    dash() {
      const posts = all(), r = rates(), days = [...Array(14)].map((_, i) => { const d = new Date(); d.setDate(d.getDate() - 13 + i); return d; });
      const counts = days.map(d => posts.filter(p => sameDay(new Date(p.created_at), d)).length), max = Math.max(1, ...counts);
      const top = [...A.members].map(m => [m, posts.filter(p => p.user_id === m.id).length]).filter(x => x[1]).sort((a, b) => b[1] - a[1]).slice(0, 5);
      const feed = [...posts.map(p => [p.created_at, "Annonce : " + p.title, p.user_id]), ...r.map(x => [x.created_at, `Avis ${x.stars}/5 pour ${nameOf(x.target_user_id)}`, x.reviewer_id]), ...A.members.map(m => [m.created_at, "Nouveau membre", m.id])]
        .sort((a, b) => new Date(b[0]) - new Date(a[0])).slice(0, 12);
      return html`<div class="adm-grid">${tile(A.members.length, "membres")}${tile(A.members.filter(m => since(m.created_at, 7)).length, "nouveaux (7 j)")}${tile(posts.length, "annonces")}${tile(posts.filter(p => since(p.created_at, 7)).length, "publiées (7 j)")}${tile(posts.filter(p => !p.is_busy).length, "disponibles")}${tile(S.online.size, "en ligne")}${tile(r.length, "avis")}${tile(r.length ? (r.reduce((s, x) => s + x.stars, 0) / r.length).toFixed(1) : "—", "note moyenne")}</div>
        <h3>Annonces publiées sur 14 jours</h3><div class="adm-chart">${days.map((d, i) => html`<div><b>${counts[i] || ""}</b><i style="--h:${counts[i] / max}"></i>${d.getDate()}</div>`)}</div>
        <h3>Créateurs les plus actifs</h3>${top.length ? top.map(([m, n]) => html`<div class="adm-row"><a class="adm-main" href="#/profile/${m.id}">${m.display_name}</a><small>${n} annonce(s)</small></div>`) : raw(empty)}
        <h3>Activité récente</h3>${feed.map(([when, what, who]) => html`<div class="adm-row"><span class="adm-main">${what}<small>${nameOf(who)}</small></span><small>${timeAgo(when)}</small></div>`)}`;
    },
    members() {
      const count = id => all().filter(p => p.user_id === id).length, note = notes.read();
      let list = A.members.filter(m => match(`${m.display_name} ${m.roblox_username} ${m.id} ${(m.skills || []).join(" ")}`));
      const F = { new: m => since(m.created_at, 7), admin: m => m.is_admin, none: m => !count(m.id), incomplete: m => !m.onboarding_completed, online: m => S.online.has(m.id), noted: m => note[m.id] };
      if (F[A.filter]) list = list.filter(F[A.filter]);
      if (A.sort === "name") list.sort((a, b) => String(a.display_name).localeCompare(b.display_name, "fr"));
      if (A.sort === "posts") list.sort((a, b) => count(b.id) - count(a.id));
      return html`<p class="muted">${list.length} membre(s)${list.length > 100 ? ", 100 affichés" : ""}</p><div class="adm-list">${list.slice(0, 100).map(m => html`<div class="adm-row">${avatar(m)}
        <span class="adm-main"><strong>${m.display_name}${m.is_admin ? " · admin" : ""}</strong><small>@${m.roblox_username || "?"} · inscrit le ${date(m.created_at)} · ${count(m.id)} annonce(s) · ${ratingOf(m.id).count} avis</small>${note[m.id] ? html`<small>Note : ${note[m.id]}</small>` : ""}</span>
        <a class="btn btn-soft small" href="#/profile/${m.id}">Profil</a>${btn("copy", "Copier l'ID", m.id)}${btn("note", "Note", m.id)}
        ${m.id === me() ? "" : html`<button type="button" class="btn btn-soft small" data-act="dm" data-id="${m.id}">Message</button>`}
        ${m.id === me() || m.is_admin ? "" : html`<button type="button" class="btn btn-danger small" data-act="nt-ban" data-id="${m.id}">Bannir</button>`}</div>`)}</div>`;
    },
    posts() {
      const dup = duplicates();
      let list = all().filter(p => match(`${p.title} ${p.description} ${nameOf(p.user_id)} ${p.category}`));
      const F = { available: p => !p.is_busy, busy: p => p.is_busy, link: hasLink, dup: p => dup[p.title.trim().toLowerCase()] > 1, noimg: p => !p.image_url, old: p => !since(p.created_at, 30) };
      if (F[A.filter]) list = list.filter(F[A.filter]);
      if (A.sort === "name") list.sort((a, b) => a.title.localeCompare(b.title, "fr"));
      else list.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
      A.shown = list.slice(0, 100).map(p => String(p.id));
      return html`<div class="adm-bar">${btn("all", "Tout cocher")}${btn("none", "Tout décocher")}${btn("avail", "Marquer disponibles")}${btn("busy", "Marquer occupées")}${btn("del", "Supprimer", "", "btn-danger")}<span class="muted">${A.sel.size} cochée(s) · ${list.length} résultat(s)</span></div>
        <div class="adm-list">${list.slice(0, 100).map(p => html`<div class="adm-row"><input type="checkbox" data-pick="${p.id}" aria-label="Cocher" ${A.sel.has(String(p.id)) ? raw("checked") : ""}>
        <span class="adm-main"><a href="#/post/${p.id}">${p.title}</a><small>${nameOf(p.user_id)} · ${p.category} · ${date(p.created_at)} · ${p.is_busy ? "occupé" : "disponible"}${hasLink(p) ? " · contient un lien" : ""}</small></span></div>`)}</div>`;
    },
    ratings() {
      let list = rates().filter(r => match(`${r.comment} ${nameOf(r.reviewer_id)} ${nameOf(r.target_user_id)}`));
      if (A.filter) list = list.filter(r => A.filter === "low" ? r.stars <= 2 : r.stars >= 4);
      return list.length ? html`<div class="adm-list">${list.slice(0, 100).map(r => html`<div class="adm-row"><span class="adm-main"><strong>${r.stars}/5 · ${nameOf(r.reviewer_id)} → ${nameOf(r.target_user_id)}</strong><small>${r.comment || "Sans commentaire"} · ${date(r.created_at)}</small></span>${btn("unrate", "Supprimer", r.id, "btn-danger")}</div>`)}</div>` : raw(empty);
    },
    news() {
      return html`<div class="adm-bar">${btn("tpl", "Maintenance", "Maintenance prévue ce soir, l'application peut être coupée quelques minutes.")}${btn("tpl", "Mise à jour", "Une nouvelle version est disponible. Redémarre l'application pour l'installer.")}${btn("tpl", "Événement", "Nouvel événement sur le Discord Crossline Studio, viens voir !")}${btn("tpl", "Règles", "Rappel : restez respectueux et ne partagez jamais vos mots de passe.")}</div>
        <textarea id="adm-news" rows="3" maxlength="500" placeholder="Message visible par tout le monde" aria-label="Message global"></textarea><div class="adm-bar">${btn("send", "Envoyer à tout le monde", "", "btn-primary")}</div>
        <h3>Historique</h3>${A.news.length ? A.news.map(n => html`<div class="adm-row"><span class="adm-main">${n.body}<small>${date(n.created_at)}</small></span>${btn("reuse", "Réutiliser", n.id)}${btn("unnews", "Supprimer", n.id, "btn-danger")}</div>`) : raw(empty)}`;
    },
    export() {
      return html`<p class="muted">Les fichiers contiennent des données de membres : garde-les pour toi.</p><div class="adm-bar">${btn("x-members", "Membres (CSV)")}${btn("x-posts", "Annonces (CSV)")}${btn("x-ratings", "Avis (CSV)")}${btn("x-json", "Sauvegarde complète (JSON)", "", "btn-primary")}</div>`;
    }
  };
  const FILTERS = {
    members: [["", "Tous"], ["new", "Nouveaux (7 j)"], ["online", "En ligne"], ["admin", "Admins"], ["none", "Sans annonce"], ["incomplete", "Profil incomplet"], ["noted", "Avec une note"]],
    posts: [["", "Toutes"], ["available", "Disponibles"], ["busy", "Occupées"], ["link", "Avec un lien"], ["dup", "Titres en double"], ["noimg", "Sans image"], ["old", "Plus de 30 jours"]],
    ratings: [["", "Tous les avis"], ["low", "1 à 2 étoiles"], ["high", "4 à 5 étoiles"]]
  };
  const body = () => { const b = $("#adm-body"); if (b) b.innerHTML = String(views[A.tab]()); };

  /* La structure n'est refaite qu'au changement d'onglet, pour garder le curseur dans la recherche. */
  function render() {
    if (!isAdmin()) return;
    let box = $("#adm");
    if (!box) {
      $("#admin-stats").insertAdjacentHTML("beforebegin", '<div id="adm" class="card set-card adm"></div>'); box = $("#adm");
      box.addEventListener("click", click);
      box.addEventListener("input", e => { if (e.target.id === "adm-q") { A.q = e.target.value; body(); } });
      box.addEventListener("change", e => {
        const t = e.target;
        if (t.id === "adm-filter") { A.filter = t.value; A.sel.clear(); body(); }
        else if (t.id === "adm-sort") { A.sort = t.value; body(); }
        else if (t.dataset.pick) { t.checked ? A.sel.add(t.dataset.pick) : A.sel.delete(t.dataset.pick); body(); }
      });
    }
    const f = FILTERS[A.tab];
    box.innerHTML = String(html`<div class="adm-tabs">${TABS.map(([id, label]) => btn("tab", label, id, id === A.tab ? "btn-primary" : "btn-soft"))}${btn("reload", "Actualiser")}</div>
      ${f ? html`<div class="adm-bar"><input type="search" id="adm-q" placeholder="Rechercher" aria-label="Rechercher" value="${A.q}"><select id="adm-filter" aria-label="Filtre">${f.map(([v, l]) => html`<option value="${v}" ${v === A.filter ? raw("selected") : ""}>${l}</option>`)}</select>${A.tab === "ratings" ? "" : html`<select id="adm-sort" aria-label="Tri"><option value="recent">Plus récents</option><option value="name">Par nom</option>${A.tab === "members" ? raw('<option value="posts">Plus d\'annonces</option>') : ""}</select>`}</div>` : ""}
      <div id="adm-body" class="adm"></div>`);
    if ($("#adm-sort")) $("#adm-sort").value = A.sort;
    body();
  }

  function download(name, content, type) {
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([content], { type })); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  const csv = (name, head, rows) => {
    const cell = v => `"${String(v ?? "").replace(/^[=+\-@\t\r]/, "'$&").replace(/"/g, '""')}"`;
    download(name, "\ufeff" + [head, ...rows].map(r => r.map(cell).join(";")).join("\n"), "text/csv");
  };
  /* La base peut refuser sans erreur (0 ligne touchée) : on compte ce qui a vraiment changé. */
  const done = (error, data, asked) => {
    if (error) return toast(niceError(error), { type: "err" });
    const n = data?.length || 0;
    toast(n === asked ? `${n} élément(s) traité(s)` : `${n} sur ${asked} : la base a refusé le reste`, { type: n === asked ? "ok" : "err", ttl: 5000 });
  };

  async function click(e) {
    const t = e.target.closest("[data-adm]"); if (!t || !isAdmin()) return;
    const act = t.dataset.adm, id = t.dataset.id;
    if (act === "tab") { Object.assign(A, { tab: id, q: "", filter: "", sort: "recent" }); A.sel.clear(); return render(); }
    if (act === "reload") { await load(); render(); return toast("Données actualisées", { type: "ok" }); }
    if (act === "copy") { try { await navigator.clipboard.writeText(id); toast("ID copié", { type: "ok" }); } catch { toast("Copie impossible"); } return; }
    if (act === "note") { const text = await ntAsk("Note privée, gardée sur ce PC seulement : " + nameOf(id)); if (text) { notes.set(id, text); body(); } return; }
    if (act === "all") { A.shown.forEach(x => A.sel.add(x)); return body(); }
    if (act === "none") { A.sel.clear(); return body(); }
    if (act === "avail" || act === "busy" || act === "del") {
      const ids = [...A.sel]; if (!ids.length) return toast("Coche au moins une annonce");
      if (!await confirmDlg({ title: `${act === "del" ? "Supprimer" : "Modifier"} ${ids.length} annonce(s) ?`, text: act === "del" ? "Cette action est définitive." : "", yes: "Confirmer", danger: act === "del" })) return;
      const q = db.from("posts");
      const { data, error } = await (act === "del" ? q.delete() : q.update({ is_busy: act === "busy" })).in("id", ids).select();
      (data || []).forEach(p => act === "del" ? S.posts.delete(p.id) : S.posts.set(p.id, p));
      A.sel.clear(); body(); return done(error, data, ids.length);
    }
    if (act === "unrate") {
      if (!await confirmDlg({ title: "Supprimer cet avis ?", yes: "Supprimer" })) return;
      const { data, error } = await db.from("ratings").delete().eq("id", id).select();
      (data || []).forEach(r => S.ratings.delete(r.id)); rebuildRatingIdx(); body(); return done(error, data, 1);
    }
    if (act === "tpl") { $("#adm-news").value = id; return; }
    if (act === "reuse") { $("#adm-news").value = A.news.find(n => String(n.id) === id)?.body || ""; return; }
    if (act === "send") {
      const text = $("#adm-news").value.trim(); if (!text) return toast("Écris d'abord un message");
      if (!await confirmDlg({ title: "Envoyer à tout le monde ?", text, yes: "Envoyer", danger: false })) return;
      const { error } = await db.from("announcements").insert({ body: text });
      if (error) return toast(niceError(error), { type: "err" });
      await load(); body(); return toast("Message envoyé", { type: "ok" });
    }
    if (act === "unnews") {
      if (!await confirmDlg({ title: "Supprimer ce message ?", yes: "Supprimer" })) return;
      const { data, error } = await db.from("announcements").delete().eq("id", id).select();
      await load(); body(); return done(error, data, 1);
    }
    const members = () => csv("crossline-membres.csv", ["ID", "Nom", "Roblox", "Métiers", "Inscription", "Admin"], A.members.map(m => [m.id, m.display_name, m.roblox_username, (m.skills || []).join(", "), m.created_at, m.is_admin ? "oui" : "non"]));
    if (act === "x-members") members();
    if (act === "x-posts") csv("crossline-annonces.csv", ["ID", "Titre", "Métier", "Créateur", "Description", "État", "Date"], all().map(p => [p.id, p.title, p.category, nameOf(p.user_id), p.description, p.is_busy ? "Occupé" : "Disponible", p.created_at]));
    if (act === "x-ratings") csv("crossline-avis.csv", ["De", "Pour", "Étoiles", "Commentaire", "Date"], rates().map(r => [nameOf(r.reviewer_id), nameOf(r.target_user_id), r.stars, r.comment, r.created_at]));
    if (act === "x-json") download("crossline-sauvegarde.json", JSON.stringify({ date: new Date().toISOString(), membres: A.members.map(({ settings, ...m }) => m), annonces: all(), avis: rates(), messages_globaux: A.news }, null, 2), "application/json");
  }

  onReady(() => {
    const previous = ENTER.admin;
    ENTER.admin = async a => { await previous?.(a); if (!isAdmin()) return; await load(); render(); };
    if (S.route === "admin") ENTER.admin();
  });
})();
