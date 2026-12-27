"use strict";
/* Fichiers, images et dossiers, sans limite de taille côté site.
   Petit fichier : /file:<octets>:<conv>/<fichier>:<nom>
   Gros fichier ou dossier : découpé en morceaux de 20 Mo + un index JSON : /pack:<octets>:<nombre>:<conv>/<id>.json:<nom> */
const FILE_RE = /^\/file:(\d{1,15}):([\w-]+\/[\w-]+\.[a-z0-9]{1,8}):([^\s:]{1,600})$/;
const PACK_RE = /^\/pack:(\d{1,15}):(\d{1,6}):([\w-]+\/[\w-]+\.json):([^\s:]{1,600})$/;
const PART = 20 * 1024 * 1024;
const decode = s => { try { return decodeURIComponent(s); } catch { return null; } };
function fileOf(body) {
  let m = FILE_RE.exec(body || "");
  if (m) { const name = decode(m[3]); return name === null ? null : { size: +m[1], path: m[2], name, img: /\.(png|jpe?g|gif|webp)$/.test(m[2]) }; }
  m = PACK_RE.exec(body || "");
  if (m) { const name = decode(m[4]); return name === null ? null : { size: +m[1], count: +m[2], path: m[3], name, pack: true, img: false }; }
  return null;
}
const sizeText = n => n < 1048576 ? `${Math.max(1, Math.round(n / 1024))} Ko` : n < 1073741824 ? `${(n / 1048576).toFixed(1)} Mo` : `${(n / 1073741824).toFixed(2)} Go`;
function fileHtml(body) {
  const f = fileOf(body);
  if (f.img) return html`<button type="button" class="att-img" data-act="img-open" data-path="${f.path}" aria-label="Agrandir ${f.name}"><img data-path="${f.path}" alt="${f.name}"></button>`;
  const folder = f.pack && (f.count > 1 || !/\.[^.]+$/.test(f.name));
  const ext = folder ? "" : (f.name.includes(".") ? f.name.split(".").pop().slice(0, 4) : "");
  return html`<button type="button" class="bubble att-file" data-act="file-get" data-path="${f.path}" data-name="${f.name}" data-pack="${f.pack ? 1 : ""}">
    <span class="att-ext">${folder ? ico("folder") : ext || ico("file")}</span><span class="att-info"><strong>${f.name}</strong><small>${folder ? `${f.count} fichier${f.count > 1 ? "s" : ""}, ` : ""}${sizeText(f.size)}</small></span>${ico("down", "att-dl")}</button>`;
}
const urlCache = new Map();
async function fileUrl(path, name) {
  const key = path + (name || ""), hit = urlCache.get(key);
  if (hit && hit.until > Date.now()) return hit.url;
  const { data, error } = await db.storage.from("attachments").createSignedUrl(path, 3600, name ? { download: name } : undefined);
  if (error) throw error;
  urlCache.set(key, { url: data.signedUrl, until: Date.now() + 3e6 });
  return data.signedUrl;
}
function paintFiles() {
  $$("#chat-flow img[data-path]:not([src]), .quote img[data-path]:not([src])").forEach(async img => {
    try { img.src = await fileUrl(img.dataset.path); } catch { img.alt = "Image indisponible"; }
  });
}
ACT["img-open"] = async el => {
  try { $("#lightbox img").src = await fileUrl(el.dataset.path); $("#lightbox").showModal(); }
  catch { toast("Image indisponible.", { type: "err" }); }
};

/* ---------- Barre de progression (envoi et téléchargement) ---------- */
const jobs = new Set();
function newJob(label, total) {
  const el = document.createElement("div"); el.className = "job";
  el.innerHTML = `<div class="job-text"><span></span><small></small></div><progress max="1" value="0"></progress><button type="button" class="icon-btn" aria-label="Annuler">${ico("x")}</button>`;
  $("span", el).textContent = label;
  const job = { cancelled: false, done: 0, total: Math.max(1, total),
    add(n) { this.done += n; $("progress", el).value = this.done / this.total; $("small", el).textContent = `${sizeText(this.done)} sur ${sizeText(this.total)}`; },
    end() { el.remove(); jobs.delete(this); $("#jobs").hidden = !jobs.size; } };
  $("button", el).onclick = () => { job.cancelled = true; };
  jobs.add(job); $("#jobs").append(el); $("#jobs").hidden = false; job.add(0);
  return job;
}
addEventListener("beforeunload", e => { if (jobs.size) e.preventDefault(); });
async function retry(fn, n = 3) {
  for (let i = 1; ; i++) { try { return await fn(); } catch (e) { if (i >= n || /exceeded|quota|too large|row-level/i.test(e.message || "")) throw e; await sleep(800 * i); } }
}
async function pool(tasks, size = 3) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(size, tasks.length) }, async () => { while (i < tasks.length) await tasks[i++](); }));
}
const put = (path, blob, type) => retry(async () => {
  const { error } = await db.storage.from("attachments").upload(path, blob, { contentType: type || "application/octet-stream", upsert: false });
  if (error && !/already exists|duplicate/i.test(error.message)) throw error;
});

