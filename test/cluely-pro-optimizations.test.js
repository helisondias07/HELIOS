"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { EventEmitter } = require("node:events");
const LineUtil = require("../renderer/meeting/lineutil");
const { createConversationQueue, isConversationalFiller } = require("../renderer/meeting/conversation");
const { parseGuide } = require("../renderer/livecoding/guide");
const { createLiveCodingWindow } = require("../src/live-coding-window");

const read = (...parts) => fs.readFileSync(path.join(__dirname, "..", ...parts), "utf8");

function extractBetweenFunctions(source, name, nextName) {
  const start = source.indexOf(`function ${name}(`) >= 0
    ? source.indexOf(`function ${name}(`)
    : source.indexOf(`async function ${name}(`);
  assert.notEqual(start, -1, `${name} exists`);
  const functionStart = source.slice(start - 6, start) === "async " ? start - 6 : start;
  const end = source.indexOf(`\nfunction ${nextName}(`, start) >= 0
    ? source.indexOf(`\nfunction ${nextName}(`, start)
    : source.indexOf(`\nasync function ${nextName}(`, start);
  assert.ok(end > start, `${name} ends before ${nextName}`);
  return source.slice(functionStart, end).trim();
}

test("Cluely PRO: streaming cumulativo de legenda não duplica texto", async () => {
  const source = read("renderer", "meeting", "app.js");
  const updates = [];
  const state = {
    trBusy: false,
    pendingTr: [{ id: 5, text: "We deploy on Cloudflare Workers.", captionOnly: true }],
    discard: false,
    subtitleEnabled: true,
    subtitleLineId: 5,
    subtitleState: "waiting",
    subtitleText: "",
    translationRid: 0,
    translationInFlightId: 0,
    lines: [{ id: 5, who: "them", lang: "en", audioEndedAt: Date.now() - 30 }],
  };
  const deltaHandlers = new Map();
  const context = vm.createContext({
    state,
    deltaHandlers,
    Date,
    api: {
      translateBatch: async (_batch, _history, rid) => {
        // readSSE/readGeminiSSE enviam o texto acumulado completo em cada delta.
        deltaHandlers.get(rid)("1| Fazemos");
        deltaHandlers.get(rid)("1| Fazemos deploy no Cloudflare");
        return { ok: true, items: [{ id: 5, pt: "Fazemos deploy no Cloudflare Workers." }] };
      },
    },
    diag() {},
    setSubtitle: (text, status) => { updates.push({ text, status }); state.subtitleText = text; state.subtitleState = status; },
    renderLine() {},
    persistLinesNow() {},
    clearTimeout() {},
    setTimeout() {},
  });
  vm.runInContext(extractBetweenFunctions(source, "partialTranslation", "queueTranslate"), context);
  vm.runInContext(extractBetweenFunctions(source, "flushTranslate", "persistLinesNow"), context);
  await vm.runInContext("flushTranslate()", context);

  assert.equal(updates[0].text, "Fazemos");
  assert.equal(updates[1].text, "Fazemos deploy no Cloudflare");
  assert.equal(updates[2].text, "Fazemos deploy no Cloudflare Workers.");
});

test("Cluely PRO: tradução automática cobre outros idiomas além de inglês", () => {
  assert.equal(LineUtil.shouldTranslate({ who: "them", lang: "es", pt: "" }, "auto"), true);
  assert.equal(LineUtil.shouldTranslate({ who: "them", lang: "fr", pt: "" }, "auto"), true);
  assert.equal(LineUtil.shouldTranslate({ who: "them", lang: "pt", pt: "" }, "auto"), false);
  assert.equal(LineUtil.shouldTranslate({ who: "them", lang: "", pt: "" }, "auto"), false);
});

test("Cluely PRO: 'O que é isso?' reconhece termos modernos, siglas e gatilhos em português", () => {
  const source = read("renderer", "meeting", "app.js");
  const context = vm.createContext({});
  vm.runInContext(extractBetweenFunctions(source, "findTechnicalMention", "offerTechnicalMention"), context);

  assert.equal(vm.runInContext('findTechnicalMention("A gente usa Supabase no backend")', context), "Supabase");
  assert.equal(vm.runInContext('findTechnicalMention("Precisamos revisar o SLA desse cliente")', context), "SLA");
  assert.equal(vm.runInContext('findTechnicalMention("Estamos migrando para Next.js")', context), "Next.js");
  assert.equal(vm.runInContext('findTechnicalMention("Estamos integrando com Linear")', context), "Linear");
});

