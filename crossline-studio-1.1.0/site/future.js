"use strict";
/* Animations (coupables depuis le menu du compte). Aucune couleur du thème n'est changée. */
(() => {
  const KEY = "cl-y5k", body = document.body;
  const read = () => { try { return localStorage.getItem(KEY) !== "0"; } catch { return true; } };
  let on = read();
  const live = () => on && !reducedMotion() && !document.hidden;

  $(".bg").insertAdjacentHTML("afterend", '<canvas id="y5-sky" aria-hidden="true"></canvas><div id="y5-glow" aria-hidden="true"></div><div id="y5-warp" aria-hidden="true"></div>');
  const hero = $("#view-home .home-head");
  hero.insertAdjacentHTML("beforeend", '<div class="y5-orb" aria-hidden="true"><i></i><i></i><i></i><i></i></div>');

  /* bouton marche / arrêt */
  const btn = document.createElement("button");
  btn.type = "button"; btn.className = "menu-item";
  const paint = () => { body.classList.toggle("y5k", on); btn.textContent = on ? "Animations avancées : oui" : "Animations avancées : non"; };
  btn.onclick = () => { on = !on; try { localStorage.setItem(KEY, on ? "1" : "0"); } catch {} paint(); };
  $("#avatar-pop hr").before(btn); paint();

  /* ciel : particules en profondeur, reliées près du curseur, et gerbes au clic */
  const cv = $("#y5-sky"), g = cv.getContext("2d"), colors = ["#ffffff", "#c4c4cc", "#8f8f99"];
  let W = 0, H = 0, mx = -999, my = -999, sparks = [], last = 0;
  const size = () => { W = cv.width = innerWidth; H = cv.height = innerHeight; };
  addEventListener("resize", size); size();
  const stars = Array.from({ length: innerWidth < 700 ? 40 : 90 }, (_, i) => ({ x: Math.random() * 2400, y: Math.random() * 1400, z: .2 + Math.random() * .8, c: colors[i % 3] }));
  const draw = now => {
    requestAnimationFrame(draw);
    if (now - last < 32) return;
    last = now;
    if (!live()) return;
    g.clearRect(0, 0, W, H);
    const ink = body.dataset.theme === "clair" ? "#55555f" : null;
    const near = [];
    for (const s of stars) {
      s.y -= s.z * .6; if (s.y < -5) { s.y = H + 5; s.x = Math.random() * W; }
      const x = s.x % (W + 10);
      g.globalAlpha = .25 + s.z * .6; g.fillStyle = ink || s.c; g.beginPath(); g.arc(x, s.y, s.z * 2, 0, 6.3); g.fill();
      if (Math.hypot(x - mx, s.y - my) < 170) near.push([x, s.y, s.c]);
    }
    for (const [x, y, c] of near) { g.globalAlpha = .45 * (1 - Math.hypot(x - mx, y - my) / 170); g.strokeStyle = ink || c; g.beginPath(); g.moveTo(mx, my); g.lineTo(x, y); g.stroke(); }
    sparks = sparks.filter(p => (p.l -= .045) > 0);
    for (const p of sparks) {
      p.x += p.vx; p.y += p.vy; p.vy += .25;
      g.globalAlpha = p.l; g.fillStyle = p.c; g.fillRect(p.x, p.y, 3, 3);
    }
    g.globalAlpha = 1;
  };
  requestAnimationFrame(draw);

  /* halo du curseur et inclinaison 3D des cartes */
  const glow = $("#y5-glow");
  let tilted = null;
  const flat = () => { tilted?.style.removeProperty("--rx"); tilted?.style.removeProperty("--ry"); tilted = null; };
  document.addEventListener("pointermove", e => {
    mx = e.clientX; my = e.clientY;
    if (!live()) return flat();
    glow.style.transform = `translate(${mx}px,${my}px)`;
    const card = e.target.closest?.(".post-card,.creator-card");
    if (card !== tilted) flat();
    if (!card) return;
    const r = card.getBoundingClientRect(); tilted = card;
    card.style.setProperty("--rx", (.5 - (my - r.top) / r.height) * 9 + "deg");
    card.style.setProperty("--ry", ((mx - r.left) / r.width - .5) * 11 + "deg");
    card.style.setProperty("--mx", mx - r.left + "px"); card.style.setProperty("--my", my - r.top + "px");
  }, { passive: true });
  document.addEventListener("pointerdown", e => {
    if (!live() || !e.target.closest(".btn,.chip,.nav-item")) return;
    for (let i = 0; i < 22; i++) { const a = i / 22 * 6.283, v = 2 + Math.random() * 4; sparks.push({ x: e.clientX, y: e.clientY, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 2, l: 1, c: colors[i % 3] }); }
  });

  /* les annonces surgissent en profondeur quand elles arrivent à l'écran */
  const seen = new WeakSet();
  const io = new IntersectionObserver(list => list.filter(x => x.isIntersecting).forEach((x, i) => {
    io.unobserve(x.target);
    if (live()) x.target.animate([{ opacity: 0, translate: "0 60px", scale: .9, filter: "blur(10px) brightness(2)" }, { opacity: 1, translate: "0 0", scale: 1, filter: "blur(0) brightness(1)" }], { duration: 600, delay: i * 70, easing: "cubic-bezier(.16,1,.3,1)", fill: "backwards" });
  }), { threshold: .1 });
  const watch = () => $$(".post-card").forEach(c => { if (!seen.has(c)) { seen.add(c); io.observe(c); } });
  new MutationObserver(watch).observe($("#main"), { childList: true, subtree: true });
  watch();

  /* faisceau à chaque changement de page */
  const warp = $("#y5-warp");
  addEventListener("hashchange", () => {
    if (!live()) return;
    warp.style.display = "block";
    warp.animate([{ transform: "translateY(-100%)" }, { transform: "translateY(300vh)" }], { duration: 650, easing: "cubic-bezier(.7,0,.3,1)" }).onfinish = () => warp.style.display = "";
  });
})();
