"use strict";
/* CROSSLINE STUDIO v6 — utilitaires & effets (neige, guirlande, confettis, dialogues, toasts) */

/* ---------- DOM & templates sûrs ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

// Les templates `html` échappent TOUT ce qu'on interpole (anti-XSS), sauf les fragments eux-mêmes issus de `html`/`raw`.
class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
const raw = s => new Raw(String(s));
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmt = v => (v == null || v === false || v === true) ? "" : v instanceof Raw ? v.s : Array.isArray(v) ? v.map(fmt).join("") : esc(v);
const html = (s, ...v) => new Raw(s.reduce((o, str, i) => o + str + (i < v.length ? fmt(v[i]) : ""), ""));
const ico = (n, cls = "") => raw(`<svg class="i ${cls}"><use href="#i-${n}"/></svg>`);
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const debounce = (fn, ms = 200) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
const reducedMotion = () => document.body.classList.contains("reduce-motion") || matchMedia("(prefers-reduced-motion: reduce)").matches;

/* ---------- Dates ---------- */
const rtf = new Intl.RelativeTimeFormat("fr", { numeric: "auto" });
function timeAgo(iso) {
  const s = (new Date(iso) - Date.now()) / 1000, a = Math.abs(s);
  if (a < 45) return "à l'instant";
  if (a < 3600) return rtf.format(Math.round(s / 60), "minute");
  if (a < 86400) return rtf.format(Math.round(s / 3600), "hour");
  if (a < 86400 * 30) return rtf.format(Math.round(s / 86400), "day");
  return new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
}
const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
function dayLabel(iso) {
  const d = new Date(iso), now = new Date(), y = new Date(now); y.setDate(now.getDate() - 1);
  if (sameDay(d, now)) return "Aujourd'hui";
  if (sameDay(d, y)) return "Hier";
  return d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: d.getFullYear() !== now.getFullYear() ? "numeric" : undefined });
}
const clock = iso => new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
function shortStamp(iso) {
  const d = new Date(iso), now = new Date(), y = new Date(now); y.setDate(now.getDate() - 1);
  if (sameDay(d, now)) return clock(iso);
  if (sameDay(d, y)) return "Hier";
  return d.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" });
}

/* ---------- Réconciliation du DOM : met à jour seulement ce qui change (pas de clignotement, pas de ré-animation) ---------- */
function reconcile(container, items, { stagger = false, animate = true, enterClass = "enter" } = {}) {
  const wasRendered = !!container._rendered;
  const old = new Map();
  for (const el of Array.from(container.children)) { if (el.dataset.key) old.set(el.dataset.key, el); else el.remove(); }
  const tpl = document.createElement("template");
  items.forEach((it, n) => {
    let el = old.get(it.key); old.delete(it.key);
    const s = String(it.html).trim();
    if (!el || el._sig !== s) {
      tpl.innerHTML = s;
      const fresh = tpl.content.firstElementChild;
      fresh.dataset.key = it.key; fresh._sig = s;
      if (!el && animate && it.enter !== false && (wasRendered || stagger)) {
        fresh.classList.add(it.enterClass || enterClass);
        if (stagger && !wasRendered) fresh.style.setProperty("--i", Math.min(n, 14));
      }
      if (el) el.replaceWith(fresh);
      el = fresh;
    }
    const at = container.children[n];
    if (at !== el) container.insertBefore(el, at || null);
  });
  old.forEach(el => el.remove());
  container._rendered = items.length > 0;
}
function renderList(container, items, emptyHtml, opts) {
  if (!items.length) { container.innerHTML = String(emptyHtml || ""); container._rendered = false; return; }
  reconcile(container, items, opts);
}

/* ---------- Toasts ---------- */
function toast(msg, { type = "info", ttl = 3600, icon, action, onAction } = {}) {
  const box = $("#toasts");
  const el = document.createElement("div");
  el.className = `toast ${type}`; el.style.setProperty("--ttl", ttl + "ms");
  el.innerHTML = `<span class="act-ic">${ico(icon || (type === "err" ? "x" : type === "ok" ? "check" : "bell"))}</span><span class="t-msg"></span>`;
  $(".t-msg", el).textContent = msg;
  const rm = () => { el.classList.add("out"); setTimeout(() => el.remove(), 300); };
  if (action) { const b = document.createElement("button"); b.className = "t-act"; b.textContent = action; b.onclick = () => { onAction?.(); rm(); }; el.append(b); }
  box.append(el);
  while (box.children.length > 4) box.firstChild.remove();
  setTimeout(rm, ttl);
  return el;
}
function niceError(e) {
  const m = String(e?.message || e || "Erreur inconnue");
  if (/row-level security|violates.*policy|permission denied/i.test(m)) return "Action refusée par la base de données. As-tu ré-exécuté supabase.sql ?";
  if (/bucket not found/i.test(m)) return "Bucket de stockage introuvable. Ré-exécute supabase.sql.";
  if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return "Connexion impossible. Vérifie ton réseau.";
  if (/duplicate key/i.test(m)) return "Cet élément existe déjà.";
  if (/JWT|expired/i.test(m)) return "Session expirée, reconnecte-toi.";
  return m;
}

