"use strict";
/* Appels vocaux, caméra et partage d'écran, à deux ou en groupe (WebRTC en maillage, signalisation Supabase).
   Chaque connexion a 3 canaux fixes : micro, caméra, écran. On les allume/éteint sans renégocier. */
const Call = (() => {
  // Pour les réseaux très fermés, ajoute ici un serveur TURN : { urls: "turn:...", username: "...", credential: "..." }
  const ICE = { iceServers: [{ urls: "stun:stun.l.google.com:19302" }, { urls: "stun:stun1.l.google.com:19302" }] };
  const COLORS = ["#e9b384", "#c4a1d9", "#8fc9b9", "#e8a0a8", "#9db7e8", "#d9cf85"];
  let call = null, ringing = null, ringTimer = null;   // call = { conv, peers: Map, local: { mic, cam, screen } }
  const orphans = new Map();                           // candidats ICE arrivés avant l'offre
  const root = () => $("#call"), grid = () => $("#call-grid");

  async function send(to, kind, payload = {}, conv = call?.conv) {
    const { error } = await db.from("call_signals").insert({ conversation_id: conv, sender_id: me(), recipient_id: to, kind, payload });
    if (error) console.warn("Signal d'appel :", error.message);
    return !error;
  }
  const others = conv => S.convs.get(conv)?.memberIds || [];
  const myState = () => ({ mic: !!call?.local.mic?.enabled, cam: !!call?.local.cam, screen: !!call?.local.screen });
  const shareState = () => call?.peers.forEach((_, id) => send(id, "state", myState()));

  async function start(conv = S.activeConv) {
    if (call) return call.conv === conv ? show() : toast("Tu es déjà dans un appel.");
    const to = others(conv); if (!to.length) return toast("Il n'y a personne à appeler.");
    if (!await begin(conv)) return;
    const sent = await Promise.all(to.map(id => send(id, "join", { ring: true })));
    if (!sent.some(Boolean)) { finish(); return toast("Appel impossible. Exécute le fichier supabase.sql à jour.", { type: "err", ttl: 7000 }); }
    ringTimer = setTimeout(() => { if (call && !call.peers.size) { leave(); toast("Pas de réponse"); } }, 45000);
  }
  async function begin(conv) {
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
    catch { toast("Micro refusé ou introuvable. Autorise-le dans ton navigateur.", { type: "err" }); return false; }
    call = { conv, peers: new Map(), local: { mic: stream.getAudioTracks()[0], cam: null, screen: null } };
    show(); render(); meter(me(), stream);
    return true;
  }

  function makePeer(id) {
    drop(id, true);
    const pc = new RTCPeerConnection(ICE);
    const p = { id, pc, ice: [], tracks: {}, state: { mic: true }, audio: new Audio() };
    p.audio.autoplay = true;
    pc.onicecandidate = e => e.candidate && call && send(id, "ice", e.candidate.toJSON());
    pc.ontrack = e => {
      const slot = ["mic", "cam", "screen"][pc.getTransceivers().indexOf(e.transceiver)];
      p.tracks[slot] = e.track;
      if (slot === "mic") { const s = new MediaStream([e.track]); p.audio.srcObject = s; p.audio.play().catch(() => {}); meter(id, s); }
      render();
    };
    pc.onconnectionstatechange = () => { if (call?.peers.get(id) !== p) return; if (pc.connectionState === "failed") { toast(`Connexion perdue avec ${nameOf(id)}`, { type: "err" }); drop(id); } else render(); };
    call.peers.set(id, p);
    for (const c of orphans.get(id) || []) p.ice.push(c);
    orphans.delete(id);
    return p;
  }
  async function attach(p) { // branche mes pistes sur les 3 canaux
    const tr = p.pc.getTransceivers(), l = call.local;
    await Promise.all([l.mic, l.cam, l.screen].map((t, i) => tr[i]?.sender.replaceTrack(t)));
  }
  async function offerTo(id) {
    const p = makePeer(id);
    ["audio", "video", "video"].forEach(k => p.pc.addTransceiver(k, { direction: "sendrecv" }));
    await attach(p);
    await p.pc.setLocalDescription(await p.pc.createOffer());
    await send(id, "offer", { sdp: p.pc.localDescription.toJSON(), state: myState() });
    render();
  }
  async function answerTo(id, payload) {
    const p = makePeer(id); p.state = payload.state || p.state;
    await p.pc.setRemoteDescription(payload.sdp);
    p.pc.getTransceivers().forEach(t => { t.direction = "sendrecv"; });
    await attach(p);
    await p.pc.setLocalDescription(await p.pc.createAnswer());
    await send(id, "answer", { sdp: p.pc.localDescription.toJSON(), state: myState() });
    flush(p); render();
  }
  function flush(p) { if (p.pc.remoteDescription) p.ice.splice(0).forEach(c => p.pc.addIceCandidate(c).catch(() => {})); }
  function drop(id, silent) {
    const p = call?.peers.get(id); if (!p) return;
    call.peers.delete(id); p.pc.close(); p.audio.srcObject = null; unmeter(id);
    if (!silent) render();
  }

  async function onSignal(s) {
    if (s.recipient_id !== me() || Date.now() - new Date(s.created_at || Date.now()) > 60000) return;
    const from = s.sender_id, mine = call && call.conv === s.conversation_id;
    if (s.kind === "join") {
      if (mine) { clearTimeout(ringTimer); return offerTo(from); }
      if (call) return send(from, "reject", { busy: true }, s.conversation_id);
      if (s.payload.ring && !ringing) incoming(s.conversation_id, from);
    } else if (s.kind === "offer") {
      if (!mine) return;
      const p = call.peers.get(from);
      if (p && p.pc.signalingState === "have-local-offer" && me() < from) return; // les deux ont proposé en même temps
      clearTimeout(ringTimer); await answerTo(from, s.payload);
    } else if (s.kind === "answer") {
      const p = mine && call.peers.get(from);
      if (p?.pc.signalingState === "have-local-offer") { p.state = s.payload.state || p.state; await p.pc.setRemoteDescription(s.payload.sdp); flush(p); render(); }
    } else if (s.kind === "ice") {
      const p = mine && call.peers.get(from);
      if (p) { p.ice.push(s.payload); flush(p); }
      else orphans.set(from, [...(orphans.get(from) || []), s.payload].slice(-40));
    } else if (s.kind === "state") {
      const p = mine && call.peers.get(from); if (p) { p.state = s.payload; render(); }
    } else if (s.kind === "hangup") {
      if (ringing?.conv === s.conversation_id && ringing.from === from) return stopRinging();
      if (!mine) return;
      drop(from);
      if (!S.convs.get(call.conv)?.isGroup || !call.peers.size) { toast(`${nameOf(from)} a raccroché`); finish(); }
    } else if (s.kind === "reject" && mine) {
      toast(s.payload.busy ? `${nameOf(from)} est déjà en appel` : `${nameOf(from)} a refusé l'appel`);
      if (!S.convs.get(call.conv)?.isGroup) finish();
    }
  }

  async function incoming(conv, from) {
    ringing = { conv, from };
    await ensureProfiles([from]); if (!S.convs.has(conv)) await fetchConvs();
    if (ringing?.conv !== conv) return;
    const c = S.convs.get(conv), box = $("#incoming");
    box.innerHTML = String(html`${avatar(prof(from), "av-lg")}<div><strong>${nameOf(from)}</strong><small>${c?.isGroup ? "Appel dans " + convTitle(c) : "t'appelle"}</small></div>
      <button type="button" class="round ok" data-act="call-accept" aria-label="Répondre">${ico("phone")}</button>
      <button type="button" class="round end" data-act="call-refuse" aria-label="Refuser">${ico("hangup")}</button>`);
    box.hidden = false;
    ntNotify("Appel entrant", `${nameOf(from)} t'appelle sur Crossline Studio`, { ring: true, tag: "call" });
    ringTimer = setTimeout(stopRinging, 45000);
  }
  function stopRinging() { ringing = null; ntRingStop(); clearTimeout(ringTimer); $("#incoming").hidden = true; }
  ACT["call-accept"] = async () => {
    const r = ringing; if (!r) return; stopRinging();
    if (!await begin(r.conv)) return send(r.from, "reject", {}, r.conv);
    for (const id of others(r.conv)) send(id, "join", { ring: false });
  };
  ACT["call-refuse"] = () => { const r = ringing; if (!r) return; stopRinging(); send(r.from, "reject", {}, r.conv); };

  /* ---------- Commandes ---------- */
  ACT["call-mic"] = () => { const t = call.local.mic; t.enabled = !t.enabled; render(); shareState(); };
  async function toggle(slot, index, open) {
    if (call.local[slot]) { call.local[slot].stop(); call.local[slot] = null; }
    else {
      let track;
      try { track = (await open()).getVideoTracks()[0]; }
      catch { return toast(slot === "cam" ? "Caméra refusée ou introuvable." : "Partage d'écran annulé.", { type: "err" }); }
      if (!call) return track.stop();
      call.local[slot] = track; track.onended = () => { if (call?.local[slot] === track) toggle(slot, index); };
    }
    await Promise.all([...call.peers.values()].map(p => p.pc.getTransceivers()[index]?.sender.replaceTrack(call.local[slot])));
    render(); shareState();
  }
  ACT["call-cam"] = () => toggle("cam", 1, () => navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 } } }));
  ACT["call-screen"] = () => toggle("screen", 2, () => navigator.mediaDevices.getDisplayMedia({ video: true, audio: false }));
  function leave() { if (!call) return; for (const id of others(call.conv)) send(id, "hangup"); finish(); }
  function finish() {
    if (!call) return;
    clearTimeout(ringTimer); ntRingStop();
    for (const id of [...call.peers.keys()]) drop(id, true);
    Object.values(call.local).forEach(t => t?.stop()); unmeter(me()); call = null; orphans.clear();
    root().hidden = true; $("#call-pill").hidden = true; grid().innerHTML = "";
  }
  ACT["call-leave"] = leave;
  ACT["call-hide"] = () => { root().hidden = true; $("#call-pill").hidden = false; };
  ACT["call-show"] = () => show();
  ACT["call-zoom"] = el => { const t = el.closest(".tile"), on = !t.classList.contains("zoom"); $$(".tile.zoom").forEach(x => x.classList.remove("zoom")); t.classList.toggle("zoom", on); grid().classList.toggle("has-zoom", on); };
  function show() { if (!call) return; root().hidden = false; $("#call-pill").hidden = true; }

  /* ---------- Affichage : on garde les tuiles existantes pour ne pas faire clignoter les vidéos ---------- */
  function tile(key, { id, label, track, screen, muted, wait }) {
    let el = grid().querySelector(`[data-tile="${key}"]`);
    if (!el) {
      el = document.createElement("div"); el.className = "tile" + (screen ? " screen" : ""); el.dataset.tile = key; el.dataset.who = screen ? "" : id;
      el.style.setProperty("--tile", COLORS[hash(id) % COLORS.length]);
      el.innerHTML = String(html`<video autoplay playsinline muted></video>${avatar(prof(id), "av-call")}<span class="tile-name"></span><button type="button" class="tile-zoom" data-act="call-zoom" aria-label="Agrandir">${ico("expand")}</button>`);
      screen ? grid().prepend(el) : grid().append(el);
    }
    const v = el.querySelector("video");
    if ((v.srcObject?.getVideoTracks()[0] || null) !== (track || null)) { v.srcObject = track ? new MediaStream([track]) : null; if (track) v.play().catch(() => {}); }
    el.classList.toggle("video", !!track); el.classList.toggle("mirror", !screen && id === me()); el.classList.toggle("wait", !!wait);
    el.querySelector(".tile-name").innerHTML = String(html`${muted ? ico("mic-off") : ""}${label}`);
    return key;
  }
  function render() {
    if (!call) return;
    const c = S.convs.get(call.conv), l = call.local, keys = [];
    if (l.screen) keys.push(tile("screen-" + me(), { id: me(), label: "Ton écran", track: l.screen, screen: true }));
    keys.push(tile(me(), { id: me(), label: "Toi", track: l.cam, muted: !l.mic.enabled }));
    for (const p of call.peers.values()) {
      if (p.state.screen && p.tracks.screen) keys.push(tile("screen-" + p.id, { id: p.id, label: "Écran de " + nameOf(p.id), track: p.tracks.screen, screen: true }));
      keys.push(tile(p.id, { id: p.id, label: nameOf(p.id), track: p.state.cam ? p.tracks.cam : null, muted: p.state.mic === false, wait: p.pc.connectionState !== "connected" }));
    }
    if (!call.peers.size) for (const id of others(call.conv)) keys.push(tile(id, { id, label: nameOf(id), wait: true }));
    $$(".tile", grid()).forEach(el => { if (!keys.includes(el.dataset.tile)) el.remove(); });
    grid().classList.toggle("has-zoom", !!$(".tile.zoom", grid()));
    grid().dataset.n = $$(".tile:not(.screen)", grid()).length;
    $("#call-title").textContent = c ? convTitle(c) : "Appel";
    $("#call-status").textContent = call.peers.size ? `${call.peers.size + 1} dans l'appel` : "Ça sonne…";
    const btn = (act, on, label) => { const b = $(`[data-act="${act}"]`, root()); b.classList.toggle("off", !on); b.setAttribute("aria-pressed", on); b.setAttribute("aria-label", label); b.title = label; };
    btn("call-mic", l.mic.enabled, l.mic.enabled ? "Couper le micro" : "Activer le micro");
    $('[data-act="call-mic"] use', root()).setAttribute("href", l.mic.enabled ? "#i-mic" : "#i-mic-off");
    btn("call-cam", !!l.cam, l.cam ? "Couper la caméra" : "Activer la caméra");
    btn("call-screen", !!l.screen, l.screen ? "Arrêter le partage" : "Partager l'écran");
  }

  /* ---------- Contour vert quand quelqu'un parle ---------- */
  let actx = null; const meters = new Map(); let meterTimer = null;
  function meter(id, stream) {
    try {
      actx ||= new AudioContext(); actx.resume(); unmeter(id);
      const src = actx.createMediaStreamSource(stream), an = actx.createAnalyser(); an.fftSize = 512; src.connect(an);
      meters.set(id, { src, an, data: new Uint8Array(an.fftSize) });
      meterTimer ||= setInterval(() => meters.forEach((m, who) => {
        m.an.getByteTimeDomainData(m.data);
        const loud = Math.sqrt(m.data.reduce((s, v) => s + (v - 128) ** 2, 0) / m.data.length) > 6;
        const off = who === me() && !call?.local.mic.enabled;
        grid().querySelector(`[data-tile="${who}"]`)?.classList.toggle("speaking", loud && !off);
      }), 150);
    } catch { /* pas d'analyse audio */ }
  }
  function unmeter(id) { meters.get(id)?.src.disconnect(); meters.delete(id); if (!meters.size) { clearInterval(meterTimer); meterTimer = null; } }

  onReady(() => {
    if (!navigator.mediaDevices?.getDisplayMedia) $('[data-act="call-screen"]').hidden = true;
    const seen = new Set(); let last = 0, chain = Promise.resolve();
    // un signal à la fois : l'ordre offre / réponse / candidats est respecté
    const handle = s => { if (seen.has(s.id)) return; seen.add(s.id); last = Math.max(last, +s.id || 0); chain = chain.then(() => onSignal(s)).catch(e => console.warn("Appel :", e)); };
    db.from("call_signals").select("id").eq("recipient_id", me()).order("id", { ascending: false }).limit(1).then(r => {
      last = +r.data?.[0]?.id || 0;
      setInterval(async () => { // filet de sécurité si le temps réel est coupé
        const { data } = await db.from("call_signals").select("*").eq("recipient_id", me()).gt("id", last).order("id");
        (data || []).forEach(handle);
      }, 2500);
    });
    db.channel("nt-calls").on("postgres_changes", { event: "INSERT", schema: "public", table: "call_signals", filter: "recipient_id=eq." + me() }, p => handle(p.new)).subscribe();
  });
  addEventListener("pagehide", leave);
  return { start, leave };
})();
$("#call-btn").addEventListener("click", () => Call.start());
