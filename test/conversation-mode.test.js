"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createConversationQueue } = require("../renderer/meeting/conversation");
const { mockTranscribe, resetMock } = require("../src/meeting-mock");
const LineUtil = require("../renderer/meeting/lineutil");

test("três falas sintéticas do microfone produzem três respostas em sequência", async () => {
  resetMock();
  const received = [];
  const queue = createConversationQueue({ respond: async (text, { isCurrent }) => { if (isCurrent()) received.push(text); } });
  queue.setEnabled(true);
  for (const phrase of ["Como começo a migração?", "Qual rota vem primeiro?", "Quem valida o resultado?"]) {
    const transcript = mockTranscribe(Buffer.from(`MOCK:${phrase}`));
    assert.equal(queue.enqueue(transcript.text), true);
  }
  await queue.whenIdle();
  assert.deepEqual(received, ["Como começo a migração?", "Qual rota vem primeiro?", "Quem valida o resultado?"]);
});

test("desligado não agenda resposta e uma fala em andamento não reaparece depois do toggle", async () => {
  let release;
  let started;
  const startedPromise = new Promise((resolve) => { started = resolve; });
  const received = [];
  const queue = createConversationQueue({ respond: async (text, { isCurrent }) => {
    started();
    await new Promise((resolve) => { release = resolve; });
    if (isCurrent()) received.push(text);
  } });
  assert.equal(queue.enqueue("ignorada"), false);
  queue.setEnabled(true);
  queue.enqueue("não mostrar depois de desligar");
  await startedPromise;
  queue.setEnabled(false);
  release();
  await queue.whenIdle();
  assert.equal(queue.enqueue("também ignorada"), false);
  assert.deepEqual(received, []);
});

test("modo conversa encerra a fala após 700 ms de silêncio e só usa a origem do microfone", () => {
  assert.equal(LineUtil.shouldCutVoice({ elapsedMs: 1200, voicedMs: 350, silentMs: 699, silenceMs: 700 }), false);
  assert.equal(LineUtil.shouldCutVoice({ elapsedMs: 1200, voicedMs: 350, silentMs: 700, silenceMs: 700 }), true);
  const app = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "renderer", "meeting", "app.js"), "utf8");
  assert.match(app, /who === "me" && state\.conversationMode\) conversationQueue\.enqueue/);
  assert.match(app, /silenceMs: state\.conversationMode \? 700/);
  assert.match(app, /function stopCapture[\s\S]{0,120}setConversationMode\(false\)/);
});
