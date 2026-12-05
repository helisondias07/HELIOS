"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createMeetingsStore } = require("../server/meetings-store");
const { registerHistorySearchIpc } = require("../src/history-search-ipc");

function createFixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "helios-history-search-"));
  const store = createMeetingsStore(dir);
  const first = store.create({ title: "Planejamento", notes: "Decisão prioritária para a próxima etapa." });
  store.appendLines(first.id, [{ id: 10, text: "A reunião começa com a revisão do plano.", at: "2026-12-04T14:32:00.000Z" }]);
  const second = store.create({ title: "Revisão" });
  store.update(second.id, { wrapup: { resumo: "Alinhamento concluído.", decisoes: ["Manter decisão prioritária"] } });
  store.appendLines(second.id, [{ id: 20, text: "O termo compartilhado aparece aqui.", at: "2026-12-03T10:05:00.000Z" }]);
  const third = store.create({ title: "Entrega", notes: "Termo compartilhado para a equipe." });
  return { store, first, second, third };
}

test("busca ignora acentos e caixa, encontra fala com horário e aplica todos os termos", () => {
  const { store, first } = createFixture();
  const result = store.search("REUNIAO revisao");
  assert.equal(result.length, 1);
  assert.equal(result[0].meetingId, first.id);
  assert.equal(result[0].lineId, 10);
  assert.equal(result[0].at, "2026-12-04T14:32:00.000Z");
  assert.match(result[0].snippet, /reunião/i);
});

test("busca transcrições e atas em reuniões diferentes; consulta sem resultado retorna lista vazia", () => {
  const { store, first, second, third } = createFixture();
  const results = store.search("termo compartilhado");
  assert.deepEqual(new Set(results.map((result) => result.meetingId)), new Set([second.id, third.id]));
  assert.deepEqual(store.search("não existe aqui"), []);
  assert.ok(store.search("decisao prioritaria").some((result) => result.meetingId === first.id && result.source === "notes"));
  assert.ok(store.search("decisão prioritária").some((result) => result.meetingId === second.id && result.source === "minutes"));
});

test("canal IPC delega a consulta ao store local", () => {
  const { store, first } = createFixture();
  const handlers = new Map();
  registerHistorySearchIpc({ handle: (channel, handler) => handlers.set(channel, handler) }, store);
  assert.equal(handlers.has("meetings:search"), true);
  const results = handlers.get("meetings:search")(null, "reunião revisão");
  assert.equal(results[0].meetingId, first.id);
});
