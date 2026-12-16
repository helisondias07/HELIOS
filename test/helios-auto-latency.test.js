"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const LineUtil = require("../renderer/meeting/lineutil.js");

const app = fs.readFileSync(path.join(__dirname, "..", "renderer", "meeting", "app.js"), "utf8");

function harness(line, isTalking = false) {
  let now = 0;
  let nextId = 0;
  const timers = [];
  const suggestions = [];
  const events = [];
  const state = {
    recording: true, settings: { autoSuggest: true }, session: { captureSystem: true },
    autoTimer: null, autoAskedId: 0, autoPending: false, lines: [line],
    recs: [{ who: "them", talking: () => isTalking }],
  };
  class FakeDate extends Date { static now() { return now; } }
  const context = {
    state, LineUtil, Date: FakeDate,
    isInterviewSession: () => true,
    assist: () => suggestions.push(now),
    diag: (event, details) => events.push({ event, details, at: now }),
    setTimeout(fn, delay) { const item = { id: ++nextId, fn, delay, canceled: false }; timers.push(item); return item.id; },
    clearTimeout(id) { const item = timers.find((timer) => timer.id === id); if (item) item.canceled = true; },
  };
  const start = app.indexOf("const AUTO_SETTLE_MS = 1300;");
  const end = app.indexOf("\nasync function handleChunk", start);
  vm.runInNewContext(`${app.slice(start, end)}; globalThis.callMaybeAutoSuggest = maybeAutoSuggest;`, context);
  return {
    state, timers, suggestions, events,
    call: context.callMaybeAutoSuggest,
    activeTimers: () => timers.filter((timer) => !timer.canceled),
    async runNext() {
      const timer = timers.find((item) => !item.canceled);
      assert.ok(timer, "expected a scheduled timer");
      timer.canceled = true;
      now += timer.delay;
      timer.fn();
    },
  };
}

function multiTurnHarness() {
  let now = 0;
  let nextId = 0;
  let speakerActive = false;
  const timers = [];
  const suggestions = [];
  const events = [];
  const deferredAI = [];
  const runs = [];
  const state = {
    recording: true, settings: { autoSuggest: true }, session: { captureSystem: true },
    autoTimer: null, autoAskedId: 0, autoPending: false, aiBusy: false, rid: 0,
    lines: [], chat: [], recs: [{ who: "them", talking: () => speakerActive }],
  };
  class FakeDate extends Date { static now() { return now; } }
  const context = {
    state, LineUtil, Date: FakeDate, deltaHandlers: new Map(),
    isInterviewSession: () => true,
    $() { return { classList: { add() {} } }; },
    showInsights() {}, showAsked() {}, paintAnswer() {}, setAnswer() {}, setPhase() {}, onRateLimit() {}, toastOnce() {},
    diag: (event, details) => events.push({ event, details, at: now }),
    setTimeout(fn, delay) { const timer = { id: ++nextId, at: now + delay, fn, canceled: false }; timers.push(timer); return timer.id; },
    clearTimeout(id) { const timer = timers.find((item) => item.id === id); if (timer) timer.canceled = true; },
    assist() {
      const id = state.autoAskedId;
      suggestions.push({ id, at: now });
      let resolve;
      const promise = new Promise((done) => { resolve = done; });
      deferredAI.push({ resolve });
      runs.push(context.callRunAI(`question-${id}`, () => promise));
    },
  };
  const autoStart = app.indexOf("const AUTO_SETTLE_MS = 1300;");
  const autoEnd = app.indexOf("\nasync function handleChunk", autoStart);
  const aiStart = app.indexOf("async function runAI(title, fn");
  const aiEnd = app.indexOf("\nconst linesForAI", aiStart);
  vm.runInNewContext(`${app.slice(aiStart, aiEnd)}; ${app.slice(autoStart, autoEnd)}; globalThis.callRunAI = runAI; globalThis.callMaybeAutoSuggest = maybeAutoSuggest;`, context);
  return {
    state, timers, suggestions, events, deferredAI, runs,
    call: context.callMaybeAutoSuggest,
    activeTimers: () => timers.filter((item) => !item.canceled).sort((a, b) => a.at - b.at),
    setSpeakerActive(value) { speakerActive = value; },
    advance(ms) { now += ms; },
    async runNext() {
      const timer = this.activeTimers()[0];
      assert.ok(timer, "expected a scheduled event timer");
      timer.canceled = true;
      now = timer.at;
      timer.fn();
      await Promise.resolve();
      await Promise.resolve();
    },
    time: () => now,
  };
}

