"use strict";
/* Intro : le logo file vers le coin haut gauche comme une étoile filante, scintille, puis s'installe */
(() => {
  const root = document.documentElement, veil = document.querySelector(".cl-intro");
  if (!veil) return;
  let reduce = matchMedia("(prefers-reduced-motion:reduce)").matches;
  try { reduce ||= JSON.parse(localStorage.getItem("nexus_talents_prefs_v6") || "{}").reduceMotion; } catch {}
  if (reduce || !veil.animate) return veil.remove();

  root.classList.add("cl-flying");
  const logo = veil.querySelector("img");
  const make = (tag, cls) => { const el = document.createElement(tag); el.className = cls; document.body.append(el); return el; };
  const done = () => { root.classList.remove("cl-flying"); veil.remove(); };
  const safety = setTimeout(done, 9000);

  // Logo visible en haut à gauche, une fois la page prête (sinon le coin de l'écran)
  const findMark = () => [...document.querySelectorAll("#app:not([hidden]) .brand-mark")].find(el => el.getClientRects().length);
  const ready = () => findMark() || document.querySelector("#auth:not([hidden])");

  const fly = () => {
    const mark = findMark(), box = mark?.getBoundingClientRect();
    const end = box ? { x: box.left + box.width / 2, y: box.top + box.height / 2, s: box.width } : { x: 40, y: 40, s: 42 };
    const from = logo.getBoundingClientRect();
    const a = { x: from.left + from.width / 2, y: from.top + from.height / 2 };
    const ctrl = { x: a.x * .8, y: end.y - 40 }; // courbe de la trajectoire

    const cv = make("canvas", "cl-trail"), g = cv.getContext("2d"), dpr = devicePixelRatio || 1;
    cv.width = innerWidth * dpr; cv.height = innerHeight * dpr; g.scale(dpr, dpr);
    veil.classList.add("open");
    document.body.append(logo); logo.className = "cl-flyer";
    logo.getAnimations().forEach(x => x.cancel());

    const DURATION = 1000, LIFE = 550, trail = [];
    let t0;
    const frame = now => {
      t0 ??= now;
      const k = Math.min(1, (now - t0) / DURATION);
      const t = k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      const x = (1 - t) ** 2 * a.x + 2 * (1 - t) * t * ctrl.x + t * t * end.x;
      const y = (1 - t) ** 2 * a.y + 2 * (1 - t) * t * ctrl.y + t * t * end.y;
      const size = from.width + (end.s - from.width) * t;
      Object.assign(logo.style, { left: x + "px", top: y + "px", width: size + "px", height: size + "px" });
      if (k < 1) trail.push({ x, y, w: Math.max(3, size * .09), at: now });
      while (trail.length && now - trail[0].at > LIFE) trail.shift();

      g.clearRect(0, 0, innerWidth, innerHeight);
      g.lineCap = "round"; g.shadowColor = "#fff"; g.shadowBlur = 14;
      for (let i = 1; i < trail.length; i++) {
        const p = trail[i - 1], q = trail[i], life = 1 - (now - q.at) / LIFE;
        g.strokeStyle = `rgba(255,255,255,${life * .85})`; g.lineWidth = q.w * life;
        g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(q.x, q.y); g.stroke();
      }
      if (k === 1 && logo.isConnected) { logo.remove(); sparkle(end); }
      if (k < 1 || trail.length) requestAnimationFrame(frame); else cv.remove();
    };
    requestAnimationFrame(frame);
  };

  // Étoile à quatre branches, 2 s, puis le vrai logo apparaît
  const sparkle = end => {
    const star = make("i", "cl-star");
    star.style.left = end.x + "px"; star.style.top = end.y + "px";
    star.animate([
      { opacity: 0, scale: 0, rotate: "-90deg" },
      { opacity: 1, scale: 1.35, rotate: "0deg", offset: .22 },
      { opacity: 1, scale: 1, rotate: "20deg", offset: .65 },
      { opacity: 0, scale: .3, rotate: "90deg" }
    ], { duration: 2000, easing: "ease-in-out", fill: "forwards" }).onfinish = () => {
      star.remove(); clearTimeout(safety);
      const mark = findMark(); done();
      mark?.animate([{ opacity: 0, scale: .5, filter: "brightness(3)" }, { opacity: 1, scale: 1, filter: "brightness(1)" }], { duration: 600, easing: "cubic-bezier(.34,1.45,.64,1)" });
    };
  };

  const start = performance.now();
  const wait = () => {
    const t = performance.now() - start;
    if ((t > 900 && ready()) || t > 5000) fly(); else requestAnimationFrame(wait);
  };
  requestAnimationFrame(wait);
})();
