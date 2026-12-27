"use strict";
/* Copier une annonce, prête à coller dans Discord */
ACT["discord-copy"] = async el => {
  const p = [...S.posts.values()].find(x => String(x.id) === el.dataset.id);
  if (!p) return;
  const safe = t => String(t || "").replace(/@/g, "@\u200b"); // évite les @everyone
  const text = `**${safe(p.title)}**\n${safe(p.category)} · ${p.is_busy ? "Occupé" : "Disponible"}\n${safe(p.description)}\n${location.origin}${location.pathname}#/post/${p.id}`;
  try { await navigator.clipboard.writeText(text); toast("Annonce copiée, colle-la dans Discord", { type: "ok" }); }
  catch { toast("Copie impossible dans ce navigateur"); }
};
/* Se souvenir des filtres */
(() => {
  const KEY = "nt-filters", keys = ["cat", "avail", "sort", "fav"];
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || "{}");
    keys.forEach(k => { if (k in saved) S.filter[k] = saved[k]; });
    document.getElementById("sort-select").value = S.filter.sort;
  } catch {}
  addEventListener("pagehide", () => { try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(keys.map(k => [k, S.filter[k]])))); } catch {} });
})();
/* Touche / pour chercher */
addEventListener("keydown", e => {
  if (e.key !== "/" || e.target.closest("input,textarea,select,[contenteditable]") || S.route !== "home") return;
  e.preventDefault(); document.getElementById("search-input").focus();
});

/* Fenêtres intégrées au site (remplacent prompt et confirm du navigateur) */
function ntModal(title, input, ok) {
  return new Promise(res => {
    const o = document.createElement("div"); o.className = "nt-modal";
    const b = document.createElement("div"), h = document.createElement("strong"), row = document.createElement("div");
    h.textContent = title; b.append(h);
    let f = null; if (input) { f = document.createElement("textarea"); f.rows = 3; f.maxLength = 500; b.append(f); }
    const done = v => { o.remove(); res(v); };
    const no = document.createElement("button"), yes = document.createElement("button");
    no.className = "btn btn-soft"; no.textContent = "Annuler"; no.onclick = () => done(input ? null : false);
    yes.className = "btn btn-primary"; yes.textContent = ok; yes.onclick = () => done(input ? (f.value.trim() || null) : true);
    o.onclick = e => { if (e.target === o) no.click(); };
    row.append(no, yes); b.append(row); o.append(b); document.body.append(o); f?.focus();
  });
}
const ntAsk = t => ntModal(t, true, "Envoyer");
const ntConfirm = t => ntModal(t, false, "Confirmer");

/* Notifications : son + notification du PC, même onglet en arrière-plan */
let ntCtx = null, ntRing = null, ntAsked = false;
addEventListener("pointerdown", () => {
  ntCtx ||= new (window.AudioContext || window.webkitAudioContext)(); ntCtx.resume();
  if (!ntAsked && "Notification" in window && Notification.permission === "default") { ntAsked = true; Notification.requestPermission(); }
});
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
function ntDing() {
  if (!ntCtx) return; const t = ntCtx.currentTime;
  [660, 880, 1100].forEach((f, i) => { const o = ntCtx.createOscillator(), g = ntCtx.createGain();
    o.frequency.value = f; g.gain.setValueAtTime(.0001, t + i * .13); g.gain.exponentialRampToValueAtTime(.25, t + i * .13 + .02); g.gain.exponentialRampToValueAtTime(.0001, t + i * .13 + .3);
    o.connect(g).connect(ntCtx.destination); o.start(t + i * .13); o.stop(t + i * .13 + .35); });
}
function ntRingStop() { clearInterval(ntRing); ntRing = null; }
async function ntNotify(title, body, o = {}) {
  ntDing(); if (o.ring) { ntRingStop(); ntRing = setInterval(ntDing, 1800); setTimeout(ntRingStop, 45000); }
  if (document.hasFocus() || !("Notification" in window) || Notification.permission !== "granted") return;
  const opts = { body, tag: o.tag, requireInteraction: !!o.ring };
  const reg = await navigator.serviceWorker?.getRegistration?.();
  try { reg ? reg.showNotification(title, opts) : new Notification(title, opts); } catch {}
}

/* Message depuis une annonce : on précise de laquelle on vient */
{
  const dm = ACT.dm;
  ACT.dm = async el => {
    await dm(el);
    const p = S.posts.get(el.dataset.post); if (!p) return;
    setTimeout(() => { const i = document.getElementById("msg-input"); if (i && !i.value) { i.value = `Salut ! Je t'écris à propos de ton annonce « ${p.title} ». `; i.focus(); i.dispatchEvent(new Event("input")); } }, 350);
  };
}
