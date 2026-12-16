"use strict";

const path = require("node:path");
const { applyWindowProtection } = require("./meeting-window");

function liveCodingBrowserOptions(preload) {
  return {
    width: 360,
    height: 480,
    minWidth: 300,
    minHeight: 280,
    frame: false,
    transparent: true,
    backgroundColor: "#00000000",
    resizable: true,
    minimizable: true,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    focusable: true,
    hasShadow: true,
    show: false,
    title: "HELIOS — Guia de código",
    webPreferences: {
      preload,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  };
}

function normalizeOpacity(value) {
  const number = Number(value);
  return Math.min(1, Math.max(0.3, Number.isFinite(number) && number > 0 ? number : 0.6));
}

function createLiveCodingWindow({ BrowserWindow, rendererPath, preloadPath, getProtection = () => true }) {
  let win = null;
  let loaded = false;
  let pendingGuide = "";
  let opacity = 0.6;

  function liveWindow() {
    return win && !win.isDestroyed() ? win : null;
  }

  function sendGuide() {
    const target = liveWindow();
    if (!target || !loaded) return;
    target.webContents.send("livecoding:guide", { text: pendingGuide, opacity });
  }

  function ensureWindow() {
    if (liveWindow()) return win;
    loaded = false;
    win = new BrowserWindow(liveCodingBrowserOptions(preloadPath));
    if (typeof win.setMinimumSize === "function") win.setMinimumSize(420, 420);
    if (typeof win.setSize === "function") win.setSize(640, 740);
    applyWindowProtection(win, getProtection());
    if (typeof win.setAlwaysOnTop === "function") win.setAlwaysOnTop(true, "screen-saver");
    if (typeof win.setVisibleOnAllWorkspaces === "function") win.setVisibleOnAllWorkspaces(true);
    win.webContents.once("did-finish-load", () => {
      loaded = true;
      sendGuide();
    });
    win.once("ready-to-show", () => win.showInactive());
    win.once("closed", () => { win = null; loaded = false; });
    win.loadFile(rendererPath || path.join(__dirname, "..", "renderer", "livecoding", "index.html"));
    return win;
  }

  function open(guide, initialOpacity = opacity) {
    opacity = normalizeOpacity(initialOpacity);
    pendingGuide = String(guide || "").slice(0, 50000);
    const target = ensureWindow();
    if (loaded) {
      sendGuide();
      if (!target.isVisible()) target.showInactive();
    }
    return { ok: true, opacity };
  }

  function updateStream({ text = "", streaming = true } = {}) {
    pendingGuide = String(text || "").slice(0, 50000);
    const target = ensureWindow();
    if (loaded) {
      target.webContents.send("livecoding:guide", { text: pendingGuide, opacity, streaming: Boolean(streaming) });
      if (!target.isVisible()) target.showInactive();
    }
    return { ok: true, opacity };
  }

  function setOpacity(value) {
    opacity = normalizeOpacity(value);
    if (loaded && liveWindow()) win.webContents.send("livecoding:opacity", opacity);
    return opacity;
  }

  function sendHotkey(action) {
    if (loaded && liveWindow()) win.webContents.send("livecoding:hotkey", action);
  }

  function navigate(direction) {
    if (direction === "next" || direction === "previous") sendHotkey(direction);
  }

  function toggleClickThrough() {
    const target = liveWindow();
    if (!target) return false;
    target._heliosClickThrough = !target._heliosClickThrough;
    if (typeof target.setIgnoreMouseEvents === "function") target.setIgnoreMouseEvents(target._heliosClickThrough, { forward: true });
    sendHotkey(target._heliosClickThrough ? "clickthrough-on" : "clickthrough-off");
    return target._heliosClickThrough;
  }

  function hide() {
    const target = liveWindow();
    if (!target) return false;
    if (target._heliosClickThrough && typeof target.setIgnoreMouseEvents === "function") {
      target.setIgnoreMouseEvents(false);
      sendHotkey("clickthrough-off");
    }
    target._heliosClickThrough = false;
    target.hide();
    return true;
  }

  function applyProtection(enabled) {
    const target = liveWindow();
    return target ? applyWindowProtection(target, enabled) : null;
  }

  return { open, updateStream, hide, navigate, setOpacity, toggleClickThrough, applyProtection, getWindow: liveWindow };
}

module.exports = { createLiveCodingWindow, liveCodingBrowserOptions, normalizeOpacity };
