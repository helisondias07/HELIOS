"use strict";
// Vozes de TESTE (roteiro E2E que simula a recrutadora com TTS) ficam registradas aqui.
// O HELIOS em si não fala nada; ao fechar, ele encerra qualquer voz de teste registrada,
// para nunca sobrar um "bot falando" depois que o app fechou.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const voiceFile = (dir = os.tmpdir()) => path.join(dir, "helios-test-voices.json");

function readPids(dir) {
  try {
    const list = JSON.parse(fs.readFileSync(voiceFile(dir), "utf8"));
    return Array.isArray(list) ? list.map(Number).filter((n) => Number.isInteger(n) && n > 0) : [];
  } catch { return []; }
}

function registerVoice(pid, dir) {
  const list = readPids(dir).filter((p) => p !== pid);
  list.push(pid);
  fs.writeFileSync(voiceFile(dir), JSON.stringify(list));
}

function unregisterVoice(pid, dir) {
  const list = readPids(dir).filter((p) => p !== pid);
  if (list.length) fs.writeFileSync(voiceFile(dir), JSON.stringify(list));
  else { try { fs.unlinkSync(voiceFile(dir)); } catch { /* já não existe */ } }
}

function stopTestVoices({ dir, kill = (pid) => process.kill(pid) } = {}) {
  const pids = readPids(dir);
  let stopped = 0;
  for (const pid of pids) {
    try { kill(pid); stopped += 1; } catch { /* processo já terminou */ }
  }
  try { fs.unlinkSync(voiceFile(dir)); } catch { /* ok */ }
  return stopped;
}

module.exports = { voiceFile, registerVoice, unregisterVoice, stopTestVoices, readPids };
