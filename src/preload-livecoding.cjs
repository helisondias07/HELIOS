"use strict";

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("liveCoding", {
  hide: () => ipcRenderer.send("livecoding:hide"),
  toggleClickThrough: () => ipcRenderer.send("livecoding:clickthrough"),
  setOpacity: (value) => ipcRenderer.send("livecoding:opacity", value),
  toggleClickThrough: () => ipcRenderer.send("livecoding:clickthrough"),
  onGuide: (callback) => ipcRenderer.on("livecoding:guide", (_event, guide) => callback(guide)),
  onOpacity: (callback) => ipcRenderer.on("livecoding:opacity", (_event, value) => callback(value)),
  onHotkey: (callback) => ipcRenderer.on("livecoding:hotkey", (_event, action) => callback(action)),
});
