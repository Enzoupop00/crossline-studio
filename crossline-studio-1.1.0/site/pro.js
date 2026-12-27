"use strict";
/* Crossline Studio : espace vendeur, VIP et admin, animations d'ambiance */
(() => {
  const calm = () => prefs.reduceMotion || matchMedia("(prefers-reduced-motion:reduce)").matches;
  const vip = () => DEMO || !!window.clBg, seller = () => DEMO || !!window.clSeller;
  const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k) || ""; localStorage.setItem(k, v); } catch { return ""; } };
  const copy = async t => { try { await navigator.clipboard.writeText(t); toast("Copié", { type: "ok" }); } catch { toast("Copie impossible"); } };

  /* Couleur VIP (visible sur ton écran) */
  const paint = () => {
    const c = vip() ? store("cl-color") : "";
    for (const v of ["--accent", "--silver"]) c ? document.body.style.setProperty(v, c) : document.body.style.removeProperty(v);
  };
  window.clPaint = paint;

  document.body.insertAdjacentHTML("beforeend", `<dialog class="modal" id="cl-space" aria-label="Mon espace"><div class="modal-body"></div></dialog><div id="cl-progress"></div><canvas id="cl-lines" aria-hidden="true"></canvas>`);
  $(".top-right").insertAdjacentHTML("afterbegin", `<button type="button" class="btn btn-primary small" id="cl-open">Mon espace</button>`);
  const dlg = $("#cl-space"), body = dlg.firstElementChild;

  const card = (title, ok, lock, content) => `<section class="cl-card${ok ? "" : " off"}"><h3>${title}</h3>${ok ? content : `<p class="muted">${lock}</p>`}</section>`;
  const open = () => {
    const mine = [...S.posts.values()].filter(p => p.user_id === me());
    body.innerHTML = `<button type="button" class="modal-x" data-x aria-label="Fermer">✕</button><h2>Mon espace</h2>`
      + card("Vendeur", seller(), "Réservé au rôle vendeur.", `<p>${mine.length} annonce(s), ${mine.filter(p => !p.is_busy).length} disponible(s).</p>
        <div class="inline-actions"><button class="btn btn-soft small" data-busy="0">Tout mettre disponible</button><button class="btn btn-soft small" data-busy="1">Tout mettre occupé</button></div>
        <div class="two"><input id="q-job" placeholder="Prestation" aria-label="Prestation"><input id="q-price" type="number" min="0" placeholder="Prix en Robux" aria-label="Prix en Robux"></div>
        <input id="q-days" type="number" min="1" placeholder="Délai en jours" aria-label="Délai en jours"><button class="btn btn-primary" id="q-go">Copier le devis</button>`)
      + card("VIP", vip(), "Réservé au rôle VIP.", `<label class="check-line"><input type="color" id="v-color" value="${store("cl-color") || "#e4e4e9"}"> Couleur de mon interface</label><button class="btn btn-soft small" id="v-reset">Couleur d'origine</button>`)
      + (isAdmin() ? card("Admin", true, "", `<p>${S.profiles.size} membres chargés.</p><div class="inline-actions"><button class="btn btn-primary" id="a-draw">Tirage au sort</button><button class="btn btn-soft" data-goto="admin">Modération</button></div><p id="a-win" class="cl-win"></p>`) : "")
      + card("Découvrir", true, "", `<button class="btn btn-soft" id="d-rand">Une annonce au hasard</button>`);
    dlg.showModal();
  };
  $("#cl-open").onclick = open;

  dlg.addEventListener("click", async e => {
    const t = e.target.closest("button"); if (e.target === dlg) return dlg.close(); if (!t) return;
    if ("x" in t.dataset) dlg.close();
    else if ("busy" in t.dataset) {
      const is_busy = t.dataset.busy === "1";
      const { error } = await db.from("posts").update({ is_busy }).eq("user_id", me());
      if (error) return toast(niceError(error), { type: "err" });
      S.posts.forEach(p => { if (p.user_id === me()) p.is_busy = is_busy; });
      dlg.close(); route(); toast("Annonces mises à jour", { type: "ok" });
    } else if (t.id === "q-go") {
      const job = $("#q-job").value.trim(), price = $("#q-price").value, days = $("#q-days").value;
      if (!job || !price || !days) return toast("Remplis les trois champs");
      copy(`**Devis Crossline Studio**\nPrestation : ${job.replace(/@/g, "@\u200b")}\nPrix : ${price} Robux\nDélai : ${days} jour(s)`);
    } else if (t.id === "v-reset") { store("cl-color", ""); paint(); $("#v-color").value = "#e4e4e9"; }
    else if (t.id === "a-draw") {
      const ids = [...S.profiles.keys()], out = $("#a-win"); if (!ids.length) return;
      let n = 0;
      const spin = () => {
        const id = ids[Math.floor(Math.random() * ids.length)]; out.textContent = nameOf(id);
        if (++n < 18 && !calm()) setTimeout(spin, 40 + n * 8); else { out.textContent = "Gagnant : " + nameOf(id); out.classList.add("done"); }
      };
      out.classList.remove("done"); spin();
    } else if (t.id === "d-rand") {
      const all = [...S.posts.values()]; if (!all.length) return toast("Aucune annonce pour l'instant");
      dlg.close(); go("post/" + all[Math.floor(Math.random() * all.length)].id);
    } else if (t.dataset.goto) { dlg.close(); go(t.dataset.goto); }
  });
  dlg.addEventListener("input", e => { if (e.target.id === "v-color" && vip()) { store("cl-color", e.target.value); paint(); } });

  /* Bandeau défilant */
  const words = ["Builders", "Scripters", "UI designers", "VFX", "Animateurs", "Modélisation 3D"].map(w => `<span>${w}</span>`).join("");
  $("#view-home .home-head").insertAdjacentHTML("afterend", `<div class="cl-marquee" aria-hidden="true"><div>${words + words + words + words}</div></div>`);

  /* Barre de progression et boutons magnétiques */
  const main = $("#main"), bar = $("#cl-progress");
  main.addEventListener("scroll", () => bar.style.transform = `scaleX(${main.scrollTop / Math.max(1, main.scrollHeight - main.clientHeight)})`, { passive: true });
  document.addEventListener("pointermove", e => {
    const b = e.target.closest?.(".btn-primary,.cl-discord"); if (!b || calm()) return;
    const r = b.getBoundingClientRect();
    b.style.translate = `${(e.clientX - r.left - r.width / 2) * .12}px ${(e.clientY - r.top - r.height / 2) * .2}px`;
    b.addEventListener("pointerleave", () => b.style.translate = "", { once: true });
  });

  /* Lignes croisées en fond */
  const cv = $("#cl-lines"), g = cv.getContext("2d");
  const size = () => { cv.width = innerWidth; cv.height = innerHeight; };
  addEventListener("resize", size); size();
  const lines = Array.from({ length: innerWidth < 700 ? 10 : 22 }, (_, i) => ({ x: Math.random() * 2000, y: Math.random() * 1200, v: .6 + Math.random() * 1.8, d: i % 2 ? 1 : -1, l: 60 + Math.random() * 180 }));
  let last = 0;
  const draw = now => {
    requestAnimationFrame(draw);
    if (now - last < 32 || document.hidden) return;
    last = now; g.clearRect(0, 0, cv.width, cv.height);
    if (calm()) return;
    for (const s of lines) {
      s.x += s.v * 2.4; s.y += s.v * s.d;
      if (s.x > cv.width + s.l) { s.x = -s.l; s.y = Math.random() * cv.height; }
      const dy = s.l * .42 * s.d, grad = g.createLinearGradient(s.x - s.l, s.y - dy, s.x, s.y);
      grad.addColorStop(0, "#fff0"); grad.addColorStop(1, "#ffffff55");
      g.strokeStyle = grad; g.beginPath(); g.moveTo(s.x - s.l, s.y - dy); g.lineTo(s.x, s.y); g.stroke();
    }
  };
  requestAnimationFrame(draw);
})();

