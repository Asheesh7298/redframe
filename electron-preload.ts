const { contextBridge, ipcRenderer } = require("electron") as typeof import("electron");

contextBridge.exposeInMainWorld("desktop", {
  setTitle(title: string) {
    ipcRenderer.send("desktop:set-title", title);
  },
});
