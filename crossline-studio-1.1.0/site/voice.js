"use strict";
/* Messages vocaux. Format stocké dans messages.body : /voice:<secondes>:<conversation>/<fichier> */
const VOICE_RE = /^\/voice:(\d{1,3}):([\w-]+\/[\w-]+\.(?:webm|m4a|ogg))$/;
const VOICE_MAX = 120;
const voiceOf = body => { const m = VOICE_RE.exec(body || ""); return m ? { secs: +m[1], path: m[2] } : null; };
const mmss = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const voiceLabel = body => { const v = voiceOf(body), f = fileOf(body); return v ? `Message vocal (${mmss(v.secs)})` : f ? (f.img ? "Image" : f.name) : body; };
function voiceHtml(body) {
  const v = voiceOf(body);
  return html`<div class="bubble voice" data-path="${v.path}" data-secs="${v.secs}"><button type="button" class="voice-play" data-act="voice-play" aria-label="Écouter le message vocal"></button><span class="voice-bar"><i></i></span><time>${mmss(v.secs)}</time></div>`;
}

/* ---------- Lecture (un seul vocal à la fois) ---------- */
const player = new Audio(); let playing = null;
function paintVoices() {
  $$(".voice").forEach(el => {
    const on = el.dataset.path === playing, secs = +el.dataset.secs || 1;
    el.classList.toggle("playing", on && !player.paused);
    el.querySelector("i").style.width = on ? Math.min(100, player.currentTime / secs * 100) + "%" : "0";
    el.querySelector("time").textContent = mmss(on && player.currentTime ? player.currentTime : secs);
  });
}
["timeupdate", "play", "pause"].forEach(ev => player.addEventListener(ev, paintVoices));
player.addEventListener("ended", () => { playing = null; paintVoices(); });
ACT["voice-play"] = async el => {
  const path = el.closest(".voice").dataset.path;
  try {
    if (playing !== path) {
      player.pause(); playing = path;
      const { data, error } = await db.storage.from("voices").createSignedUrl(path, 3600);
      if (error) throw error;
      if (playing !== path) return;
      player.src = data.signedUrl; await player.play();
    } else if (player.paused) await player.play(); else player.pause();
  } catch { playing = null; paintVoices(); toast("Impossible de lire ce vocal.", { type: "err" }); }
};

/* ---------- Enregistrement ---------- */
let rec = null, recStarting = false;
async function startRec() {
  if (rec || recStarting || !S.activeConv) return;
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) return toast("Ton navigateur ne permet pas d'enregistrer (il faut https ou localhost).", { type: "err" });
  const cid = S.activeConv; recStarting = true;
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
  catch { return toast("Micro refusé ou introuvable. Autorise le micro dans ton navigateur.", { type: "err" }); }
  finally { recStarting = false; }
  if (S.activeConv !== cid) return stream.getTracks().forEach(t => t.stop());
  const type = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"].find(t => MediaRecorder.isTypeSupported(t));
  const mr = new MediaRecorder(stream, type ? { mimeType: type } : undefined), chunks = [];
  const r = rec = { mr, cid, start: Date.now(), send: false };
  mr.ondataavailable = e => e.data.size && chunks.push(e.data);
  mr.onstop = () => {
    stream.getTracks().forEach(t => t.stop()); clearInterval(r.timer);
    $("#composer").classList.remove("recording"); rec = null;
    if (r.send && chunks.length) uploadVoice(new Blob(chunks, { type: (mr.mimeType || "audio/webm").split(";")[0] }), r);
  };
  mr.start();
  $("#composer").classList.add("recording"); $("#rec-time").textContent = "0:00";
  r.timer = setInterval(() => {
    const s = (Date.now() - r.start) / 1000; $("#rec-time").textContent = mmss(s);
    if (S.activeConv !== r.cid || S.route !== "messages") stopRec(false);
    else if (s >= VOICE_MAX) stopRec(true);
  }, 200);
}
function stopRec(send) {
  if (!rec || rec.mr.state === "inactive") return;
  rec.send = send; rec.secs = Math.min(VOICE_MAX, Math.max(1, Math.round((Date.now() - rec.start) / 1000)));
  rec.mr.stop();
}
async function uploadVoice(blob, r) {
  const ext = blob.type.includes("mp4") ? "m4a" : blob.type.includes("ogg") ? "ogg" : "webm";
  const path = `${r.cid}/${crypto.randomUUID()}.${ext}`;
  const { error } = await db.storage.from("voices").upload(path, blob, { contentType: blob.type });
  if (error) return toast("Vocal non envoyé : " + niceError(error), { type: "err" });
  sendMessage(`/voice:${r.secs}:${path}`, null, r.cid);
}
$("#mic-btn").addEventListener("click", startRec);
$("#rec-cancel").addEventListener("click", () => stopRec(false));
$("#rec-send").addEventListener("click", () => stopRec(true));
