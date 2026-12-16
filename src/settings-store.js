"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { readJson, writeJson } = require("../server/util");

const DEFAULTS = {
  closeToTray: true,
  contentProtection: true,
  hideFromScreenSharing: true,
  localAsrFallback: true,
  provider: "groq",
  sttModel: "whisper-large-v3-turbo",
  llmModel: "openai/gpt-oss-120b",
  fastModel: "openai/gpt-oss-20b",
  geminiModel: "gemini-flash-lite-latest",
  chunkSeconds: 3,
  translate: false,
  captureMic: true,
  captureSystem: true,
  captureScreen: false,
  includeClipboard: true,
  meetingMode: "meeting",
  micDeviceId: "",
  screenSourceId: "",
  meetingLang: "auto",
  myContext: "",
  meetingContext: "",
  formality: "neutro",
  translateHistory: 3,
  translateContextChars: 1400,
  opacity: 1,
  liveCodingOpacity: 0.6,
};

const NUMBER_KEYS = new Set(["chunkSeconds", "opacity", "liveCodingOpacity", "translateHistory", "translateContextChars"]);
const BOOL_KEYS = new Set(["closeToTray", "contentProtection", "hideFromScreenSharing", "localAsrFallback", "translate", "captureMic", "captureSystem", "captureScreen", "includeClipboard"]);

function createSettings(dir) {
  const file = path.join(dir, "settings.json");
  const saved = readJson(file, {});
  let data = { ...DEFAULTS, ...saved };
  if (typeof saved.contentProtection !== "boolean" && typeof saved.hideFromScreenSharing === "boolean") {
    data.contentProtection = saved.hideFromScreenSharing;
  }
  data.hideFromScreenSharing = data.contentProtection;
  fs.mkdirSync(dir, { recursive: true });

  function save() {
    writeJson(file, data);
    return publicView();
  }

  function publicView() {
    return { ...data };
  }

  function update(patch = {}) {
    for (const [key, value] of Object.entries(patch)) {
      if (!(key in DEFAULTS)) continue;
      if (NUMBER_KEYS.has(key)) data[key] = Number(value);
      else if (BOOL_KEYS.has(key)) data[key] = Boolean(value);
      else data[key] = value;
    }
    if (Object.prototype.hasOwnProperty.call(patch, "contentProtection")) {
      data.hideFromScreenSharing = data.contentProtection;
    } else if (Object.prototype.hasOwnProperty.call(patch, "hideFromScreenSharing")) {
      data.contentProtection = data.hideFromScreenSharing;
    }
    data.chunkSeconds = Math.min(15, Math.max(3, Number(data.chunkSeconds) || 5));
    data.opacity = Math.min(1, Math.max(0.3, Number(data.opacity) || 1));
    data.liveCodingOpacity = Math.min(1, Math.max(0.3, Number(data.liveCodingOpacity) || 0.6));
    if (!["groq", "gemini"].includes(data.provider)) data.provider = "groq";
    if (!["auto", "en", "pt"].includes(data.meetingLang)) data.meetingLang = "auto";
    if (!["meeting", "livecoding"].includes(data.meetingMode)) data.meetingMode = "meeting";
    data.micDeviceId = String(data.micDeviceId || "").slice(0, 200);
    data.screenSourceId = String(data.screenSourceId || "").slice(0, 200);
    data.myContext = String(data.myContext || "").slice(0, 4000);
    data.meetingContext = String(data.meetingContext || "").slice(0, 1200);
    if (!["neutro", "formal", "informal"].includes(data.formality)) data.formality = "neutro";
    data.translateHistory = Math.min(6, Math.max(0, Math.round(Number.isFinite(Number(data.translateHistory)) ? Number(data.translateHistory) : 3)));
    data.translateContextChars = Math.min(3000, Math.max(300, Math.round(Number(data.translateContextChars) || 1400)));
    return save();
  }

  return { get: (key) => data[key], publicView, update, file };
}

module.exports = { createSettings, DEFAULTS };
