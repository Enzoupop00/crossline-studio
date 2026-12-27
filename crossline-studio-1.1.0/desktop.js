"use strict";
(() => {
  const root = document.documentElement; root.classList.add("cl-app");

  /* Économie pour les jeux : fenêtre pas au premier plan = aucune animation ni neige */
  const raf = window.requestAnimationFrame.bind(window), waiting = [];
  const idle = () => document.hidden || !document.hasFocus();
  window.requestAnimationFrame = fn => idle() ? waiting.push(fn) : raf(fn);
  const update = () => { root.classList.toggle("cl-idle", idle()); if (!idle()) waiting.splice(0).forEach(raf); };
  for (const ev of ["focus", "blur"]) addEventListener(ev, update);
  document.addEventListener("visibilitychange", update);

  /* Sons propres à l'app */
  const ctx = new AudioContext();
  let ringTimer = null, ringEnd = null, lastChime = 0, voices = [];
  const note = (freq, at, len, vol) => {
    const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + at;
    o.type = "sine"; o.frequency.value = freq;
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + .015); g.gain.exponentialRampToValueAtTime(.0001, t + len);
    o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + len + .02);
    voices.push(o); o.onended = () => voices = voices.filter(v => v !== o);
  };
  const chime = () => {
    if (!prefs.sounds || ringTimer || Date.now() - lastChime < 1200) return;
    lastChime = Date.now(); ctx.resume(); note(880, 0, .35, .18); note(1318.5, .09, .5, .14);
  };
  const phrase = () => [659.3, 830.6, 987.8, 830.6, 1318.5].forEach((f, i) => { note(f, i * .16, .34, .2); note(f, i * .16 + 1.05, .3, .12); });
  const stop = () => { clearInterval(ringTimer); clearTimeout(ringEnd); ringTimer = null; voices.forEach(v => v.stop()); voices = []; clApp.ringStop(); };
  const ring = () => { stop(); if (!prefs.sounds) return; ctx.resume(); phrase(); ringTimer = setInterval(phrase, 2800); ringEnd = setTimeout(stop, 45000); };

  /* Remplace le système de notification du site */
  window.ntDing = chime;
  window.blip = chime;
  window.ntRingStop = stop;
  window.ntNotify = async (title, body, o = {}) => {
    o.ring ? ring() : chime();
    clApp.notify({ title, body, ring: !!o.ring });
  };
  window.Notification = class {
    static permission = "granted";
    static async requestPermission() { return "granted"; }
    constructor(title, o = {}) {
      const route = o.tag?.startsWith("msg-") ? "messages/" + o.tag.slice(4) : "";
      clApp.notify({ title, body: o.body, route });
    }
    close() {}
  };
  clApp.onOpen(route => go(route));

  /* Nouvelle version téléchargée : on propose de redémarrer, sans couper la personne */
  let announced = false;
  const offer = v => { if (!v || announced) return; announced = true; toast(`Version ${v} prête`, { type: "ok", ttl: 30000, action: "Redémarrer", onAction: () => clApp.installUpdate() }); };
  clApp.onUpdate(offer);
  clApp.updateVersion().then(offer);
  addEventListener("offline", () => toast("Connexion internet perdue", { type: "err", ttl: 5000 }));
  addEventListener("online", () => toast("Connexion rétablie", { type: "ok" }));
  if (!prefs.desktopNotif) { prefs.desktopNotif = true; savePrefs(false); }
})();
