"use strict";
/* CROSSLINE STUDIO — mode démo
   Un faux "Supabase" 100 % local (mémoire du navigateur) qui imite l'API utilisée par le site :
   auth, tables, RPC, stockage, temps réel (changements, présence, "écrit…").
   Des créateurs fictifs publient des annonces et répondent aux messages pour montrer le direct.
   Ce fichier n'est chargé QUE si Supabase n'est pas configuré (ou avec ?demo dans l'adresse). */
window.createDemoClient = function () {
  const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === "x" ? r : (r & 3 | 8)).toString(16); }));
  const now = () => new Date().toISOString();
  const ago = ms => new Date(Date.now() - ms).toISOString();
  const M = 60e3, H = 36e5, D = 864e5;
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const rnd = (a, b) => a + Math.random() * (b - a);

  const ME_ID = "00000000-0000-4000-8000-00000000000a";
  const ME_USER = { id: ME_ID, email: "visiteur@demo.nexus", user_metadata: { full_name: "Visiteur" } };
  const BOT = { lumi: "00000000-0000-4000-8000-000000000001", kairo: "00000000-0000-4000-8000-000000000002", nova: "00000000-0000-4000-8000-000000000003", pixel: "00000000-0000-4000-8000-000000000004", zephyr: "00000000-0000-4000-8000-000000000005", mistral: "00000000-0000-4000-8000-000000000006" };

  /* ----- visuels générés (SVG) pour les annonces et bannières ----- */
  const svg = s => "data:image/svg+xml;utf8," + encodeURIComponent(s);
  const art = (c1, c2, seed) => {
    let shapes = ""; for (let i = 0; i < 7; i++) { const x = (seed * 97 + i * 131) % 800, y = (seed * 53 + i * 71) % 450, r = 30 + ((seed + i * 37) % 90); shapes += `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff" opacity="${(0.05 + (i % 3) * 0.05).toFixed(2)}"/>`; }
    for (let i = 0; i < 5; i++) { const x = (seed * 31 + i * 173) % 700, y = (seed * 19 + i * 89) % 380; shapes += `<rect x="${x}" y="${y}" width="${60 + i * 12}" height="${60 + i * 12}" rx="14" fill="#fff" opacity=".07" transform="rotate(${(seed + i * 20) % 45} ${x} ${y})"/>`; }
    return svg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 450"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs><rect width="800" height="450" fill="url(#g)"/>${shapes}</svg>`);
  };
  const banner = (c1, c2, s) => art(c1, c2, s);

  /* ----- données ----- */
  const T = { profiles: [], posts: [], conversations: [], conversation_members: [], messages: [], message_reports: [], ratings: [], collaborations: [], call_signals: [], post_reports: [], announcements: [] };
  const mkProfile = (id, display_name, roblox_username, skills, bio, extra = {}) => ({ id, display_name, roblox_username, skills, bio, avatar_url: null, banner_url: null, onboarding_completed: true, is_admin: false, settings: {}, created_at: ago(30 * D), ...extra });
  T.profiles.push(
    mkProfile(ME_ID, "Visiteur", "VisiteurRoblox", ["Scripter / Programmer"], "Je teste Crossline Studio en mode démo.", { is_admin: false, banner_url: banner("#ffc857", "#ff5470", 5) }),
    mkProfile(BOT.lumi, "Lumi", "LumiUI", ["UI Maker", "GFX Designer"], "UI de shop, HUD et menus. Style stud, propre et rapide.", { banner_url: banner("#7b5cff", "#38e8ff", 11) }),
    mkProfile(BOT.kairo, "Kairo", "KairoScripts", ["Scripter / Programmer", "Game Designer"], "Systèmes de pets, shops, data stores. Luau propre et commenté.", { banner_url: banner("#1fa36b", "#ffd479", 23) }),
    mkProfile(BOT.nova, "Nova", "NovaVFX", ["VFX Designer", "SFX Maker"], "Particules, shaders légers et sons qui claquent.", { banner_url: banner("#ff5470", "#7b5cff", 37) }),
    mkProfile(BOT.pixel, "Pixel", "PixelBuilds", ["Builder", "Map Designer"], "Maps et bâtiments en briques, ambiance cosy.", { banner_url: banner("#38bdf8", "#6ee7b7", 41) }),
    mkProfile(BOT.zephyr, "Zéphyr", "ZephyrAnim", ["Animator"], "Animations R15 fluides : combats, emotes, cutscenes.", { banner_url: banner("#f472b6", "#ffd98a", 59) }),
    mkProfile(BOT.mistral, "Mistral", "MistralMesh", ["3D Modeler", "Blender Designer"], "Modèles low-poly optimisés pour Roblox.", { banner_url: banner("#0ea5e9", "#a78bfa", 71) }),
  );
  const mkPost = (user_id, title, category, description, img, ageMs, busy = false) => ({ id: uuid(), user_id, title, category, description, image_url: img, image_path: null, is_busy: busy, created_at: ago(ageMs) });
  T.posts.push(
    mkPost(BOT.lumi, "UI Maker pro, menus & shops style stud", "UI Maker", "Je crée des interfaces propres pour ton jeu : shop, inventaire, HUD, pop-ups. Export prêt à l'emploi, animations incluses. Délai moyen : 3 jours.", art("#7b5cff", "#38e8ff", 3), 12 * M),
    mkPost(BOT.kairo, "Scripter Luau : pets, luck, data stores", "Scripter / Programmer", "Systèmes complets côté serveur et client : pets, rareté, shop, sauvegarde. Code commenté et sécurisé (RemoteEvents vérifiés).\nTarif discuté selon le projet.", art("#1fa36b", "#0b3d2e", 8), 3 * H),
    mkPost(BOT.nova, "VFX & SFX pour tes ouvertures d'œufs", "VFX Designer", "Explosions de particules, lueurs de rareté, sons satisfaisants. Je fais aussi des packs thématiques (Noël, Halloween…).", art("#ff5470", "#7b5cff", 14), 7 * H),
    mkPost(BOT.pixel, "Maps cosy en briques, village enneigé", "Map Designer", "Je construis des maps complètes : village de Noël, spawn, zones de quête. Optimisé pour mobile, streaming activé.", art("#38bdf8", "#6ee7b7", 20), 1 * D, true),
    mkPost(BOT.zephyr, "Animations de combat et emotes R15", "Animator", "Idle, marche, attaques, emotes dansées. Je livre les animations en place dans Studio avec les keyframes propres.", art("#f472b6", "#ffd98a", 27), 2 * D),
    mkPost(BOT.mistral, "Modèles 3D low-poly optimisés", "3D Modeler", "Props, armes, pets, décors. Textures légères, pivots corrects, prêt pour l'import. Je travaille sur Blender.", art("#0ea5e9", "#a78bfa", 33), 3 * D),
    mkPost(BOT.lumi, "GFX : icônes de gamepasses & miniatures", "GFX Designer", "Icônes, bannières et miniatures qui donnent envie de cliquer. Packs de 5 icônes à prix fixe.", null, 4 * D),
    mkPost(BOT.kairo, "Game designer : boucle de jeu & économie", "Game Designer", "Je t'aide à équilibrer ton économie, tes paliers de progression et tes récompenses pour garder les joueurs.", null, 5 * D),
    mkPost(ME_ID, "Scripter polyvalent (démo)", "Scripter / Programmer", "Ceci est TON annonce de démo : essaie de la modifier, de la passer en occupé ou de la supprimer.", art("#ffc857", "#ff5470", 44), 6 * H),
  );
  T.ratings.push(
    { id: uuid(), conversation_id: null, reviewer_id: BOT.pixel, target_user_id: BOT.kairo, stars: 5, comment: "Système de pets nickel, livré en avance.", created_at: ago(9 * D) },
    { id: uuid(), conversation_id: null, reviewer_id: BOT.nova, target_user_id: BOT.kairo, stars: 4, comment: "Très pro, bonne communication.", created_at: ago(6 * D) },
    { id: uuid(), conversation_id: null, reviewer_id: BOT.zephyr, target_user_id: BOT.lumi, stars: 5, comment: "Une UI magnifique, exactement ce que je voulais.", created_at: ago(4 * D) },
    { id: uuid(), conversation_id: null, reviewer_id: BOT.lumi, target_user_id: BOT.pixel, stars: 4, comment: "Map superbe, un peu de retard mais ça valait le coup.", created_at: ago(3 * D) },
    { id: uuid(), conversation_id: null, reviewer_id: BOT.kairo, target_user_id: BOT.nova, stars: 5, comment: "Les effets sont incroyables.", created_at: ago(2 * D) },
  );
  const mkConv = (botId, msgs, meReadAgo) => {
    const id = uuid();
    T.conversations.push({ id, created_at: ago(2 * D), updated_at: now() });
    T.conversation_members.push({ conversation_id: id, user_id: ME_ID, last_read_at: ago(meReadAgo) }, { conversation_id: id, user_id: botId, last_read_at: now() });
    msgs.forEach(([who, body, age]) => T.messages.push({ id: uuid(), conversation_id: id, sender_id: who === "me" ? ME_ID : botId, body, is_deleted: false, deleted_by_name: null, edited_at: null, created_at: ago(age) }));
    return id;
  };
  mkConv(BOT.lumi, [["bot", "Salut ! J'ai vu ton annonce, ça m'intéresse 🎄", 3 * H], ["me", "Salut, merci ! Tu cherches quoi exactement ?", 2.9 * H], ["bot", "Une UI de shop style stud pour mon jeu. Tu es dispo cette semaine ?", 20 * M]], 2 * H);
  mkConv(BOT.kairo, [["me", "Merci pour le système de pets, c'est parfait !", 26 * H], ["bot", "Avec plaisir ! Content que ça te plaise 🙌", 25 * H], ["bot", "/rate", 25 * H - 2 * M]], 30 * H);
  // un signalement fictif pour l'onglet Admin
  const convX = uuid(), badMsg = { id: uuid(), conversation_id: convX, sender_id: BOT.nova, body: "Envoie-moi 100 Robux avant et je commence, promis 😉", is_deleted: false, deleted_by_name: null, edited_at: null, created_at: ago(5 * H) };
  T.messages.push(badMsg);
  T.message_reports.push({ id: uuid(), message_id: badMsg.id, conversation_id: convX, reporter_id: BOT.pixel, reported_user_id: BOT.nova, message_snapshot: badMsg.body, reason: "Demande de paiement avant le travail, ressemble à une arnaque.", status: "open", created_at: ago(4 * H) });

  /* ----- temps réel simulé ----- */
  const channels = new Set(), presence = new Map(), authListeners = [];
  let signed = false;
  try { signed = sessionStorage.getItem("nexus_demo_session") === "1"; } catch { /* ignore */ }
  const BOTS_ONLINE = [BOT.lumi, BOT.kairo, BOT.pixel];
  function emit(table, eventType, row, old) {
    setTimeout(() => channels.forEach(ch => ch.listeners.forEach(l => {
      if (l.type !== "postgres_changes" || l.filter.table !== table) return;
      if (l.filter.event !== "*" && l.filter.event !== eventType) return;
      l.cb({ eventType, schema: "public", table, new: eventType === "DELETE" ? {} : { ...row }, old: old ? { ...old } : eventType === "DELETE" ? { id: row.id } : {} });
    })), 25);
  }
  function presenceSync() { channels.forEach(ch => ch.listeners.forEach(l => { if (l.type === "presence") l.cb({}); })); }
  function broadcast(event, payload) { channels.forEach(ch => ch.listeners.forEach(l => { if (l.type === "broadcast" && l.filter.event === event) setTimeout(() => l.cb({ payload }), 10); })); }
  const DEFAULTS = {
    posts: () => ({ id: uuid(), created_at: now(), is_busy: false, image_url: null, image_path: null }),
    messages: () => ({ id: uuid(), created_at: now(), is_deleted: false, deleted_by_name: null, edited_at: null }),
    message_reports: () => ({ id: uuid(), created_at: now(), status: "open" }),
    ratings: () => ({ id: uuid(), created_at: now(), comment: "", conversation_id: null }),
    profiles: () => ({ created_at: now(), avatar_url: null, banner_url: null, bio: "", settings: {}, skills: [], is_admin: false, onboarding_completed: false }),
  };
  function rawInsert(table, payload) {
    const row = { ...(DEFAULTS[table] ? DEFAULTS[table]() : { id: uuid(), created_at: now() }), ...payload };
    T[table].push(row); emit(table, "INSERT", row);
    if (table === "messages") { const c = T.conversations.find(x => x.id === row.conversation_id); if (c) c.updated_at = now(); const m = T.conversation_members.find(x => x.conversation_id === row.conversation_id && x.user_id === row.sender_id); if (m) m.last_read_at = now(); if (row.sender_id === ME_ID) botReply(row); }
    return row;
  }
  const REPLIES = ["Top, merci pour ton message ! 😊", "Oui je suis dispo, tu peux m'en dire plus sur le projet ?", "Ça marche. Tu as un budget en tête ?", "Envoie-moi un exemple de ce que tu veux, je te fais une proposition 🎄", "Haha super idée, je m'y mets cette semaine !", "Je peux te montrer des exemples de mon travail si tu veux."];
  function botReply(msg) {
    const other = T.conversation_members.find(m => m.conversation_id === msg.conversation_id && m.user_id !== ME_ID); if (!other) return;
    const bot = other.user_id;
    setTimeout(() => { const m = T.conversation_members.find(x => x.conversation_id === msg.conversation_id && x.user_id === bot); m.last_read_at = now(); emit("conversation_members", "UPDATE", m); }, 120);
    setTimeout(() => broadcast("typing", { conv: msg.conversation_id, from: bot }), 180);
    setTimeout(() => broadcast("typing", { conv: msg.conversation_id, from: bot }), 900);
    setTimeout(() => {
      const isRate = msg.body.trim() === "/rate";
      rawInsert("messages", { conversation_id: msg.conversation_id, sender_id: bot, body: isRate ? "Avec plaisir, je te mets 5 étoiles ⭐" : REPLIES[Math.floor(Math.random() * REPLIES.length)] });
      if (isRate) setTimeout(() => { const ex = T.ratings.find(r => r.reviewer_id === bot && r.target_user_id === ME_ID); if (!ex) rawInsert("ratings", { reviewer_id: bot, target_user_id: ME_ID, stars: 5, comment: "Super client, communication claire et paiement rapide !" }); }, 1500);
    }, rnd(1000, 1400));
  }
  let botsStarted = false;
  function startBots() {
    if (botsStarted) return; botsStarted = true;
    setTimeout(() => rawInsert("posts", mkPost(BOT.nova, "Pack VFX neige & étincelles de Noël ❄️", "VFX Designer", "Flocons, guirlandes lumineuses, étincelles dorées : tout pour donner un look de fête à ton jeu. Compatible mobile.", art("#ff5470", "#ffc857", 91), 0)), 22000);
    setTimeout(() => { const p = T.posts.find(x => x.user_id === BOT.pixel); if (p) { const old = { ...p }; p.is_busy = false; emit("posts", "UPDATE", p, old); } }, 48000);
    setTimeout(() => rawInsert("posts", mkPost(BOT.zephyr, "Emotes de fête : danse du sapin 🎄", "Animator", "Pack de 6 emotes festives prêtes à être vendues en gamepass. Livraison sous 48 h.", art("#1fa36b", "#ff5470", 77), 0)), 80000);
  }

  /* ----- constructeur de requêtes ----- */
  class Q {
    constructor(t) { this.t = t; this.op = "select"; this.f = []; this.ord = null; this.lim = null; this.one = false; this.maybe = false; this.payload = null; this.ret = false; this.head = false; this.cnt = false; this.conflict = null; }
    select(_c, o = {}) { if (this.op === "select") { this.head = !!o.head; this.cnt = !!o.count; } else this.ret = true; return this; }
    insert(p) { this.op = "insert"; this.payload = p; return this; }
    update(p) { this.op = "update"; this.payload = p; return this; }
    upsert(p, o = {}) { this.op = "upsert"; this.payload = p; this.conflict = o.onConflict ? o.onConflict.split(",") : null; return this; }
    delete() { this.op = "delete"; return this; }
    eq(c, v) { this.f.push(r => r[c] === v); return this; }
    neq(c, v) { this.f.push(r => r[c] !== v); return this; }
    in(c, a) { this.f.push(r => a.includes(r[c])); return this; }
    lt(c, v) { this.f.push(r => r[c] < v); return this; }
    gt(c, v) { this.f.push(r => r[c] > v); return this; }
    ilike(c, v) { const q = v.replace(/%/g, "").toLowerCase(); this.f.push(r => String(r[c] || "").toLowerCase().includes(q)); return this; }
    order(c, { ascending = true } = {}) { this.ord = [c, ascending]; return this; }
    limit(n) { this.lim = n; return this; }
    single() { this.one = true; return this; }
    maybeSingle() { this.maybe = true; return this; }
    then(res, rej) { return this.exec().then(res, rej); }
    match(r) { return this.f.every(fn => fn(r)); }
    async exec() {
      await wait(rnd(25, 70));
      const rows = T[this.t]; let out = [], error = null;
      if (this.op === "select") {
        out = rows.filter(r => this.match(r));
        if (this.ord) { const [c, asc] = this.ord; out.sort((a, b) => (a[c] > b[c] ? 1 : a[c] < b[c] ? -1 : 0) * (asc ? 1 : -1)); }
        if (this.lim != null) out = out.slice(0, this.lim);
        if (this.head) return { data: null, count: out.length, error: null };
      } else if (this.op === "insert") {
        const arr = Array.isArray(this.payload) ? this.payload : [this.payload];
        out = arr.map(p => rawInsert(this.t, p));
      } else if (this.op === "update") {
        out = rows.filter(r => this.match(r)).map(r => { const old = { ...r }; Object.assign(r, this.payload); emit(this.t, "UPDATE", r, old); return r; });
      } else if (this.op === "upsert") {
        const p = this.payload, ex = this.conflict ? rows.find(r => this.conflict.every(c => r[c] === p[c])) : rows.find(r => r.id && r.id === p.id);
        if (ex) { const old = { ...ex }; Object.assign(ex, p); emit(this.t, "UPDATE", ex, old); out = [ex]; } else out = [rawInsert(this.t, p)];
      } else if (this.op === "delete") {
        out = rows.filter(r => this.match(r)); out.forEach(r => { rows.splice(rows.indexOf(r), 1); emit(this.t, "DELETE", r); });
      }
      if ((this.op !== "select" && !this.ret)) return { data: null, error };
      out = out.map(r => ({ ...r }));
      if (this.one) return out.length === 1 ? { data: out[0], error: null } : { data: null, error: { message: "JSON object requested, multiple (or no) rows returned" } };
      if (this.maybe) return { data: out[0] || null, error: null };
      return { data: out, error };
    }
  }

  /* ----- RPC ----- */
  const RPC = {
    get_or_create_conversation({ other_user_id }) {
      const ids = T.conversation_members.filter(m => m.user_id === ME_ID).map(m => m.conversation_id);
      const ex = ids.find(id => !T.conversations.find(c => c.id === id)?.is_group && T.conversation_members.some(m => m.conversation_id === id && m.user_id === other_user_id));
      if (ex) return ex;
      const id = uuid(); T.conversations.push({ id, created_at: now(), updated_at: now() });
      const mine = { conversation_id: id, user_id: ME_ID, last_read_at: now() };
      T.conversation_members.push(mine, { conversation_id: id, user_id: other_user_id, last_read_at: ago(1) });
      emit("conversation_members", "INSERT", mine); return id;
    },
    get_my_conversations() {
      return T.conversation_members.filter(m => m.user_id === ME_ID).map(me => {
        const others = T.conversation_members.filter(m => m.conversation_id === me.conversation_id && m.user_id !== ME_ID);
        const msgs = T.messages.filter(m => m.conversation_id === me.conversation_id).sort((a, b) => a.created_at < b.created_at ? -1 : 1);
        const last = msgs[msgs.length - 1], conv = T.conversations.find(c => c.id === me.conversation_id);
        return { conversation_id: me.conversation_id, is_group: !!conv.is_group, name: conv.name || null, owner_id: conv.owner_id || null,
          member_ids: others.map(o => o.user_id), other_user_id: others[0]?.user_id, last_id: last?.id || null, last_body: last?.body || null, last_sender: last?.sender_id || null, last_at: last?.created_at || conv.created_at, last_deleted: !!last?.is_deleted,
          unread_count: msgs.filter(m => m.sender_id !== ME_ID && !m.is_deleted && m.created_at > me.last_read_at).length, my_last_read: me.last_read_at, other_last_read: others.map(o => o.last_read_at).sort().pop() };
      }).sort((a, b) => a.last_at < b.last_at ? 1 : -1);
    },
    create_group({ group_name, member_ids }) {
      const id = uuid(); T.conversations.push({ id, is_group: true, name: group_name, owner_id: ME_ID, created_at: now() });
      T.conversation_members.push(...[ME_ID, ...member_ids].map(user_id => ({ conversation_id: id, user_id, last_read_at: now() })));
      return id;
    },
    add_group_members({ cid, member_ids }) { T.conversation_members.push(...member_ids.map(user_id => ({ conversation_id: cid, user_id, last_read_at: now() }))); return null; },
    rename_group({ cid, new_name }) { T.conversations.find(c => c.id === cid).name = new_name; return null; },
    remove_group_member({ cid, member }) { const i = T.conversation_members.findIndex(m => m.conversation_id === cid && m.user_id === member); if (i >= 0) T.conversation_members.splice(i, 1); return null; },
    leave_group({ cid }) { return this.remove_group_member({ cid, member: ME_ID }); },
    mark_conversation_read({ cid }) { const m = T.conversation_members.find(x => x.conversation_id === cid && x.user_id === ME_ID); if (m) { m.last_read_at = now(); emit("conversation_members", "UPDATE", m); } return null; },
  };

  /* ----- client ----- */
  const blobs = new Map();
  return {
    auth: {
      async getSession() { return { data: { session: signed ? { user: ME_USER } : null } }; },
      onAuthStateChange(cb) { authListeners.push(cb); return { data: { subscription: { unsubscribe() { } } } }; },
      async signInWithOAuth() { await wait(350); signed = true; try { sessionStorage.setItem("nexus_demo_session", "1"); } catch { /* ignore */ } authListeners.forEach(cb => cb("SIGNED_IN", { user: ME_USER })); return { error: null }; },
      async getUser() { return { data: { user: ME_USER } }; },
      async linkIdentity() { return { error: { message: "Indisponible en mode démo" } }; },
      async signOut() { signed = false; presence.clear(); try { sessionStorage.removeItem("nexus_demo_session"); } catch { /* ignore */ } authListeners.forEach(cb => cb("SIGNED_OUT", null)); return { error: null }; },
    },
    from: t => new Q(t),
    async rpc(name, args) { await wait(rnd(20, 60)); try { return { data: RPC[name](args || {}), error: null }; } catch (e) { return { data: null, error: { message: e.message } }; } },
    storage: { from: bucket => ({
      async upload(path, file) { await wait(250); blobs.set(bucket + "/" + path, URL.createObjectURL(file)); return { data: { path }, error: null }; },
      getPublicUrl: path => ({ data: { publicUrl: blobs.get(bucket + "/" + path) || "" } }),
      async createSignedUrl(path) { const u = blobs.get(bucket + "/" + path); return u ? { data: { signedUrl: u }, error: null } : { data: null, error: { message: "introuvable" } }; },
      async download(path) { const u = blobs.get(bucket + "/" + path); return u ? { data: await (await fetch(u)).blob(), error: null } : { data: null, error: { message: "introuvable" } }; },
      async remove() { return { data: [], error: null }; },
    }) },
    channel(name, opts) {
      const key = opts?.config?.presence?.key;
      const ch = {
        name, listeners: [],
        on(type, filter, cb) { ch.listeners.push({ type, filter, cb }); return ch; },
        subscribe(cb) { setTimeout(() => { cb?.("SUBSCRIBED"); presenceSync(); startBots(); }, 160); return ch; },
        async track() { presence.set(key, true); setTimeout(presenceSync, 20); return "ok"; },
        async untrack() { presence.delete(key); setTimeout(presenceSync, 20); return "ok"; },
        presenceState() { const o = {}; BOTS_ONLINE.forEach(b => o[b] = [{}]); presence.forEach((_v, k) => o[k] = [{}]); return o; },
        send() { return Promise.resolve("ok"); },
      };
      channels.add(ch); return ch;
    },
    removeChannel(ch) { channels.delete(ch); },
  };
};