/* ---------- Envoi ---------- */
const shortName = n => encodeURIComponent(Array.from(n).slice(-60).join(""));
const uploadError = (name, e) => toast(/quota|exceeded|storage.*full/i.test(e.message) ? "Le stockage Supabase du site est plein." : `${name} : ${niceError(e)}`, { type: "err", ttl: 8000 });

async function sendSmall(file, cid) {
  const ext = (file.name.includes(".") ? file.name.split(".").pop().toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 8) : "") || "bin";
  const path = `${cid}/${uuid()}.${ext}`, job = newJob(file.name, file.size);
  try { await put(path, file, file.type); job.add(file.size); if (!job.cancelled) await sendMessage(`/file:${file.size}:${path}:${shortName(file.name)}`, null, cid); }
  catch (e) { uploadError(file.name, e); }
  finally { job.end(); }
}
// entries : [{ file, path: "dossier/sous-dossier/nom.ext" }]
async function sendPack(entries, name, cid) {
  const total = entries.reduce((n, e) => n + e.file.size, 0), id = uuid(), job = newJob(name, total);
  const index = { v: 1, name, files: [] }, tasks = [];
  let n = 0;
  for (const { file, path } of entries) {
    const item = { path, size: file.size, type: file.type, parts: [] }; index.files.push(item);
    for (let at = 0; at < file.size; at += PART) {
      const key = `${cid}/${id}_${n++}`; item.parts.push(key);
      tasks.push(async () => { if (job.cancelled) return; const blob = file.slice(at, at + PART); await put(key, blob); job.add(blob.size); });
    }
  }
  try {
    await pool(tasks);
    if (job.cancelled) return void toast("Envoi annulé");
    const manifest = `${cid}/${id}.json`;
    await put(manifest, new Blob([JSON.stringify(index)], { type: "application/json" }), "application/json");
    await sendMessage(`/pack:${total}:${entries.length}:${manifest}:${shortName(name)}`, null, cid);
  } catch (e) { job.cancelled = true; uploadError(name, e); }
  finally { job.end(); }
}
async function sendFiles(list) {
  const cid = S.activeConv; if (!cid || !list.length) return;
  if (list.length > 10) return sendPack(list.map((file, i) => ({ file, path: list.findIndex(f => f.name === file.name) === i ? file.name : `${i}-${file.name}` })), `${list.length} fichiers`, cid);
  for (const file of list) file.size <= PART && file.size > 0 ? await sendSmall(file, cid) : await sendPack([{ file, path: file.name }], file.name, cid);
}
function sendFolder(entries) {
  const cid = S.activeConv; if (!cid) return;
  if (!entries.length) return toast("Ce dossier est vide.", { type: "err" });
  sendPack(entries, entries[0].path.split("/")[0] || "dossier", cid);
}

