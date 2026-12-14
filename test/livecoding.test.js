"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const fs = require("node:fs");
const path = require("node:path");
const { createLiveCodingWindow, liveCodingBrowserOptions, normalizeOpacity } = require("../src/live-coding-window");
const { parseGuide } = require("../renderer/livecoding/guide");

const read = (...parts) => fs.readFileSync(path.join(__dirname, "..", ...parts), "utf8");

class FakeWindow extends EventEmitter {
  constructor(options) {
    super();
    this.options = options;
    this.calls = [];
    this.visible = false;
    this.destroyed = false;
    this.webContents = new EventEmitter();
    this.webContents.sent = [];
    this.webContents.send = (...args) => this.webContents.sent.push(args);
    this.loadFile = (file) => { this.loadedFile = file; setImmediate(() => { this.webContents.emit("did-finish-load"); this.emit("ready-to-show"); }); };
  }
  isDestroyed() { return this.destroyed; }
  isVisible() { return this.visible; }
  showInactive() { this.visible = true; this.calls.push(["showInactive"]); }
  hide() { this.visible = false; this.calls.push(["hide"]); }
  setContentProtection(value) { this.calls.push(["protection", value]); }
  setSkipTaskbar(value) { this.calls.push(["skip", value]); }
  setAlwaysOnTop(...args) { this.calls.push(["top", ...args]); }
  setVisibleOnAllWorkspaces(value) { this.calls.push(["workspaces", value]); }
  setIgnoreMouseEvents(...args) { this.calls.push(["ignore", ...args]); }
}

test("janela separada abre protegida, fica no topo e apresenta guia textual", async () => {
  let created;
  const controller = createLiveCodingWindow({
    BrowserWindow: class extends FakeWindow { constructor(options) { super(options); created = this; } },
    rendererPath: "renderer/livecoding/index.html",
    preloadPath: "src/preload-livecoding.cjs",
    getProtection: () => true,
  });
  assert.equal(liveCodingBrowserOptions("src/preload-livecoding.cjs").webPreferences.preload, "src/preload-livecoding.cjs");
  const result = controller.open("Guia de teste", 0.6);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(result.opacity, 0.6);
  assert.equal(created.options.width, 360);
  assert.equal(created.options.alwaysOnTop, true);
  assert.equal(created.options.transparent, true);
  assert.equal(created.options.webPreferences.contextIsolation, true);
  assert.deepEqual(created.calls.slice(0, 4), [
    ["protection", true], ["skip", true], ["top", true, "screen-saver"], ["workspaces", true],
  ]);
  assert.deepEqual(created.webContents.sent[0], ["livecoding:guide", { text: "Guia de teste", opacity: 0.6 }]);

  controller.open("Novo guia", 1.4);
  assert.deepEqual(created.webContents.sent.at(-1), ["livecoding:guide", { text: "Novo guia", opacity: 1 }]);
  assert.equal(controller.setOpacity(0.1), 0.3);
  assert.deepEqual(created.webContents.sent.at(-1), ["livecoding:opacity", 0.3]);
  assert.equal(normalizeOpacity("ruim"), 0.6);
  assert.equal(controller.toggleClickThrough(), true);
  assert.deepEqual(created.calls.at(-1), ["ignore", true, { forward: true }]);
  assert.equal(controller.hide(), true);
  assert.equal(created.visible, false);
  assert.deepEqual(created.calls.slice(-2), [["ignore", false], ["hide"]]);
});

test("parser divide preparação e micro-passos, sem executar código", () => {
  const guide = [
    "### 1. Preparar no VS Code\n- Pasta: app\n- Arquivo: src/app.js",
    "### 2. Passo a passo do que digitar\n- Passo 2.1: Criar função\n```js\nconst ready = true;\n```\n- Passo 2.2: Chamar função\n```js\nstart();\n```\nTempo: O(1)",
    "### 3. O que falar enquanto digita\n- No Passo 2.1: \"Vou preparar a função.\"\n- No Passo 2.2: \"Agora vou ligar o fluxo.\"",
  ].join("\n\n");
  const steps = parseGuide(guide);
  assert.deepEqual(steps.map((step) => step.number), ["Preparar", "2.1", "2.2"]);
  assert.equal(steps[1].code, "const ready = true;");
  assert.equal(steps[1].say, "Vou preparar a função.");
  assert.equal(steps[2].title, "Chamar função");
});

test("janela de live coding só renderiza texto e não injeta entradas", () => {
  const page = ["renderer/livecoding/index.html", "renderer/livecoding/app.js", "renderer/livecoding/guide.js"].map((name) => read(...name.split("/"))).join("\n");
  const preload = read("src", "preload-livecoding.cjs");
  const main = read("src", "main.js");
  assert.match(page, /textContent/);
  assert.doesNotMatch(page + preload + main, /robotjs|nut-js|SendInput|keybd_event|clipboard\.write|child_process|exec\(/i);
  assert.match(main, /"Alt\+PageUp": "codePrevious"/);
  assert.match(main, /"Alt\+PageDown": "codeNext"/);
  assert.match(main, /"CommandOrControl\+Alt\+H": "codeHide"/);
  assert.match(main, /"CommandOrControl\+Alt\+M": "codeClickThrough"/);
});
