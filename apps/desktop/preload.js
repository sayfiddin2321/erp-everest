const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("everestDesktop", {
  version: "1.0.0",
  platform: "windows",
  getConfig: () => ipcRenderer.invoke("everest:get-config"),
  retry: () => ipcRenderer.invoke("everest:retry"),
  saveServer: (url) => ipcRenderer.invoke("everest:save-server", url),
  print: () => ipcRenderer.invoke("everest:print"),
  printHtml: (html) => ipcRenderer.invoke("everest:print-html", html),
});
