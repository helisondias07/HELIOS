"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const lineUtil = require("../renderer/meeting/lineutil");
const prompts = require("../src/meeting-prompts");
const { createMeetingsStore } = require("../server/meetings-store");
const { createSettings } = require("../src/settings-store");
const { createVault } = require("../src/vault-store");
const { registerMeeting } = require("../src/meeting-host");

const read = (...parts) => fs.readFileSync(path.join(__dirname, "..", ...parts), "utf8");

const rendererSource = () => read("renderer", "meeting", "app.js");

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
