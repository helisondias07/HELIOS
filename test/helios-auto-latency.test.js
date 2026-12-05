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
