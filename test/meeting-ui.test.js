"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { applyMeetingProtection, applyWindowProtection, applyProtectionToWindows, meetingBrowserOptions, closeMeetingWindow, mainBrowserOptions } = require("../src/meeting-window");
const { createSettings } = require("../src/settings-store");
const { suggest, ask, researchTopic, summary } = require("../src/meeting-prompts");
const { voiceScreenPlan, tooSmall, MIN_AUDIO_BYTES } = require("../src/meeting-host");
const { cleanHallucination } = require("../src/providers");

const read = (...parts) => fs.readFileSync(path.join(__dirname, "..", ...parts), "utf8");

test("a pílula fica fora da captura e da barra de tarefas", () => {
  const calls = [];
  const win = {
    setContentProtection(value) { calls.push(["protect", value]); },
    setSkipTaskbar(value) { calls.push(["skip", value]); },
    setAlwaysOnTop(value, level) { calls.push(["top", value, level]); },
    setVisibleOnAllWorkspaces(value) { calls.push(["spaces", value]); },
  };
  const on = applyMeetingProtection(win, true);
  assert.equal(on.contentProtection, true);
  assert.equal(on.skipTaskbar, true);
  assert.equal(calls[2][2], "screen-saver");
  const pill = meetingBrowserOptions();
  assert.equal(pill.skipTaskbar, false);
  assert.equal(pill.alwaysOnTop, true);
  const main = mainBrowserOptions();
  assert.equal(main.title, "HELIOS");
  const off = applyMeetingProtection(win, false);
  assert.equal(off.contentProtection, false);
  assert.equal(off.skipTaskbar, false);
  assert.deepEqual(calls.slice(-4, -2), [["protect", false], ["skip", false]]);
  assert.equal(main.skipTaskbar, false);
});

test("a proteção de captura alterna taskbar e aplica-se a todas as janelas abertas", () => {
  const makeWindow = () => {
    const calls = [];
    return { calls, setContentProtection: (value) => calls.push(["protect", value]), setSkipTaskbar: (value) => calls.push(["skip", value]) };
  };
  const main = makeWindow();
  const meeting = makeWindow();
  const popup = makeWindow();

  assert.deepEqual(applyProtectionToWindows([main, meeting, popup], true), [
    { contentProtection: true, skipTaskbar: true },
    { contentProtection: true, skipTaskbar: true },
    { contentProtection: true, skipTaskbar: true },
  ]);
  assert.deepEqual([main, meeting, popup].map((win) => win.calls), [
    [["protect", true], ["skip", true]],
    [["protect", true], ["skip", true]],
    [["protect", true], ["skip", true]],
  ]);
  applyProtectionToWindows([main, meeting, popup], false);
  assert.deepEqual([main, meeting, popup].map((win) => win.calls.slice(-2)), [
    [["protect", false], ["skip", false]],
    [["protect", false], ["skip", false]],
    [["protect", false], ["skip", false]],
  ]);
  assert.deepEqual(applyWindowProtection(null, false), { contentProtection: false, skipTaskbar: false });
});

test("fechar avisa a página para parar a captura e esconde a janela", () => {
  const calls = [];
  const win = {
    webContents: { send: (...args) => calls.push(["send", ...args]), isDestroyed: () => false },
    setIgnoreMouseEvents: (...args) => calls.push(["ignore", ...args]),
    hide: () => calls.push(["hide"]),
    isDestroyed: () => false,
    _heliosClickThrough: true,
  };
  assert.equal(closeMeetingWindow(win), true);
  assert.equal(win._heliosClickThrough, false);
  assert.deepEqual(calls[0], ["ignore", false]);
  assert.deepEqual(calls[1], ["send", "meeting:stop", { stop: true, clickThrough: false }]);
  assert.deepEqual(calls[2], ["hide"]);
});