/* apparition des annonces à l'écran et halo qui suit la souris */
(() => {
  const calm = () => prefs.reduceMotion || matchMedia("(prefers-reduced-motion:reduce)").matches;
  const seen = new WeakSet();
  const io = new IntersectionObserver(entries => {
    let i = 0;
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) continue;
      io.unobserve(target);
      if (!calm()) target.animate(
        [{ opacity: 0, transform: "translateY(48px) scale(.93)", filter: "blur(6px)" }, { opacity: 1, transform: "none", filter: "blur(0)" }],
        { duration: 800, delay: i++ * 80, easing: "cubic-bezier(.16,1,.3,1)", fill: "backwards" });
    }
  }, { threshold: .08 });
  const watch = () => $$(".post-card,.creator-card,.stat-tile").forEach(el => { if (!seen.has(el)) { seen.add(el); io.observe(el); } });
  new MutationObserver(watch).observe($("#main"), { childList: true, subtree: true });
  watch();
  document.addEventListener("pointermove", e => {
    const c = e.target.closest?.(".creator-card,.cl-card,.stat-tile"); if (!c) return;
    const r = c.getBoundingClientRect();
    c.style.setProperty("--mx", e.clientX - r.left + "px"); c.style.setProperty("--my", e.clientY - r.top + "px");
  });
})();
