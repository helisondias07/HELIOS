"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const { runChild } = require("../src/local-transcriber");

test("runChild pipes audio data without writing it to disk", async () => {
  const input = Buffer.from([0, 1, 2, 3, 255]);
  const output = await runChild(process.execPath, ["-e", "process.stdin.pipe(process.stdout)"], { input });
  assert.deepEqual(output, input);
});

test("runChild abort terminates the child and reports cancellation", async () => {
  const controller = new AbortController();
  const pending = runChild(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { signal: controller.signal });
  controller.abort();
  await assert.rejects(pending, (error) => error.cancelled === true);
});

test("Python helper is offline-only and refuses to fetch model weights", () => {
  const helper = fs.readFileSync(path.join(__dirname, "..", "src", "local-transcriber.py"), "utf8");
  const adapter = fs.readFileSync(path.join(__dirname, "..", "src", "local-transcriber.js"), "utf8");
  assert.match(helper, /local_files_only=True/);
  assert.match(adapter, /HF_HUB_OFFLINE: "1"/);
  assert.match(adapter, /TRANSFORMERS_OFFLINE: "1"/);
});