test("overlay encerra captura no X e no stop da janela", () => {
  const html = read("renderer", "meeting", "index.html");
  const app = read("renderer", "meeting", "app.js");
  const preload = read("src", "preload-meeting.cjs");
  const main = read("src", "main.js");
  assert.match(html, /id="btnHide"/);
  assert.match(html, /id="btnEnd"/);
  assert.match(html, /id="phase"/);
  assert.match(app, /btnHide"\)\.onclick = \(\) => \{ stopSession\(\); api\.hide\(\); \}/);
  assert.match(app, /function stopCapture/);
  assert.match(app, /getTracks\(\)\.forEach\(\(t\) => t\.stop\(\)\)/);
  assert.match(app, /deltaHandlers\.clear/);
  assert.match(app, /api\.onMeetingStop/);
  assert.doesNotMatch(app, /e\.altKey/);
  assert.match(main, /const SESSION_HOTKEYS = \{ "CommandOrControl\+Shift\+Y": "assist" \};/);
  assert.match(app, /if \(n === "assist" && state.recording\) \$\("chipSay"\)\.click\(\)/);
  assert.match(preload, /onMeetingStop/);
  assert.match(main, /closeMeetingNow\(\)/);
  assert.match(html, /id="modeSeg"/);
  assert.match(html, /id="langSeg"/);
  assert.match(html, /id="protBadge"/);
  assert.doesNotMatch(app, /vagas|ditado|candidatura/i);
});

test("janela principal é só reunião: preparação, histórico e ajustes", () => {
  const html = read("renderer", "index.html");
  const app = read("renderer", "app.js");
  const main = read("src", "main.js");
  const host = read("src", "meeting-host.js");
  const mainPreload = read("src", "preload-main.cjs");
  assert.match(html, /Assistente de reuniões/);
  assert.match(html, /Iniciar reunião/);
  assert.match(app, /Avisei as outras pessoas/);
  assert.match(app, /async function startQuickMeeting/);
  assert.match(app, /consented: true/);
  assert.match(app, /captureScreen: false/);
  assert.match(app, /Personalizar antes/);
  assert.match(app, /id="sContentProtection"/);
  assert.match(app, /hideFromScreenSharing: \$\("sContentProtection"\)\.checked/);
  assert.match(app, /sContentProtection"\)\.onchange = async/);
  assert.match(main, /applyMeetingProtection\(meetingWindow, settings\.get\("contentProtection"\) !== false\)/);
  assert.match(main, /browser-window-created/);
  assert.match(main, /settings\.get\("contentProtection"\) !== false/);
  assert.match(fs.readFileSync(path.join(__dirname, "..", "renderer", "meeting", "style.css"), "utf8"), /\.ib\.prot[^\n]*font-size: 14px/);
  assert.match(main, /process\.env\.HELIOS_MOCK === "1" && process\.env\.HELIOS_TEST_HOME/);
  assert.match(main, /app\.setPath\("documents", path\.join\(isolatedTestHome, "Documents"\)\)/);
  assert.match(main, /importKeyFile\(path\.join\(isolatedTestHome \|\| app\.getPath\("home"\), "\.helios-keys\.json"\), vault\)/);
  assert.match(main, /loadEnvFileUnlessMock\(process\.env/);
  assert.match(main, /if \(!allowEnvKeyImport\(process\.env\)\)/);
  assert.match(host, /applyScreenProtection\(next\.hideFromScreenSharing\)/);
  assert.match(mainPreload, /setSettings/);
  assert.match(app, /avisou os participantes/i);
  assert.match(app, /Contexto de tela desta reunião/);
  assert.doesNotMatch(html + app + mainPreload, /vagas|ditado|candidatura|caixa de entrada|Montar time/i);
  assert.doesNotMatch(mainPreload, /vagas:/);
});

test("prompts de reunião não tratam a tela como prova", () => {
  const sug = suggest([{ who: "them", text: "Can you walk me through the header?" }], { withScreen: true }).map((m) => m.content).join("\n");
  const asked = ask([{ who: "them", text: "ok" }], "o que eu digo?", { withScreen: true }).map((m) => m.content).join("\n");
  assert.match(sug + asked, /Não trate a tela como prova/);
  assert.doesNotMatch(sug + asked, /Ada questão|verdadeiro, verdadeiro, falso/i);
  assert.match(sug, /Sugestão/);
  assert.match(asked, /Não invente/);
});

test("respostas rápidas, pesquisa e resumo têm estrutura curta e clara", () => {
  const sug = suggest([{ who: "them", text: "A conversão caiu doze por cento. O que você checaria?" }]).map((m) => m.content).join("\n");
  const research = researchTopic([], "funil de checkout").map((m) => m.content).join("\n");
  const recap = summary([{ who: "them", text: "Vamos revisar o funil na sexta." }]).map((m) => m.content).join("\n");
  assert.match(sug, /até 2 frases curtas/);
  assert.match(sug, /não desvie para código/);
  assert.doesNotMatch(sug, /Dados reais pesquisados/);
  assert.match(research, /Por que importa aqui/);
  assert.match(recap, /## Fatos[\s\S]*## Decisões[\s\S]*## Pendências[\s\S]*## Próximos passos/);
});

test("tela só captura quando a sessão ligou o contexto", () => {
  assert.deepEqual(voiceScreenPlan({ captureScreen: false, hasGemini: true }), { capture: false, image: null, warn: "Contexto de tela desligado para esta reunião." });
  assert.equal(voiceScreenPlan({ captureScreen: true, hasGemini: true }).capture, true);
  assert.equal(voiceScreenPlan({ captureScreen: true, mockMode: true, hasGemini: false }).image, "mock");
  assert.equal(tooSmall(Buffer.alloc(10)), true);
  assert.equal(MIN_AUDIO_BYTES, 2000);
});

test("configurações recusam valores inválidos e não gravem chaves no JSON", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "helios-set-"));
  const settings = createSettings(root);
  settings.update({ opacity: 9, liveCodingOpacity: 4, provider: "outro", meetingLang: "fr", chunkSeconds: 1, myContext: "x".repeat(5000), captureScreen: true });
  assert.equal(settings.get("opacity"), 1);
  assert.equal(settings.get("liveCodingOpacity"), 1);
  assert.equal(settings.get("provider"), "groq");
  assert.equal(settings.get("meetingLang"), "auto");
  assert.equal(settings.get("chunkSeconds"), 3);
  assert.equal(settings.get("captureScreen"), true);
  assert.equal(settings.get("myContext").length, 4000);
  settings.update({ liveCodingOpacity: 0.2 });
  assert.equal(settings.get("liveCodingOpacity"), 0.3);
  const disk = JSON.parse(fs.readFileSync(settings.file, "utf8"));
  assert.equal(disk.groq, undefined);
  assert.equal(disk.gemini, undefined);
});

test("ocultar do compartilhamento vem ligado por padrão e persiste ligado/desligado", (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "helios-screen-protection-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const first = createSettings(root);
  assert.equal(first.get("hideFromScreenSharing"), true);
  assert.equal(first.publicView().hideFromScreenSharing, true);

  first.update({ hideFromScreenSharing: false });
  assert.equal(first.get("hideFromScreenSharing"), false);
  assert.equal(createSettings(root).get("hideFromScreenSharing"), false);

  const second = createSettings(root);
  second.update({ hideFromScreenSharing: true });
  assert.equal(createSettings(root).get("hideFromScreenSharing"), true);
});

test("contentProtection é o setting canônico e migra o valor salvo anteriormente", (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "helios-content-protection-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const fresh = createSettings(root);
  assert.equal(fresh.get("contentProtection"), true);
  assert.equal(fresh.get("hideFromScreenSharing"), true);

  fs.writeFileSync(fresh.file, JSON.stringify({ hideFromScreenSharing: false }));
  const migrated = createSettings(root);
  assert.equal(migrated.get("contentProtection"), false);
  assert.equal(migrated.get("hideFromScreenSharing"), false);

  migrated.update({ contentProtection: true });
  assert.equal(createSettings(root).get("hideFromScreenSharing"), true);
  migrated.update({ hideFromScreenSharing: false });
  assert.equal(createSettings(root).get("contentProtection"), false);
});

test("transcrição descarta alucinação típica de silêncio", () => {
  assert.equal(cleanHallucination("Thanks for watching."), "");
  assert.equal(cleanHallucination("vamos revisar o botão"), "vamos revisar o botão");
});

test("código e docs não reintroduzem fluxos genéricos", () => {
  const files = [
    "src/main.js", "server/index.js", "README.md", "renderer/app.js", "renderer/meeting/app.js",
  ].map((f) => read(f)).join("\n");
  assert.doesNotMatch(files, /createJobs|registerJobs|helios_enviar_mensagem|agent-vagas/);
  assert.match(read("README.md"), /assistente de reuniões/i);
});
