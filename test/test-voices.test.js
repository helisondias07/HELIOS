"use strict";
// Fechou o HELIOS → nenhuma voz de teste continua falando.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const voices = require("../src/test-voices");

test("stopTestVoices encerra todas as vozes de teste registradas e limpa o registro", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "helios-voices-"));
  voices.registerVoice(111, dir);
  voices.registerVoice(222, dir);
  voices.registerVoice(222, dir);
  const killed = [];
  const n = voices.stopTestVoices({ dir, kill: (pid) => { killed.push(pid); if (pid === 222) throw new Error("ESRCH"); } });
  assert.deepEqual(killed, [111, 222]);
  assert.equal(n, 1);
  assert.equal(fs.existsSync(voices.voiceFile(dir)), false);
  assert.equal(voices.stopTestVoices({ dir, kill: () => { throw new Error("não deveria"); } }), 0);
});

test("voz que terminou sozinha sai do registro", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "helios-voices-"));
  voices.registerVoice(5, dir);
  voices.unregisterVoice(5, dir);
  assert.deepEqual(voices.readPids(dir), []);
});

test("main: ao fechar o app (before-quit) as vozes de teste são encerradas", () => {
  const main = fs.readFileSync(path.join(__dirname, "..", "src", "main.js"), "utf8");
  assert.match(main, /app\.on\("before-quit", \(\) => \{[\s\S]{0,200}stopTestVoices\(\)/);
});

test("roteiro E2E: voz amarrada ao HELIOS (watchdog do PID, janela fechada, registro de PIDs)", () => {
  const e2e = fs.readFileSync(path.join(__dirname, "..", "scripts", "e2e-interview.mjs"), "utf8");
  assert.match(e2e, /process\.kill\(EPID, 0\)/);
  assert.match(e2e, /die\("HELIOS fechou/);
  assert.match(e2e, /die\("janela da reunião fechou/);
  assert.match(e2e, /registerVoice\(k\.pid\)/);
  assert.match(e2e, /process\.on\("exit", killKids\)/);
});