/* ---------- Dialogues ---------- */
function openDlg(d) { if (typeof d === "string") d = $(d); if (!d.open) d.showModal(); return d; }
function closeDlg(d) {
  if (typeof d === "string") d = $(d);
  if (!d || !d.open || d.classList.contains("closing")) return;
  const done = () => { d.close(); d.classList.remove("closing"); d.dispatchEvent(new Event("dlgclosed")); };
  if (reducedMotion()) return done();
  d.classList.add("closing"); setTimeout(done, 170);
}
function initDialogs() {
  $$("dialog.modal").forEach(d => {
    d.addEventListener("cancel", e => { e.preventDefault(); closeDlg(d); });
    d.addEventListener("mousedown", e => { if (e.target === d) closeDlg(d); });
  });
  document.addEventListener("click", e => { const x = e.target.closest("[data-close]"); if (x) closeDlg(x.closest("dialog")); });
}
function confirmDlg({ title = "Confirmer ?", text = "", yes = "Confirmer", danger = true } = {}) {
  return new Promise(res => {
    const d = $("#dlg-confirm"), form = $("#confirm-form"), y = $("#confirm-yes");
    $("#confirm-title").textContent = title; $("#confirm-text").textContent = text;
    y.textContent = yes; y.className = "btn " + (danger ? "btn-danger" : "btn-primary");
    let result = false;
    form.onsubmit = e => { e.preventDefault(); result = true; closeDlg(d); };
    $("#confirm-no").onclick = () => closeDlg(d);
    d.addEventListener("dlgclosed", () => res(result), { once: true });
    openDlg(d); y.focus();
  });
}

/* ---------- Images : compression côté navigateur (uploads 5x plus rapides) ---------- */
async function prepareImage(file, { max = 1600, square = 0, quality = .85 } = {}) {
  if (!/^image\/(png|jpe?g|webp)$/.test(file.type)) throw new Error("Format non supporté. Utilise PNG, JPG ou WebP.");
  if (file.size > 15 * 1024 * 1024) throw new Error("Image trop lourde (15 Mo maximum).");
  let bmp;
  try { bmp = await createImageBitmap(file); } catch { return file; }
  let sx = 0, sy = 0, sw = bmp.width, sh = bmp.height, tw, th;
  if (square) { const s = Math.min(bmp.width, bmp.height); sx = (bmp.width - s) / 2; sy = (bmp.height - s) / 2; sw = sh = s; tw = th = Math.min(square, s); }
  else { const k = Math.min(1, max / Math.max(bmp.width, bmp.height)); tw = Math.round(bmp.width * k); th = Math.round(bmp.height * k); if (k === 1 && file.size < 700 * 1024) { bmp.close?.(); return file; } }
  const cv = document.createElement("canvas"); cv.width = tw; cv.height = th;
  cv.getContext("2d").drawImage(bmp, sx, sy, sw, sh, 0, 0, tw, th); bmp.close?.();
  const blob = await new Promise(r => cv.toBlob(r, "image/webp", quality));
  if (!blob || (!square && blob.size >= file.size)) return file;
  return new File([blob], (file.name.replace(/\.[^.]+$/, "") || "image") + ".webp", { type: "image/webp" });
}
const extOf = f => ({ "image/webp": "webp", "image/png": "png", "image/jpeg": "jpg" }[f.type] || "jpg");

/* ---------- Son ---------- */
let _ac;
function blip(freq = 880) {
  try {
    _ac = _ac || new (window.AudioContext || window.webkitAudioContext)();
    const t = _ac.currentTime, o = _ac.createOscillator(), g = _ac.createGain();
    o.type = "sine"; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(freq * 1.5, t + .09);
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.1, t + .02); g.gain.exponentialRampToValueAtTime(.0001, t + .28);
    o.connect(g).connect(_ac.destination); o.start(t); o.stop(t + .3);
  } catch { /* pas de son */ }
}

