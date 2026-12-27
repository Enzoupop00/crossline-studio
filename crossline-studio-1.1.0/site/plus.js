"use strict";
/* Crossline Studio : connexion par e-mail, vus récemment, raccourcis, outils admin, animations */
(() => {
  const calm = () => prefs.reduceMotion || matchMedia("(prefers-reduced-motion:reduce)").matches;

  /* Connexion par lien e-mail (sans mot de passe) */
  if (!DEMO) {
    $("#google-btn").insertAdjacentHTML("afterend", `<div class="cl-mail"><input id="cl-email" type="email" autocomplete="email" placeholder="ton@email.com" aria-label="Adresse e-mail"><button type="button" class="btn btn-soft" id="cl-send">Recevoir un lien</button></div>`);
    const send = async () => {
      const input = $("#cl-email"), btn = $("#cl-send"), msg = $("#auth-msg");
      if (!input.value.trim() || !input.checkValidity()) { msg.textContent = "Entre une adresse e-mail valide."; return; }
      prefs.stayLoggedIn = $("#auth-stay").checked; savePrefs(false);
      btn.classList.add("loading");
      const { error } = await db.auth.signInWithOtp({ email: input.value.trim(), options: { emailRedirectTo: location.origin + location.pathname } });
      btn.classList.remove("loading");
      msg.textContent = error ? niceError(error) : "Lien envoyé. Ouvre ta boîte mail.";
    };
    $("#cl-send").onclick = send;
    $("#cl-email").onkeydown = e => { if (e.key === "Enter") send(); };
  }

  /* Annonces vues récemment */
  const KEY = "cl-recent";
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || "[]"); } catch { return []; } };
  const recent = () => {
    let box = $("#cl-recent");
    if (!box) { $("#creators-head").insertAdjacentHTML("beforebegin", `<div id="cl-recent" class="chips"></div>`); box = $("#cl-recent"); }
    const list = read().map(id => [...S.posts.values()].find(p => String(p.id) === id)).filter(Boolean);
    box.hidden = !list.length;
    box.innerHTML = "<strong>Vus récemment</strong>" + list.map(p => String(html`<a class="chip" href="#/post/${p.id}">${p.title}</a>`)).join("");
  };
  addEventListener("hashchange", () => {
    const m = location.hash.match(/^#\/post\/([^/?]+)/);
    if (m) { try { localStorage.setItem(KEY, JSON.stringify([m[1], ...read().filter(x => x !== m[1])].slice(0, 5))); } catch {} }
    recent();
  });

  /* Raccourcis : N publier, M messages, H accueil */
  addEventListener("keydown", e => {
    if (e.ctrlKey || e.metaKey || e.altKey || $("#app").hidden || $("dialog[open]") || e.target.closest("input,textarea,select,[contenteditable]")) return;
    const to = { n: "publish", m: "messages", h: "" }[e.key.toLowerCase()];
    if (to !== undefined) go(to);
  });

  /* Retour en haut */
  const main = $("#main"), up = document.createElement("button");
  up.id = "cl-up"; up.type = "button"; up.textContent = "↑"; up.setAttribute("aria-label", "Retour en haut");
  up.onclick = () => main.scrollTo({ top: 0, behavior: calm() ? "auto" : "smooth" });
  document.body.append(up);
  main.addEventListener("scroll", () => up.classList.toggle("show", main.scrollTop > 500), { passive: true });

  /* Onde au clic */
  document.addEventListener("pointerdown", e => {
    const b = e.target.closest(".btn,.chip,.nav-item");
    if (!b || calm()) return;
    const r = b.getBoundingClientRect(), dot = document.createElement("i");
    dot.className = "cl-ripple";
    dot.style.left = e.clientX - r.left + "px"; dot.style.top = e.clientY - r.top + "px";
    b.append(dot); setTimeout(() => dot.remove(), 550);
  });

  /* Admin : statistiques, recherche et export */
  const posts = () => [...S.posts.values()];
  const exportCsv = () => {
    const cell = v => `"${String(v ?? "").replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`;
    const rows = [["Titre", "Catégorie", "Créateur", "État", "Date"], ...posts().map(p => [p.title, p.category, nameOf(p.user_id), p.is_busy ? "Occupé" : "Disponible", p.created_at])];
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\ufeff" + rows.map(r => r.map(cell).join(";")).join("\n")], { type: "text/csv" }));
    a.download = "crossline-annonces.csv"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const adminTools = () => {
    let box = $("#cl-admin");
    if (!box) { $("#admin-stats").insertAdjacentHTML("afterend", `<div id="cl-admin" class="card set-card"></div>`); box = $("#cl-admin"); }
    const all = posts(), cats = {};
    all.forEach(p => cats[p.category] = (cats[p.category] || 0) + 1);
    const max = Math.max(1, ...Object.values(cats));
    box.innerHTML = `<div class="set-row"><h3>Vue d'ensemble : ${all.length} annonces, ${all.filter(p => !p.is_busy).length} disponibles</h3><button type="button" class="btn btn-soft small" id="cl-csv">Exporter en CSV</button></div>`
      + Object.entries(cats).sort((a, b) => b[1] - a[1]).map(([c, n]) => String(html`<div class="cl-bar"><span>${c}</span><i style="--w:${n / max}"></i><b>${n}</b></div>`)).join("")
      + `<input id="cl-find" type="search" placeholder="Chercher une annonce ou un créateur" aria-label="Chercher une annonce ou un créateur"><div id="cl-found"></div>`;
    $("#cl-csv").onclick = exportCsv;
    $("#cl-find").oninput = e => {
      const q = e.target.value.trim().toLowerCase();
      $("#cl-found").innerHTML = !q ? "" : all.filter(p => (p.title + " " + nameOf(p.user_id)).toLowerCase().includes(q)).slice(0, 8)
        .map(p => String(html`<a class="pal-item" href="#/post/${p.id}">${p.title}<small>${nameOf(p.user_id)}</small></a>`)).join("") || "Aucun résultat.";
    };
  };

  onReady(async () => {
    for (const [name, fn] of [["home", recent], ["admin", adminTools]]) {
      const previous = ENTER[name];
      ENTER[name] = async a => { await previous?.(a); fn(); };
      if (S.route === name) fn();
    }
    navigator.serviceWorker?.register("sw.js").catch(() => {});
  });
})();

ACT["admin-mode"] = () => {
  try { sessionStorage.setItem("cl-admin-mode", adminMode() ? "0" : "1"); } catch { return toast("Impossible dans ce navigateur", { type: "err" }); }
  location.reload();
};
