"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const lineUtil = require("../renderer/meeting/lineutil");
const prompts = require("../src/meeting-prompts");
const { createMeetingsStore } = require("../server/meetings-store");
const { createSettings } = require("../src/settings-store");
const { createVault } = require("../src/vault-store");
const { registerMeeting } = require("../src/meeting-host");

const read = (...parts) => fs.readFileSync(path.join(__dirname, "..", ...parts), "utf8");

const rendererSource = () => read("renderer", "meeting", "app.js");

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

test("F3: follow-up pede três perguntas curtas, ligadas à transcrição e sem inventar temas", () => {
  const transcript = [{ who: "them", text: "We use Kafka for event processing." }];
  const messages = prompts.followups(transcript).map((message) => message.content).join("\n");

  assert.match(messages, /exatamente 3 perguntas curtas e naturais/);
  assert.match(messages, /decisões, detalhes ou próximos passos ainda não esclarecidos/);
  assert.match(messages, /nem proponha assuntos novos/);
  assert.match(messages, /Kafka/);
  assert.match(messages, /Ainda não há contexto suficiente/);
});

test("F3: recap sob demanda cobre fatos, decisões, pendências e próximos passos sem preencher lacunas", () => {
  const messages = prompts.summary([
    { who: "them", text: "We will keep Kafka for the current release." },
    { who: "me", text: "I will confirm the migration date." },
  ]).map((message) => message.content).join("\n");

  assert.match(messages, /Resumo curto e escaneável/);
  assert.match(messages, /## Fatos[\s\S]*## Decisões[\s\S]*## Pendências[\s\S]*## Próximos passos/);
  assert.match(messages, /Use apenas o que foi dito; não complete lacunas/);
  assert.match(messages, /responsável apenas se mencionados/);
});

test("F3: ações de pesquisa e follow-up já expõem os canais de IPC usados pela UI", () => {
  const host = read("src", "meeting-host.js");
  const preload = read("src", "preload-meeting.cjs");

  assert.match(host, /ipcMain\.handle\("ai:research"/);
  assert.match(host, /prompts\.researchTopic\(lines, topic/);
  assert.match(host, /ipcMain\.handle\("ai:followups"/);
  assert.match(host, /prompts\.followups\(lines/);
  assert.match(preload, /research: \(lines, topic, rid\) => ipcRenderer\.invoke\("ai:research"/);
  assert.match(preload, /followups: \(lines, rid\) => ipcRenderer\.invoke\("ai:followups"/);
});

test("F3: modo demonstração devolve três follow-ups e pesquisa um termo citado", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "helios-f2-f3-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const meetings = createMeetingsStore(dir);
  const settings = createSettings(dir);
  const vault = await createVault({
    dir,
    safeStorage: {
      isEncryptionAvailable: () => true,
      encryptString: (value) => Buffer.from(value, "utf8"),
      decryptString: (value) => Buffer.from(value).toString("utf8"),
    },
  });
  const handlers = new Map();
  const deltas = [];
  const meetingWindow = {
    isDestroyed: () => false,
    webContents: { send: (...args) => deltas.push(args) },
  };
  registerMeeting({
    getWin: () => meetingWindow,
    getMain: () => null,
    closeMeeting: () => {},
    settings,
    vault,
    meetings,
    quit: () => {},
    mock: true,
    electron: {
      ipcMain: { handle: (channel, handler) => handlers.set(channel, handler), on: () => {} },
      shell: { openExternal: async () => {}, openPath: async () => "" },
      desktopCapturer: { getSources: async () => [] },
      screen: {
        getPrimaryDisplay: () => ({ size: { width: 1920, height: 1080 }, scaleFactor: 1 }),
        getDisplayMatching: () => ({ workArea: { height: 1000 } }),
      },
      dialog: { showSaveDialog: async () => ({ canceled: true }) },
      clipboard: { readText: () => "" },
      app: { getPath: () => dir },
    },
  });

  const lines = [{ id: 1, who: "them", text: "We use Kafka for that." }];
  const followup = await handlers.get("ai:followups")(null, lines, 1);
  const research = await handlers.get("ai:research")(null, lines, "Kafka", 2);
  const translation = await handlers.get("ai:translateBatch")(
    null,
    [{ id: 7, text: "Thanks for joining. Let's lock the scope for this week." }],
    [],
    3
  );

  assert.equal(followup.ok, true);
  assert.equal((followup.text.match(/^- /gm) || []).length, 3);
  assert.equal(research.ok, true);
  assert.match(research.text, /O que é:/);
  assert.match(research.text, /Por que importa aqui:/);
  assert.equal(translation.ok, true);
  assert.equal(translation.items[0].id, 7);
  assert.ok(deltas.some(([channel, rid, text]) => channel === "ai:delta" && rid === 3 && /^1\| /.test(text)));
});

test("F2: tradução em streaming mantém o formato incremental por linha", () => {
  const messages = prompts.translateBatch([{ id: 7, text: "We use Kafka for that." }]);
  const prompt = messages.map((message) => message.content).join("\n");

  assert.match(prompt, /<número>\| <tradução>/);
  assert.deepEqual(prompts.parseBatch("1| Usamos Kafka para isso.", [{ id: 7, text: "We use Kafka for that." }]), [
    { id: 7, pt: "Usamos Kafka para isso." },
  ]);
  assert.equal(lineUtil.shouldTranslate({ who: "them", lang: "en", pt: "" }, "auto"), true);
  assert.equal(lineUtil.shouldTranslate({ who: "them", lang: "pt", pt: "" }, "auto"), false);
  assert.equal(lineUtil.shouldTranslate({ who: "me", lang: "en", pt: "" }, "auto"), false);
});

test("F2: UI supports opt-in remote captions with streaming and measured first-word latency", () => {
  const html = read("renderer", "meeting", "index.html");
  const source = rendererSource();
  assert.match(html, /id="chipSubtitle"[^>]*aria-pressed="false"/);
  assert.match(html, /id="subtitleBox"[^>]*aria-live="polite"/);
  assert.match(source, /line\.who === "them" && line\.lang === "en" && !line\.pt/);
  assert.match(source, /if \(!text \|\| !target \|\| target\.who !== "them"/);
  assert.match(source, /setSubtitle\(text, "streaming", target\.id\)/);
  assert.match(source, /enqueueChunk\(blob, who, false, Date\.now\(\)\)/);
  assert.match(source, /latencyMs: Math\.max\(0, firstWordAt - endedAt\)/);
  assert.match(source, /captionOnly/);
});

test("F2: live caption updates first translated word and measures from captured audio end", async () => {
  const source = rendererSource();
  const updates = [];
  const diagnostics = [];
  const now = Date.now();
  const state = {
    trBusy: false, pendingTr: [{ id: 9, text: "We use Kafka for that.", captionOnly: true }], discard: false,
    subtitleEnabled: true, subtitleLineId: 9, subtitleState: "waiting", subtitleText: "", translationRid: 0,
    translationInFlightId: 0, lines: [{ id: 9, who: "them", lang: "en", audioEndedAt: now - 40 }],
  };
  const deltaHandlers = new Map();
  const context = vm.createContext({
    state, deltaHandlers, Date,
    api: { translateBatch: async (_batch, _history, rid) => {
      assert.ok(rid < 0);
      deltaHandlers.get(rid)("1| A equipe usa ");
      return { ok: true, items: [{ id: 9, pt: "A equipe usa Kafka para isso." }] };
    } },
    diag: (...args) => diagnostics.push(args),
    setSubtitle: (text, status, id) => { updates.push({ text, status, id }); state.subtitleText = text; state.subtitleState = status; },
    renderLine() {}, persistLinesNow() {}, clearTimeout() {}, setTimeout() {},
  });
  vm.runInContext(extractBetweenFunctions(source, "partialTranslation", "queueTranslate"), context);
  vm.runInContext(extractBetweenFunctions(source, "flushTranslate", "persistLinesNow"), context);
  await vm.runInContext("flushTranslate()", context);

  assert.deepEqual(updates.map(({ status }) => status), ["streaming", "complete"]);
  assert.equal(updates[0].text, "A equipe usa ");
  assert.equal(updates[1].text, "A equipe usa Kafka para isso.");
  assert.equal(diagnostics[0][0], "caption-first-word");
  assert.ok(diagnostics[0][1].latencyMs >= 40);
  assert.equal(state.lines[0].pt, undefined, "caption-only text is not written into the transcript");
});

test("F3: UI offers remote technical terms, wires research and exposes follow-up/recap shortcuts", () => {
  const html = read("renderer", "meeting", "index.html");
  const source = rendererSource();
  assert.match(html, /Alt\+F gera follow-ups, Alt\+R abre o recap/);
  assert.match(html, /id="termOffer"/);
  assert.match(source, /if \(!line \|\| line\.who !== "them"\) return/);
  assert.match(source, /api\.research\(linesForAI\(\), term, rid\)/);
  assert.match(source, /\$\("chipFollowup"\)\.onclick = \(\) => runFollowups\(\)/);
  assert.match(source, /\$\("chipInsights"\)\.onclick = \(\) => runRecap\(\)/);
  assert.match(source, /e\.altKey && !typing && \(e\.key === "f" \|\| e\.key === "F"\)/);
  assert.match(source, /e\.altKey && !typing && \(e\.key === "r" \|\| e\.key === "R"\)/);
});

test("F3: only remote technical terms expose the research action", async () => {
  const source = rendererSource();
  const state = { termOffer: "" };
  const button = { classList: { remove() {}, add() {} } };
  const label = { textContent: "" };
  const calls = [];
  const context = vm.createContext({
    state,
    $: (id) => id === "termOfferText" ? label : button,
    linesForAI: () => [{ who: "them", text: "We use Kafka for that." }],
    runAI: (title, request) => { calls.push(title); return request(13); },
    api: { research: (lines, term, rid) => { calls.push([lines, term, rid]); return { ok: true }; } },
  });
  vm.runInContext(extractBetweenFunctions(source, "findTechnicalMention", "offerTechnicalMention"), context);
  vm.runInContext(extractBetweenFunctions(source, "offerTechnicalMention", "researchMention"), context);
  vm.runInContext(extractBetweenFunctions(source, "researchMention", "runLiveCode"), context);
  vm.runInContext('offerTechnicalMention({who:"me",text:"We use Kafka."})', context);
  assert.equal(state.termOffer, "");
  vm.runInContext('offerTechnicalMention({who:"them",text:"We use Kafka for that."})', context);
  assert.equal(state.termOffer, "Kafka");
  assert.equal(label.textContent, "Kafka");
  await vm.runInContext("researchMention()", context);
  assert.equal(state.termOffer, "");
  assert.equal(calls[0], "O que é isso?");
  assert.deepEqual(calls[1].slice(1), ["Kafka", 13]);
});