/* ---------- Compteur animé ---------- */
function countTo(el, to) {
  const from = Number(el.dataset.v || 0); el.dataset.v = to;
  if (reducedMotion() || from === to) { el.textContent = to; return; }
  const t0 = performance.now(), dur = 700;
  const step = t => { const k = clamp((t - t0) / dur, 0, 1), e = 1 - Math.pow(1 - k, 3); el.textContent = Math.round(from + (to - from) * e); if (k < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}

/* ---------- Neige (canvas, 3 profondeurs, vent selon la souris) ---------- */
const Snow = (() => {
  const cv = document.getElementById("snow-canvas"), cx = cv.getContext("2d");
  let W = 0, H = 0, flakes = [], raf = 0, last = 0, wind = 0, target = 0, tw = 0, density = 60, enabled = false;
  const mk = rand => { const z = Math.random(); return { x: Math.random() * W, y: rand ? Math.random() * H : -12, z, r: .7 + z * 2.5, vy: 16 + z * 44, ph: Math.random() * 6.28, sw: .4 + Math.random() }; };
  function resize() { const d = Math.min(devicePixelRatio || 1, 1.5); W = innerWidth; H = innerHeight; cv.width = W * d; cv.height = H * d; cx.setTransform(d, 0, 0, d, 0, 0); fit(); }
  function fit() { const n = Math.round(density * (W < 760 ? .55 : 1) * Math.min(1.4, (W * H) / (1280 * 720))); while (flakes.length < n) flakes.push(mk(true)); flakes.length = Math.min(flakes.length, n); }
  function frame(t) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(.05, (t - last) / 1000 || .016); last = t; tw += dt; wind += (target - wind) * dt * 1.5;
    cx.clearRect(0, 0, W, H); cx.fillStyle = "#fff";
    for (const f of flakes) {
      f.y += f.vy * dt; f.x += (Math.sin(tw * f.sw + f.ph) * 14 * f.z + wind * 34 * f.z) * dt;
      if (f.y > H + 12) { f.y = -12; f.x = Math.random() * W; }
      if (f.x > W + 12) f.x = -12; else if (f.x < -12) f.x = W + 12;
      cx.globalAlpha = .22 + f.z * .62; cx.beginPath(); cx.arc(f.x, f.y, f.r, 0, 6.2832); cx.fill();
      if (f.r > 2.3) { cx.globalAlpha *= .22; cx.beginPath(); cx.arc(f.x, f.y, f.r * 2.2, 0, 6.2832); cx.fill(); }
    }
  }
  function run() { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } }
  function halt() { cancelAnimationFrame(raf); raf = 0; cx.clearRect(0, 0, W, H); }
  addEventListener("resize", debounce(resize, 150));
  addEventListener("pointermove", e => { target = (e.clientX / (W || 1) - .5) * 2; }, { passive: true });
  document.addEventListener("visibilitychange", () => { if (document.hidden) { cancelAnimationFrame(raf); raf = 0; } else if (enabled) run(); });
  resize();
  return { set(on, d) { density = d ?? density; enabled = !!on && !reducedMotion(); document.body.classList.toggle("no-snow", !enabled); if (enabled) { fit(); run(); } else halt(); } };
})();

/* ---------- Confettis aux couleurs du thème ---------- */
const Confetti = (() => {
  const cv = document.getElementById("fx-canvas"), cx = cv.getContext("2d");
  let parts = [], raf = 0, W = 0, H = 0, last = 0;
  function size() { const d = Math.min(devicePixelRatio || 1, 2); W = innerWidth; H = innerHeight; cv.width = W * d; cv.height = H * d; cx.setTransform(d, 0, 0, d, 0, 0); }
  addEventListener("resize", debounce(size, 150)); size();
  function frame(t) {
    const dt = Math.min(.04, (t - last) / 1000 || .016); last = t;
    cx.clearRect(0, 0, W, H);
    parts = parts.filter(p => p.life > 0 && p.y < H + 30);
    for (const p of parts) {
      p.vy += 620 * dt; p.vx *= (1 - 1.1 * dt); p.vy *= (1 - .35 * dt); p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt; p.life -= dt;
      cx.save(); cx.translate(p.x, p.y); cx.rotate(p.rot); cx.globalAlpha = clamp(p.life * 1.6, 0, 1); cx.fillStyle = p.c;
      if (p.shape === 0) cx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); else if (p.shape === 1) { cx.beginPath(); cx.arc(0, 0, p.s / 2.4, 0, 6.2832); cx.fill(); }
      else { cx.beginPath(); for (let i = 0; i < 5; i++) { const a = i * 1.2566 - 1.5708; cx.lineTo(Math.cos(a) * p.s / 1.6, Math.sin(a) * p.s / 1.6); cx.lineTo(Math.cos(a + .6283) * p.s / 3.6, Math.sin(a + .6283) * p.s / 3.6); } cx.closePath(); cx.fill(); }
      cx.restore();
    }
    if (parts.length) raf = requestAnimationFrame(frame); else { raf = 0; cx.clearRect(0, 0, W, H); }
  }
  return {
    burst({ x = innerWidth / 2, y = innerHeight * .35, count = 120 } = {}) {
      if (reducedMotion()) return;
      const cs = getComputedStyle(document.body), colors = ["--accent", "--accent-2", "--accent-3"].map(v => cs.getPropertyValue(v).trim()).concat(["#ffffff", "#ff4d5e", "#4ade80"]);
      for (let i = 0; i < count; i++) {
        const a = Math.random() * 6.2832, v = 220 + Math.random() * 520;
        parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 260, rot: Math.random() * 6, vr: (Math.random() - .5) * 16, s: 7 + Math.random() * 9, c: colors[i % colors.length], shape: i % 3, life: 1.6 + Math.random() * 1.4 });
      }
      if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); }
    }
  };
})();
