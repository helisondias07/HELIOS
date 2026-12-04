"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const providers = require("../src/providers");

test("Groq key check uses only the model catalog GET", async () => {
  const originalFetch = global.fetch;
  const calls = [];
  try {
    global.fetch = async (url, options) => {
      calls.push({ url, options });
      return new Response("{}", { status: 200 });
    };
    assert.equal(await providers.groqWarm({ key: "synthetic-test-key" }), true);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, "https://api.groq.com/openai/v1/models");
    assert.equal(calls[0].options.method, undefined);
    assert.equal(calls[0].options.headers.Authorization, "Bearer synthetic-test-key");
  } finally { global.fetch = originalFetch; }
});

test("Gemini key check uses only the model catalog GET", async () => {
  const originalFetch = global.fetch;
  const calls = [];
  try {
    global.fetch = async (url, options) => {
      calls.push({ url, options });
      return new Response("{}", { status: 200 });
    };
    assert.equal(await providers.geminiWarm({ key: "synthetic-test-key" }), true);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, "https://generativelanguage.googleapis.com/v1beta/models");
    assert.equal(calls[0].options.method, undefined);
    assert.equal(calls[0].options.headers["x-goog-api-key"], "synthetic-test-key");
  } finally { global.fetch = originalFetch; }
});

test("provider check in settings no longer runs paid generation", () => {
  const host = fs.readFileSync(path.join(__dirname, "../src/meeting-host.js"), "utf8");
  const start = host.indexOf('ipcMain.handle("settings:test"');
  const end = host.indexOf('ipcMain.handle("audio:transcribe"', start);
  const handler = host.slice(start, end);
  assert.match(handler, /providers\.groqWarm/);
  assert.match(handler, /providers\.geminiWarm/);
  assert.doesNotMatch(handler, /providers\.(groqChat|geminiChat|groqTranscribe|geminiTranscribe)/);
  assert.match(handler, /sem inferência/);
});

test("microfone e loopback mantêm streams e rótulos próprios até transcrição", () => {
  const app = fs.readFileSync(path.join(__dirname, "../renderer/meeting/app.js"), "utf8");
  assert.match(app, /sources\.push\(\{ who: "them", stream: new MediaStream\(sys\.getAudioTracks\(\)\) \}\)/);
  assert.match(app, /sources\.push\(\{ who: "me", stream: mic \}\)/);
  assert.match(app, /sources\.map\(\(s\) => makeRecorder\(s\.stream, ctx, ctx\.createMediaStreamSource\(s\.stream\), s\.who\)\)/);
  assert.match(app, /api\.transcribe\(await blob\.arrayBuffer\(\), blob\.type, who, currentLang\(\)\)/);
});
