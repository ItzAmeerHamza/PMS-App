const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("pharmacare", {
  request: (payload) => ipcRenderer.invoke("pharmacare:request", payload),
  printPrescription: () => ipcRenderer.invoke("pharmacare:print"),
  print: () => ipcRenderer.invoke("pharmacare:print"),
});
