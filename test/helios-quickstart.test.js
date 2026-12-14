"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const prompts = require("../src/meeting-prompts");
const { mockChat } = require("../src/meeting-mock");

function extractFunction(source, name) {
  let start = source.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `${name} exists`);
  if (source.slice(start - 6, start) === "async ") start -= 6;
  const open = source.indexOf("{", start);
  let depth = 0;
  for (let i = open; i < source.length; i += 1) {
    if (source[i] === "{") depth += 1;
    if (source[i] === "}") {
      depth -= 1;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  throw new Error(`Could not parse ${name}`);
}

test("Iniciar reunião usa um clique, fontes salvas, consentimento e não captura tela", async () => {
  const source = fs.readFileSync(path.join(__dirname, "../renderer/app.js"), "utf8");
  const button = { disabled: false, onclick: null };
  const elements = { btnNew: button, btnSettings: {}, btnTheme: { querySelector: () => ({ setAttribute() {} }) } };
  const calls = [];
  const state = { view: "home", settings: { captureMic: true, captureSystem: false, meetingLang: "pt", micDeviceId: "mic-synthetic" } };
  const helios = {
    setTheme() {}, onMeetingsChanged() {},
    async createMeeting(input) { calls.push(["create", input]); return { id: "synthetic-1" }; },
    async startMeeting(id) { calls.push(["start", id]); },
    async openMeeting(id) { calls.push(["open", id]); },
    async getMeeting(id) { calls.push(["get", id]); return { id }; },
  };
  const context = vm.createContext({
    state, helios, document: { documentElement: { getAttribute: () => "dark" } },
    localStorage: { setItem() {} }, $: (id) => elements[id], banner() {},
    refresh: async () => { calls.push(["refresh"]); },
  });
  vm.runInContext(extractFunction(source, "startQuickMeeting"), context);
  vm.runInContext(extractFunction(source, "bind"), context);
  vm.runInContext("bind()", context);
  await button.onclick();

  assert.deepEqual(calls.map(([name]) => name), ["create", "start", "open", "get", "refresh"]);
  assert.deepEqual(JSON.parse(JSON.stringify(calls[0][1])), {
    title: "Reunião rápida", objective: "", agenda: "", notes: "", mode: "meeting", playbook: "geral",
    lang: "pt", micDeviceId: "mic-synthetic", screenSourceId: "", captureMic: true,
    captureSystem: false, captureScreen: false, consented: true,
  });
  assert.equal(button.disabled, false);
  assert.equal(state.current.id, "synthetic-1");
});

test("Demonstração responde à sugestão, pesquisa e resumo no formato novo", () => {
  const lines = [
    { who: "them", text: "A conversão caiu doze por cento. Vamos revisar o funil na sexta." },
    { who: "me", text: "Eu verifico a origem do tráfego antes da reunião." },
  ];
  const response = (messages) => mockChat(messages);
  const suggest = response(prompts.suggest(lines));
  const research = response(prompts.researchTopic(lines, "funil de checkout"));
  const summary = response(prompts.summary(lines));
  assert.match(suggest, /## O que falar agora[\s\S]*## Próximo passo/);
  assert.doesNotMatch(suggest, /Dados reais pesquisados/);
  assert.match(research, /O que é:[\s\S]*Por que importa aqui:[\s\S]*Próximo passo:/);
  assert.match(summary, /## Fatos[\s\S]*## Decisões[\s\S]*## Pendências[\s\S]*## Próximos passos/);
});

test("botão Resumo chama o endpoint estruturado mesmo depois de outra resposta", async () => {
  const source = fs.readFileSync(path.join(__dirname, "../renderer/meeting/app.js"), "utf8");
  const binding = source.match(/^\s*\$\("chipInsights"\)\.onclick = .*;$/m);
  assert.ok(binding, "Resumo has a click handler");
  const transcript = [{ who: "them", text: "Vamos revisar o funil na sexta." }];
  const calls = [];
  const button = { onclick: null };
  const context = vm.createContext({
    $: () => button,
    linesForAI: () => transcript,
    runAI: (title, request) => { calls.push([title]); return request(7); },
    api: { summary: async (lines, rid) => { calls.push(["summary", lines, rid]); return { ok: true }; } },
  });
  vm.runInContext(extractFunction(source, "runRecap"), context);
  vm.runInContext(binding[0], context);
  await button.onclick();
  assert.equal(calls[0][0], "Recap");
  assert.deepEqual(calls[1], ["summary", transcript, 7]);
});