/* ---------- Téléchargement ---------- */
const safeSeg = s => { const t = s.replace(/[<>:"|?*\\\x00-\x1f]/g, "_").replace(/[. ]+$/, ""); return !t || t === "." || t === ".." ? "_" : t; };
const safePath = p => String(p).split("/").filter(Boolean).map(safeSeg);
async function getPart(path, job) {
  if (job.cancelled) throw new Error("annulé");
  const blob = await retry(async () => { const { data, error } = await db.storage.from("attachments").download(path); if (error) throw error; return data; });
  job.add(blob.size); return blob;
}
function saveBlob(blob, name) {
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = safeSeg(name); document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
async function writeTo(handle, item, job) {
  const w = await handle.createWritable();
  try { for (const p of item.parts) await w.write(await getPart(p, job)); await w.close(); }
  catch (e) { await w.abort().catch(() => {}); throw e; }
}
async function getPack(path, name) {
  const res = await db.storage.from("attachments").download(path);
  if (res.error) throw res.error;
  const index = JSON.parse(await res.data.text()), files = index.files;
  const total = files.reduce((n, f) => n + f.size, 0), single = files.length === 1 && !files[0].path.includes("/");
  // La fenêtre « Enregistrer » doit s'ouvrir tout de suite (Chrome, Edge) : on écrit alors directement sur le disque.
  let target = null;
  if (single && window.showSaveFilePicker) target = await window.showSaveFilePicker({ suggestedName: safeSeg(files[0].path) });
  else if (!single && window.showDirectoryPicker) target = await window.showDirectoryPicker({ mode: "readwrite" });
  const job = newJob(name, total);
  try {
    if (single) {
      if (target) await writeTo(target, files[0], job);
      else { const parts = []; for (const p of files[0].parts) parts.push(await getPart(p, job)); saveBlob(new Blob(parts, { type: files[0].type }), files[0].path); }
    } else if (target) {
      for (const item of files) {
        const segs = safePath(item.path), leaf = segs.pop(); let dir = target;
        for (const s of segs) dir = await dir.getDirectoryHandle(s, { create: true });
        await writeTo(await dir.getFileHandle(leaf, { create: true }), item, job);
      }
    } else {
      if (!window.JSZip) throw new Error("La compression n'a pas pu se charger.");
      const zip = new JSZip();
      for (const item of files) { const parts = []; for (const p of item.parts) parts.push(await getPart(p, job)); zip.file(safePath(item.path).join("/"), new Blob(parts)); }
      saveBlob(await zip.generateAsync({ type: "blob" }), name + ".zip");
    }
    toast("Téléchargement terminé", { type: "ok" });
  } finally { job.end(); }
}
ACT["file-get"] = async el => {
  const { path, name, pack } = el.dataset;
  if (/\.(exe|bat|cmd|msi|scr|js|vbs|ps1|jar|apk|html?)$/i.test(name) && !await confirmDlg({ title: "Ce fichier peut être dangereux", text: `« ${name} » peut exécuter du code. Télécharge-le seulement si tu fais confiance à cette personne.`, yes: "Télécharger" })) return;
  try {
    if (pack) return await getPack(path, name);
    const a = document.createElement("a"); a.href = await fileUrl(path, name); a.download = name; a.click();
  } catch (e) { if (e.name !== "AbortError" && e.message !== "annulé") toast("Téléchargement impossible : " + niceError(e), { type: "err" }); }
};

/* ---------- Choix, glisser-déposer, coller ---------- */
async function readEntry(entry, prefix, out) {
  if (entry.isFile) return void out.push({ file: await new Promise((res, rej) => entry.file(res, rej)), path: prefix + entry.name });
  const reader = entry.createReader();
  for (;;) {
    const batch = await new Promise((res, rej) => reader.readEntries(res, rej));
    if (!batch.length) return;
    for (const e of batch) await readEntry(e, prefix + entry.name + "/", out);
  }
}
$("#att-file").addEventListener("click", () => $("#pick-file").click());
$("#att-folder").addEventListener("click", () => $("#pick-folder").click());
$("#pick-file").addEventListener("change", e => { sendFiles([...e.target.files]); e.target.value = ""; });
$("#pick-folder").addEventListener("change", e => { sendFolder([...e.target.files].map(file => ({ file, path: file.webkitRelativePath || file.name }))); e.target.value = ""; });
const stage = $("#chat-active");
stage.addEventListener("dragover", e => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); stage.classList.add("drop"); } });
stage.addEventListener("dragleave", e => { if (!stage.contains(e.relatedTarget)) stage.classList.remove("drop"); });
stage.addEventListener("drop", async e => {
  e.preventDefault(); stage.classList.remove("drop");
  const loose = [...e.dataTransfer.files], entries = [...e.dataTransfer.items].map(i => i.webkitGetAsEntry?.()).filter(Boolean);
  if (!entries.some(x => x.isDirectory)) return sendFiles(loose);
  for (const entry of entries) {
    const out = []; await readEntry(entry, "", out);
    entry.isDirectory ? sendFolder(out) : sendFiles(out.map(x => x.file));
  }
});
$("#msg-input").addEventListener("paste", e => { const f = [...e.clipboardData.files]; if (f.length) { e.preventDefault(); sendFiles(f); } });
$("#lightbox").addEventListener("click", () => $("#lightbox").close());
