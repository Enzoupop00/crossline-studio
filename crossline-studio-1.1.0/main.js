const { app, BrowserWindow, Tray, Menu, Notification, ipcMain, shell, nativeImage, screen } = require("electron");
const { autoUpdater } = require("electron-updater");
const http = require("http"), fs = require("fs"), path = require("path");
const PORT = 47615, ORIGIN = `http://localhost:${PORT}`, ICON = app.isPackaged ? path.join(process.resourcesPath, "icon.ico") : path.join(__dirname, "icon.ico");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".webp": "image/webp", ".svg": "image/svg+xml", ".json": "application/json" };
let win, tray, quitting = false; const live = new Map(), recent = new Map();
let pendingUntil = 0; // une connexion lancée dans le navigateur est attendue jusqu'à cette heure
const DONE = `<!doctype html><meta charset="utf-8"><title>Crossline Studio</title><body style="background:#000;color:#eee;font:18px system-ui;text-align:center;padding-top:30vh"><p id="m">Connexion en cours…</p><script>
fetch("/auth-token",{method:"POST",body:location.search+location.hash}).then(r=>{history.replaceState(null,"","/auth-done");m.textContent=r.ok?"C\u2019est bon, retourne dans l\u2019application Crossline Studio.":"Connexion expirée : relance-la depuis l\u2019application."}).catch(()=>m.textContent="L\u2019application n\u2019est pas ouverte.")</script>`;

function serve() {
  return new Promise((ok, fail) => http.createServer((req, res) => {
    const route = new URL(req.url, ORIGIN).pathname;
    if (route === "/auth-done") return res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(DONE);
    if (route === "/auth-token") {
      if (req.method !== "POST" || req.headers.origin !== ORIGIN || Date.now() > pendingUntil) return res.writeHead(403).end();
      let body = "";
      req.on("data", d => { body += d; if (body.length > 20000) req.destroy(); });
      req.on("end", async () => {
        if (!/^[?#]/.test(body)) return res.writeHead(400).end();
        pendingUntil = 0; res.writeHead(200).end();
        await win.loadURL("about:blank"); await win.loadURL(ORIGIN + "/" + body); show();
      });
      return;
    }
    const name = decodeURIComponent(new URL(req.url, ORIGIN).pathname).replace(/^\/$/, "/index.html");
    const extra = { "/desktop.js": "desktop.js", "/desktop.css": "desktop.css" }[name];
    const root = path.join(__dirname, "site"), file = extra ? path.join(__dirname, extra) : path.join(root, name);
    if (!extra && !file.startsWith(root + path.sep)) return res.writeHead(403).end();
    fs.readFile(file, (err, data) => {
      if (err) return res.writeHead(404).end();
      if (name === "/index.html") data = String(data).replace("</head>", '<link rel="stylesheet" href="desktop.css"></head>').replace("</body>", '<script src="desktop.js"></script></body>');
      res.writeHead(200, { "Content-Type": (TYPES[path.extname(file)] || "application/octet-stream") + "; charset=utf-8" }).end(data);
    });
  }).on("error", fail).listen(PORT, "127.0.0.1", ok));
}
const show = () => { if (win.isMinimized()) win.restore(); win.show(); win.focus(); };

/* Fenêtre : on retrouve la taille et la position de la dernière fois */
const stateFile = () => path.join(app.getPath("userData"), "window.json");
function loadState() {
  try {
    const s = JSON.parse(fs.readFileSync(stateFile(), "utf8"));
    const visible = screen.getAllDisplays().some(({ workArea: a }) => s.x < a.x + a.width - 100 && s.x + s.width > a.x + 100 && s.y >= a.y - 20 && s.y < a.y + a.height - 100);
    return visible ? s : {};
  } catch { return {}; }
}
function saveState() { try { fs.writeFileSync(stateFile(), JSON.stringify({ ...win.getNormalBounds(), max: win.isMaximized() })); } catch {} }

/* Mise à jour automatique depuis les « Releases » GitHub */
let updateReady = null, manualCheck = false;
const install = () => { if (!updateReady) return; saveState(); quitting = true; autoUpdater.quitAndInstall(true, true); };
const info = message => require("electron").dialog.showMessageBox({ title: "Crossline Studio", message });
function checkUpdates(manual = false) {
  if (!app.isPackaged) return manual && info("Les mises à jour marchent seulement avec l'application installée.");
  if (updateReady) return manual && install();
  manualCheck = manual;
  autoUpdater.checkForUpdates().catch(() => {}); // l'erreur est traitée par l'événement « error »
}
async function askRestart() {
  const { response } = await require("electron").dialog.showMessageBox({ type: "info", title: "Crossline Studio", message: `La version ${updateReady} est prête.`, detail: "Redémarre l'application pour l'installer. Sinon, elle s'installera quand tu la quitteras.", buttons: ["Redémarrer maintenant", "Plus tard"], defaultId: 0, cancelId: 1, noLink: true });
  if (response === 0) install();
}
/* Croix de la fenêtre : on demande, et « Quitter » ferme tout */
let asking = false;
async function askClose() {
  if (asking) return;
  asking = true;
  const { response } = await require("electron").dialog.showMessageBox(win, { type: "question", title: "Crossline Studio", message: "Fermer Crossline Studio ?", detail: "« Quitter » ferme complètement l'application. « Réduire » la garde près de l'horloge pour recevoir les messages et les appels.", buttons: ["Quitter", "Réduire", "Annuler"], defaultId: 0, cancelId: 2, noLink: true });
  asking = false;
  if (response === 0) { quitting = true; app.quit(); }
  else if (response === 1) win.hide();
}
function setupUpdates() {
  autoUpdater.on("update-downloaded", u => { updateReady = u.version; buildTray(); askRestart(); });
  autoUpdater.on("update-not-available", () => { if (manualCheck) info("Tu as déjà la dernière version (" + app.getVersion() + ")."); manualCheck = false; });
  autoUpdater.on("error", err => { console.warn("Mise à jour :", err.message); if (manualCheck) info("Impossible de vérifier les mises à jour. Vérifie ta connexion, puis réessaie."); manualCheck = false; });
  checkUpdates();
  setInterval(checkUpdates, 60 * 60 * 1000); // l'app reste dans la barre des tâches : on revérifie chaque heure
}

const LOGIN = { args: ["--hidden"] };
function buildTray() {
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: "Ouvrir", click: show },
    { type: "separator" },
    { label: "Lancer au démarrage de Windows", type: "checkbox", checked: app.getLoginItemSettings(LOGIN).openAtLogin, click: i => app.setLoginItemSettings({ ...LOGIN, openAtLogin: i.checked }) },
    { label: updateReady ? `Redémarrer pour installer la ${updateReady}` : "Rechercher une mise à jour", click: () => updateReady ? install() : checkUpdates(true) },
    { label: `Version ${app.getVersion()}`, enabled: false },
    { type: "separator" },
    { label: "Quitter", click: () => { quitting = true; app.quit(); } }
  ]));
}

