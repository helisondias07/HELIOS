"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

class Element {
  constructor(tagName = "div", registry) {
    this.tagName = tagName.toUpperCase();
    this.registry = registry;
    this.children = [];
    this.className = "";
    this.textContent = "";
    this.innerHTML = "";
    this.classList = {
      values: new Set(),
      add: (name) => this.classList.values.add(name),
      remove: (name) => this.classList.values.delete(name),
      contains: (name) => this.classList.values.has(name),
    };
  }

  set innerHTML(value) {
    this._innerHTML = value;
    this.children = [];
    if (this.tagName === "MAIN") {
      for (const [, id] of value.matchAll(/\bid="([^"]+)"/g)) {
        const child = new Element(id === "dDel" || id.startsWith("w") ? "button" : "div", this.registry);
        child.id = id;
        this.registry?.set(id, child);
        this.children.push(child);
      }
      if (value.includes('<pre class="tr">')) {
        this.transcript = new Element("pre", this.registry);
        this.transcript.className = "tr";
      } else this.transcript = null;
    }
  }

  get innerHTML() { return this._innerHTML; }
  set id(value) {
    this._id = value;
    this.registry?.set(value, this);
  }
  get id() { return this._id; }
  appendChild(child) { this.children.push(child); return child; }
  replaceChildren(...children) { this.children = children; }
  querySelector(selector) { return selector === "pre.tr" ? this.transcript || null : null; }
  querySelectorAll() { return []; }
  scrollIntoView(options) { this.scrollOptions = options; }
}

function loadRenderer() {
  const sourcePath = path.join(__dirname, "..", "renderer", "app.js");
  const source = fs.readFileSync(sourcePath, "utf8").replace(/\r\n/g, "\n").replace(/\n\(async \(\) => \{\n {2}bind\(\);[\s\S]*?\n\}\)\(\);\s*$/, "");
  const elements = new Map();
  const makeElement = (id) => {
    if (!elements.has(id)) elements.set(id, new Element(id === "view" ? "main" : "div", elements));
    return elements.get(id);
  };
  const document = {
    getElementById: (id) => elements.get(id) || null,
    createElement: (tag) => new Element(tag, elements),
    querySelectorAll: () => [],
  };
  const loaded = [];
  const helios = { getMeeting: async (id) => { loaded.push(id); return meetings[id]; } };
  const meetings = {
    anchored: { id: "anchored", title: "Reunião fictícia A", status: "ended", lines: [{ id: 21, who: "them", text: "Fala alvo" }] },
    unanchored: { id: "unanchored", title: "Reunião fictícia B", status: "ended", lines: [{ id: 22, who: "them", text: "Primeira fala" }] },
  };
  const window = { scrollY: 640, scrollTo(x, y) { this.scrollY = typeof x === "object" ? x.top : y; } };
  const context = vm.createContext({
    document,
    helios,
    window,
    setTimeout: () => 1,
    clearTimeout: () => {},
    console,
  });
  vm.runInContext(`${source}\nglobalThis.__renderer = { state, renderHistorySearch };`, context, { filename: sourcePath });
  makeElement("historySearchResults");
  makeElement("list");
  makeElement("view");
  return { renderer: context.__renderer, elements, loaded, window, meetings };
}

async function clickResult(result) {
  const harness = loadRenderer();
  const { renderer, elements, loaded, window, meetings } = harness;
  renderer.state.historySearchResults = [result];
  renderer.renderHistorySearch("fictícia");
  const button = elements.get("historySearchResults").children[0];
  assert.equal(button.tagName, "BUTTON");
  await button.onclick();
  return { renderer, elements, loaded, window, meetings };
}

test("clique em resultado com âncora abre a reunião, rola e destaca a fala", async () => {
  const { renderer, elements, loaded } = await clickResult({ meetingId: "anchored", lineId: 21, snippet: "fala alvo" });
  const target = elements.get("view").transcript.children[0];
  assert.deepEqual(loaded, ["anchored"]);
  assert.equal(renderer.state.view, "detail");
  assert.equal(renderer.state.current.title, "Reunião fictícia A");
  assert.equal(target.id, "transcript-line-21");
  assert.equal(target.classList.contains("search-target"), true);
  assert.equal(target.scrollOptions.block, "center");
  assert.equal(target.scrollOptions.behavior, "smooth");
});

test("clique em resultado sem âncora abre o detalhe no topo sem destacar fala", async () => {
  const { renderer, elements, loaded, window } = await clickResult({ meetingId: "unanchored", source: "minutes", snippet: "ata fictícia" });
  const target = elements.get("view").transcript.children[0];
  assert.deepEqual(loaded, ["unanchored"]);
  assert.equal(renderer.state.view, "detail");
  assert.equal(renderer.state.current.title, "Reunião fictícia B");
  assert.equal(window.scrollY, 0);
  assert.equal(target.classList.contains("search-target"), false);
  assert.equal(target.scrollOptions, undefined);
});
