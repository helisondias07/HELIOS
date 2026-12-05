"use strict";
// Fluxo real de entrevista multi-turno: toda fala nova da recrutadora, depois de qualquer pausa, vira linha e sugestão.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const L = require("../renderer/meeting/lineutil.js");

const APP = fs.readFileSync(path.join(__dirname, "..", "renderer", "meeting", "app.js"), "utf8");

test("pergunta parecida da mesma pessoa NÃO é descartada como duplicata", () => {
  const prev = ["Hi Helison, can you hear me okay?", "Can you tell me about yourself?"];
  assert.equal(L.isRepeat(prev, "Can you tell me about your Shopify experience?"), false);
  assert.equal(L.isRepeat(prev, "Can you tell me about your experience with e-commerce maintenance?"), false);
  assert.equal(L.isRepeat(["What is your availability during the week?"], "What is your availability to start?"), false);
});

test("bloco reenviado (mesma fala) continua deduplicado", () => {
  assert.equal(L.isRepeat(["What is your availability during the week?"], "What is your availability during the week"), true);
  assert.equal(L.isRepeat(["How are you today?"], "How are you today?"), true);
});

test("eco do alto-falante no microfone continua deduplicado (outra fonte)", () => {
  assert.equal(L.isDuplicate(["Can you tell me about your experience with Shopify?"], "tell me about your experience with Shopify"), true);
});

test("detecta pergunta da recrutadora (EN/PT, inclusive em 2 blocos) e ignora resposta/ruído", () => {
  for (const q of [
    "Hi Helison, can you hear me okay?",
    "Great. So, to start, can you tell me a little bit about yourself?",
    "about your experience with Shopify?",
    "Tell me about a time you had to fix a critical problem on a live store.",
    "What is your availability during the week",
    "Me conta, você já trabalhou com alguma loja de cosméticos?",
    "Qual a sua disponibilidade de horário",
  ]) assert.equal(L.looksLikeQuestion(q), true, q);
  for (const a of ["I worked at Wake for three years.", "Okay, thank you.", "uh hmm", "", "Sure."]) {
    assert.equal(L.looksLikeQuestion(a), false, a);
  }
});

test("app: toda linha nova passa pela sugestão automática da entrevista (com espera da frase fechar)", () => {
  assert.match(APP, /maybeAutoSuggest\(line\);/);
  assert.match(APP, /function maybeAutoSuggest\(line\)[\s\S]*isInterviewSession\(\)/);
  assert.match(APP, /AUTO_SETTLE_MS = \d{3,4}/);
  // sugestão em andamento não engole a pergunta seguinte: fica pendente e roda ao terminar
  assert.match(APP, /state\.autoPending = true/);
  assert.match(APP, /if \(state\.autoPending\)/);
  // Alt+S manual marca a pergunta como já atendida (sem resposta duplicada)
  assert.match(APP, /function assist\(more = false\) \{\s*const lastId[\s\S]*state\.autoAskedId = lastId/);
});

test("app: dedupe separa eco (outra fonte) de repetição (mesma fonte)", () => {
  assert.match(APP, /LineUtil\.isDuplicate\(prior\.filter\(\(l\) => l\.who !== who\)/);
  assert.match(APP, /LineUtil\.isRepeat\(prior\.filter\(\(l\) => l\.who === who\)/);
});

test("app: diagnóstico do pipeline (bloco → STT → linha/descarte) fica registrado", () => {
  for (const ev of ["slot", "stt", "dup", "line", "auto-suggest", "ai"]) assert.match(APP, new RegExp(`diag\\("${ev}"`));
});

test("silêncio longo não trava a escuta: blocos sem voz são descartados e o próximo gravador sempre abre", () => {
  // o corte por tempo sempre reabre um slot; o corte por silêncio só ocorre depois de haver voz
  assert.equal(L.shouldCut({ elapsedMs: 60000, maxMs: 6000, voicedMs: 0, silentMs: 60000 }), false);
  assert.equal(L.shouldCut({ elapsedMs: 3000, maxMs: 6000, voicedMs: 1500, silentMs: 600 }), true);
  assert.match(APP, /slot\.timer = setTimeout\(\(\) => \{\s*if \(rec\.active === slot && !rec\.stopped\) rec\.active = spawnSlot\(\);/);
});

test("app: sugestão automática espera a recrutadora terminar de falar (pergunta em 2 blocos)", () => {
  assert.match(APP, /function speakerTalking\(\)/);
  assert.match(APP, /if \(speakerTalking\(\) && Date\.now\(\) - since < 6000\)/);
  assert.match(APP, /rec\.talking = \(\) =>/);
});

test("entrevista: 120b espera retry-after curto (≤4 s), depois Gemini; 20b (inventou fatos no E2E) por último", () => {
  const host = fs.readFileSync(path.join(__dirname, "..", "src", "meeting-host.js"), "utf8");
  const i120 = host.indexOf('plan.push({ p: "groq", m: current.llmModel, tries: 2, maxWait: 250, timeoutMs: 8000, reasoning: "low" })');
  const iGem = host.indexOf('plan.push({ p: "gemini", m: current.geminiModel, tries: 1, timeoutMs: 3000, noThinking: true })');
  const i20 = host.indexOf('plan.push({ p: "groq", m: current.fastModel, tries: 1, timeoutMs: 8000, reasoning: "low" })');
  const iQwen = host.indexOf("plan.push({ p: \"groq\", m: INTERVIEW_ALT_MODEL, tries: 2, maxWait: 250, timeoutMs: 8000 })");
  assert.match(host, /AbortSignal\.timeout\(8500\)/, "entrevista tem deadline total abaixo de 9 s");
  assert.ok(i120 > 0 && iQwen > i120 && iGem > iQwen && i20 > iGem, "ordem do plano da entrevista");
  const prov = fs.readFileSync(path.join(__dirname, "..", "src", "providers.js"), "utf8");
  assert.match(prov, /tries, \.\.\.\(maxWait \? \{ maxWait, failFast: true \} : \{\}\) \}\);/);
  assert.match(prov, /if \(failFast && !\(ra > 0 && ra \* 1000 <= maxWait\)\) break;/);
});

test("fetchRetry: 429 com retry-after longo não espera quando failFast; curto espera e tenta de novo", async () => {
  const providers = require("../src/providers.js");
  if (typeof providers.fetchRetry !== "function") return;
  const og = global.fetch;
  let n = 0;
  const waits = [];
  try {
    global.fetch = async () => { n += 1; return new Response("{}", { status: 429, headers: { "retry-after": "20" } }); };
    await providers.fetchRetry("https://x/y", {}, { tries: 2, maxWait: 4000, failFast: true, sleep: async (ms) => waits.push(ms) });
    assert.equal(n, 1);
    assert.deepEqual(waits, []);
    n = 0;
    global.fetch = async () => { n += 1; return new Response("{}", { status: n === 1 ? 429 : 200, headers: { "retry-after": "2" } }); };
    const res = await providers.fetchRetry("https://x/y", {}, { tries: 2, maxWait: 4000, failFast: true, sleep: async (ms) => waits.push(ms) });
    assert.equal(res.status, 200);
    assert.deepEqual(waits, [2000]);
  } finally { global.fetch = og; }
});