async function start() {
  app.setAppUserModelId("studio.crossline.app");
  // Raccourci du menu Démarrer : nécessaire pour les notifications Windows
  if (app.isPackaged && process.platform === "win32") shell.writeShortcutLink(path.join(app.getPath("appData"), "Microsoft/Windows/Start Menu/Programs/Crossline Studio.lnk"), "create", { target: process.execPath, appUserModelId: "studio.crossline.app", icon: ICON, iconIndex: 0 });
  await serve();
  const { max, ...bounds } = loadState();
  win = new BrowserWindow({ width: 1320, height: 840, ...bounds, minWidth: 420, minHeight: 600, backgroundColor: "#000000", icon: ICON, show: false,
    titleBarStyle: "hidden", titleBarOverlay: { color: "#000000", symbolColor: "#e4e4e9", height: 36 },
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, sandbox: true, backgroundThrottling: false, autoplayPolicy: "no-user-gesture-required" } });
  win.webContents.setUserAgent(win.webContents.getUserAgent().replace(/ (Electron|crossline-studio|CrosslineStudio)\/\S+/gi, ""));
  // La connexion (Discord, Google) reste dans l'app ; les autres liens s'ouvrent dans le navigateur
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: "deny" }; });
  // Google refuse les connexions dans une application : on passe par le navigateur du PC
  win.webContents.on("will-navigate", (e, url) => {
    const u = new URL(url);
    if (!u.pathname.endsWith("/auth/v1/authorize")) return;
    e.preventDefault();
    u.searchParams.set("redirect_to", ORIGIN + "/auth-done");
    pendingUntil = Date.now() + 10 * 60 * 1000;
    shell.openExternal(u.toString());
  });
  win.once("ready-to-show", () => { if (process.argv.includes("--hidden")) return; if (max) win.maximize(); win.show(); });
  // Ctrl + / Ctrl - / Ctrl 0 pour zoomer, Alt + flèches pour revenir en arrière
  win.webContents.on("before-input-event", (e, k) => {
    if (k.type !== "keyDown") return;
    const wc = win.webContents, zoom = wc.getZoomLevel();
    if (k.control && !k.alt && (k.key === "+" || k.key === "=")) wc.setZoomLevel(Math.min(3, zoom + .5));
    else if (k.control && !k.alt && k.key === "-") wc.setZoomLevel(Math.max(-2, zoom - .5));
    else if (k.control && !k.alt && k.key === "0") wc.setZoomLevel(0);
    else if (k.alt && k.key === "ArrowLeft") wc.navigationHistory.goBack();
    else if (k.alt && k.key === "ArrowRight") wc.navigationHistory.goForward();
    else return;
    e.preventDefault();
  });
  win.on("focus", () => win.flashFrame(false));
  win.on("close", e => { saveState(); if (!quitting) { e.preventDefault(); askClose(); } });
  win.webContents.session.setPermissionRequestHandler((wc, permission, cb) => cb(wc.getURL().startsWith(ORIGIN) && ["media", "notifications", "clipboard-sanitized-write", "fullscreen"].includes(permission)));
  await win.loadURL(ORIGIN + "/");
  tray = new Tray(nativeImage.createFromPath(ICON));
  tray.setToolTip("Crossline Studio"); tray.on("click", show);
  buildTray();
  setupUpdates();
}

ipcMain.on("notify", (_e, { title, body, ring, route }) => {
  if (win.isFocused() || !Notification.isSupported()) return;
  const key = title + body, now = Date.now();
  if (now - (recent.get(key) || 0) < 3000) return; recent.set(key, now);
  const n = new Notification({ title: String(title), body: String(body || ""), icon: ICON, silent: true, timeoutType: ring ? "never" : "default" });
  live.set(n, ring); n.on("click", () => { show(); if (route) win.webContents.send("open", route); }); n.on("close", () => live.delete(n)); n.show();
  win.flashFrame(true);
});
ipcMain.on("update-install", () => install());
ipcMain.handle("update-version", () => updateReady);
ipcMain.on("ring-stop", () => { for (const [n, ring] of live) if (ring) { n.close(); live.delete(n); } });

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => win && show());
  app.on("before-quit", () => quitting = true);
  app.whenReady().then(start).catch(err => { require("electron").dialog.showErrorBox("Crossline Studio", String(err)); app.quit(); });
}