test("complete question schedules one automatic suggestion within 300 ms", async () => {
  const h = harness({ id: 4, who: "them", text: "What should we check first?" });
  h.call(h.state.lines[0]);
  assert.equal(h.activeTimers()[0].delay, 300);
  h.call(h.state.lines[0]);
  assert.equal(h.activeTimers().length, 1);
  assert.equal(h.activeTimers()[0].delay, 300);
  await h.runNext();
  assert.equal(h.suggestions.length, 1);
  assert.equal(h.events.filter((event) => event.event === "auto-suggest").length, 1);
  h.call(h.state.lines[0]);
  await h.runNext();
  assert.equal(h.suggestions.length, 1);
});

test("unfinished question keeps 1300 ms settling and waits while the speaker is active", async () => {
  const h = harness({ id: 5, who: "them", text: "And what would you check first" }, true);
  h.call(h.state.lines[0]);
  assert.equal(h.activeTimers()[0].delay, 1300);
  await h.runNext();
  assert.equal(h.suggestions.length, 0);
  assert.equal(h.events.filter((event) => event.event === "auto-suggest").length, 0);
  assert.equal(h.activeTimers()[0].delay, 1300);
});

test("multi-turn: a split question queues once behind busy AI and never answers its incomplete fragment", async () => {
  const h = multiTurnHarness();
  const first = { id: 1, who: "them", text: "What should we check first?" };
  h.state.lines.push(first);
  h.call(first);
  assert.equal(h.activeTimers()[0].at - h.time(), 300);
  await h.runNext();
  assert.deepEqual(h.suggestions.map((item) => item.id), [1]);
  assert.equal(h.events.filter((event) => event.event === "auto-suggest").length, 1);
  assert.ok(h.events[0].at <= 300);
  assert.equal(h.state.aiBusy, true);

  h.advance(200);
  h.setSpeakerActive(true);
  const partial = { id: 2, who: "them", text: "And what would you check first" };
  h.state.lines.push(partial);
  h.call(partial);
  assert.equal(h.activeTimers()[0].at - h.time(), 1300);
  h.advance(500);
  assert.deepEqual(h.suggestions.map((item) => item.id), [1], "no suggestion for the incomplete fragment");

  h.setSpeakerActive(false);
  const complete = { id: 3, who: "them", text: "on a store you have never seen before?" };
  h.state.lines.push(complete);
  h.call(complete);
  assert.equal(h.activeTimers()[0].at - h.time(), 300);
  await h.runNext();
  assert.equal(h.state.autoPending, true, "completed next question is queued while AI is busy");
  assert.deepEqual(h.suggestions.map((item) => item.id), [1]);

  h.deferredAI[0].resolve({ ok: true, text: "Check theme, apps, and checkout." });
  await h.runs[0];
  await h.runNext(); // deferred armAuto(3) scheduled by runAI completion
  assert.equal(h.activeTimers()[0].at - h.time(), 300);
  await h.runNext();
  assert.deepEqual(h.suggestions.map((item) => item.id), [1, 3]);
  assert.equal(h.events.filter((event) => event.event === "auto-suggest").length, 2);

  h.call(complete);
  await h.runNext();
  assert.deepEqual(h.suggestions.map((item) => item.id), [1, 3], "the completed question id is answered once");
  h.deferredAI[1].resolve({ ok: true, text: "A concise answer." });
  await h.runs[1];
});

test("settles finished requests quickly and waits for fragments", () => {
  for (const [text, delay] of [["Tell me about yourself.",450],["How do you handle rate limits",450],["Me conta sobre sua experiência.",450],["Walk me through the",1300]]) {
    const line = { id: 1, who: "them", text };
    const h = harness(line);
    h.call(line);
    assert.equal(h.activeTimers()[0].delay, delay);
  }
});
