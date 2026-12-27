const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("clApp", {
  notify: n => ipcRenderer.send("notify", n),
  ringStop: () => ipcRenderer.send("ring-stop"),
  installUpdate: () => ipcRenderer.send("update-install"),
  updateVersion: () => ipcRenderer.invoke("update-version"),
  onUpdate: fn => ipcRenderer.on("update-ready", (_e, v) => fn(v)),
  seal: v => ipcRenderer.invoke("seal", v),
  unseal: v => ipcRenderer.invoke("unseal", v),
  onAskClose: fn => ipcRenderer.on("ask-close", () => fn()),
  closeShown: () => ipcRenderer.send("close-shown"),
  closeChoice: (choice, remember) => ipcRenderer.send("close-choice", { choice, remember }),
  onOpen: fn => ipcRenderer.on("open", (_e, route) => fn(route))
});