test("Cluely PRO: modo conversa filtra interjeições vazias e mantém perguntas reais", async () => {
  assert.equal(isConversationalFiller("beleza"), true);
  assert.equal(isConversationalFiller("aham."), true);
  assert.equal(isConversationalFiller("entendi"), true);
  assert.equal(isConversationalFiller("Como configuro o webhook do Stripe?"), false);

  const answered = [];
  const queue = createConversationQueue({
    filterFiller: true,
    respond: async (text) => { answered.push(text); },
  });
  queue.setEnabled(true);
  assert.equal(queue.enqueue("beleza"), false);
  assert.equal(queue.enqueue("show de bola"), false);
  assert.equal(queue.enqueue("Qual a diferença entre REST e GraphQL?"), true);
  await queue.whenIdle();
  assert.deepEqual(answered, ["Qual a diferença entre REST e GraphQL?"]);
});

test("Cluely PRO: parser de Live Coding e streaming na janelinha são resilientes", async () => {
  const looseGuide = [
    "Crie o endpoint de saúde:",
    "```js\napp.get('/health', (_req, res) => res.json({ ok: true }));\n```",
    "Registre o middleware:",
    "```js\napp.use(cors());\n```",
  ].join("\n\n");
  const steps = parseGuide(looseGuide);
  assert.equal(steps.length, 2);
  assert.match(steps[0].code, /\/health/);
  assert.match(steps[1].code, /cors/);

  class FakeWin extends EventEmitter {
    constructor() {
      super();
      this.visible = false;
      this.webContents = new EventEmitter();
      this.webContents.sent = [];
      this.webContents.send = (...args) => this.webContents.sent.push(args);
      this.loadFile = () => setImmediate(() => { this.webContents.emit("did-finish-load"); this.emit("ready-to-show"); });
    }
    isDestroyed() { return false; }
    isVisible() { return this.visible; }
    showInactive() { this.visible = true; }
    setContentProtection() {}
    setSkipTaskbar() {}
    setAlwaysOnTop() {}
    setVisibleOnAllWorkspaces() {}
  }

  let win;
  const ctrl = createLiveCodingWindow({
    BrowserWindow: class extends FakeWin { constructor() { super(); win = this; } },
    rendererPath: "renderer/livecoding/index.html",
    preloadPath: "src/preload-livecoding.cjs",
    getProtection: () => true,
  });
  ctrl.updateStream({ text: "### 1. Preparar no VS Code\n- Arquivo: app.js", streaming: true });
  await new Promise((r) => setImmediate(r));
  ctrl.updateStream({ text: "### 1. Preparar no VS Code\n- Arquivo: app.js\n\n### 2. Passo a passo\n- Passo 2.1: Exportar\n```js\nexport {};\n```", streaming: true });
  assert.equal(win.webContents.sent.at(-1)[1].streaming, true);
  assert.match(win.webContents.sent.at(-1)[1].text, /Passo 2\.1/);
});

test("Cluely PRO: ASR local vem ativado como reserva e desempacotado no build asar", () => {
  const pkg = JSON.parse(read("package.json"));
  const { createSettings } = require("../src/settings-store");
  const os = require("node:os");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "helios-asr-"));
  try {
    const s = createSettings(dir);
    assert.equal(s.get("localAsrFallback"), true);
    s.update({ localAsrFallback: false });
    assert.equal(createSettings(dir).get("localAsrFallback"), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  assert.ok(Array.isArray(pkg.build.asarUnpack) && pkg.build.asarUnpack.includes("src/local-transcriber.py"));
  assert.match(read("src", "meeting-host.js"), /transcribeLocal\(audio/);
});

test("Cluely PRO: EN e PT são estritamente respeitados em suggest e ask, com prioridade para tela atual", () => {
  const prompts = require("../src/meeting-prompts");
  const enSuggest = prompts.suggest([{ who: "them", text: "Tell me about your projects." }], { lang: "en", withScreen: true }).map((m) => m.content).join("\n");
  assert.match(enSuggest, /CRITICAL LANGUAGE RULE: The user explicitly selected ENGLISH/);
  assert.match(enSuggest, /PRIORIDADE: se houver uma pergunta ou instrução visível na tela agora/);
  assert.doesNotMatch(enSuggest, /Responda SEMPRE em português do Brasil/);

  const enAsk = prompts.ask([], "How should I answer this?", { lang: "en", withScreen: true }).map((m) => m.content).join("\n");
  assert.match(enAsk, /Answer strictly in natural, fluent English/);
  assert.doesNotMatch(enAsk, /Responda em português\./);

  const forcedEnAsk = prompts.ask([], "responda em inglês essa pergunta", { lang: "pt" }).map((m) => m.content).join("\n");
  assert.match(forcedEnAsk, /Answer strictly in natural, fluent English/);

  const ptAsk = prompts.ask([], "o que eu digo?", { lang: "pt" }).map((m) => m.content).join("\n");
  assert.match(ptAsk, /IDIOMA OBRIGATÓRIO: PORTUGUÊS DO BRASIL/);
  assert.match(ptAsk, /Responda em português\./);

  const app = read("renderer", "meeting", "app.js");
  assert.match(app, /await flushPendingSpeech\(1400\)/);
  assert.match(app, /rec\.flushNow = \(\) =>/);
});
