"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const app = fs.readFileSync(path.join(__dirname, "..", "renderer", "meeting", "app.js"), "utf8");

function deferred() {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
}

function runAIHarness() {
  const state = { rid: 0, lines: [], aiBusy: false, autoPending: false, autoAskedId: 0, chat: [] };
  const deltaHandlers = new Map();
  const painted = [];
  let answer = null;
  const context = {
    state, deltaHandlers, Date,
    $(id) { return { classList: { add() {} } }; },
    showInsights() {}, showAsked() {},
    paintAnswer(text) { painted.push(text); },
    diag() {},
    setAnswer(text) { answer = text; },
    setPhase() {}, onRateLimit() {}, toastOnce() {},
    LineUtil: { looksLikeQuestion: () => false },
    setTimeout,
  };
  const start = app.indexOf("async function runAI(title, fn");
  const end = app.indexOf("\nconst linesForAI", start);
  vm.runInNewContext(`${app.slice(start, end)}; globalThis.callRunAI = runAI;`, context);
  return { callRunAI: context.callRunAI, state, deltaHandlers, painted, get answer() { return answer; } };
}

test("AI: a stale request cannot paint deltas or overwrite the latest answer/chat", async () => {
  const h = runAIHarness();
  const old = deferred();
  const latest = deferred();
  const oldRun = h.callRunAI("old", () => old.promise);
  const latestRun = h.callRunAI("latest", () => latest.promise);
  h.deltaHandlers.get(1)("stale delta");
  assert.equal(h.painted.includes("stale delta"), false);
  latest.resolve({ ok: true, text: "latest answer" });
  await latestRun;
  old.resolve({ ok: true, text: "old answer" });
  await oldRun;
  assert.equal(h.answer, "latest answer");
  assert.deepEqual(h.state.chat.map((item) => item.text), ["latest answer"]);
});

test("AI: an older completion does not clear busy while the latest request is pending", async () => {
  const h = runAIHarness();
  const old = deferred();
  const latest = deferred();
  const oldRun = h.callRunAI("old", () => old.promise);
  const latestRun = h.callRunAI("latest", () => latest.promise);
  old.resolve({ ok: true, text: "old answer" });
  await oldRun;
  assert.equal(h.state.aiBusy, true);
  latest.resolve({ ok: true, text: "latest answer" });
  await latestRun;
  assert.equal(h.state.aiBusy, false);
});

test("transcript: a late-arriving lower id is inserted before higher ids", () => {
  const children = [];
  const box = {
    scrollHeight: 100, scrollTop: 0, clientHeight: 100,
    get children() { return children; },
    querySelector(selector) {
      const id = selector.match(/\d+/)?.[0];
      return children.find((child) => child.dataset.id === id) || null;
    },
    insertBefore(element, next) {
      const index = next ? children.indexOf(next) : -1;
      if (index < 0) children.push(element);
      else children.splice(index, 0, element);
    },
  };
  const context = {
    $(id) { assert.equal(id, "transcript"); return box; },
    document: { createElement: () => ({ dataset: {}, classList: { add() {}, toggle() {} } }) },
    WHO: { me: "You", them: "Other" },
    esc: (text) => String(text),
  };
  const start = app.indexOf("function renderLine(l) {");
  const end = app.indexOf("\nfunction extractCodeBlock", start);
  vm.runInNewContext(`${app.slice(start, end)}; globalThis.callRenderLine = renderLine;`, context);
  context.callRenderLine({ id: 20, who: "them", text: "second" });
  context.callRenderLine({ id: 10, who: "them", text: "first" });
  assert.deepEqual(children.map((child) => Number(child.dataset.id)), [10, 20]);
});
