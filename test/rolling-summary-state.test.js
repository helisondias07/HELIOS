"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const os = require("node:os");
const path = require("node:path");
const fs = require("node:fs");

const rolling = require("../src/rolling-summary");
const { createMeetingsStore } = require("../server/meetings-store");

function line(id, text = `Fala ${id} ${"contexto relevante ".repeat(12)}`) {
  return { id, who: id % 2 ? "them" : "me", at: new Date(Date.UTC(2026, 0, 1, 0, id)).toISOString(), text };
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

test("cursor por ID continua após append e reaproveita só falas ainda não resumidas", async () => {
  const original = Array.from({ length: 12 }, (_, i) => line(i + 1));
  const first = await rolling.advanceRollingState({
    lines: original,
    recentCount: 3,
    chatFn: async (messages) => {
      assert.match(messages[1].content, /Fala 1/);
      assert.match(messages[1].content, /Fala 9/);
      return { text: "- Fatos das falas 1 a 9" };
    },
  });
  assert.equal(first.cursorId, "9");
  assert.equal(first.count, 9);
  assert.match(first.signature, /^[a-f0-9]{64}$/);

  const extended = [...original, ...Array.from({ length: 7 }, (_, i) => line(i + 13))];
  let secondInput = "";
  const second = await rolling.advanceRollingState({
    lines: extended,
    recentCount: 3,
    ...first,
    chatFn: async (messages) => {
      secondInput = messages[1].content;
      return { text: "- Fatos das falas 1 a 16" };
    },
  });
  assert.doesNotMatch(secondInput, /Fala 1 /);
  assert.match(secondInput, /Fala 10 /);
  assert.equal(second.cursorId, "16");
  assert.equal(second.count, 16);
});

test("edição, reordenação ou remoção no prefixo invalida resumo e cursor obsoletos", async () => {
  const lines = Array.from({ length: 12 }, (_, i) => line(i + 1));
  const saved = await rolling.advanceRollingState({
    lines,
    recentCount: 3,
    chatFn: async () => ({ text: "- resumo antigo" }),
  });
  for (const changed of [
    lines.map((item, index) => index === 1 ? { ...item, text: "Fala editada depois do resumo" } : item),
    lines.map((item, index) => index === 2 ? { ...item, at: "2026-01-02T00:00:00.000Z" } : item),
    [lines[1], lines[0], ...lines.slice(2)],
    lines.filter((item) => item.id !== 9),
  ]) {
    const result = await rolling.advanceRollingState({
      lines: changed,
      recentCount: 3,
      ...saved,
      chatFn: null,
    });
    assert.equal(result.reset, true);
    assert.equal(result.summary, "");
    assert.equal(result.cursorId, "");
    assert.equal(result.count, 0);
    const fallback = rolling.effectiveRollingSummary({ lines: changed, recentLines: changed.slice(-3), ...saved });
    assert.doesNotMatch(fallback, /resumo antigo/);
  }
});

test("cursor anterior a linhas retidas por limite de transcrição preserva resumo e retoma", async () => {
  const previous = Array.from({ length: 9 }, (_, i) => line(i + 1));
  const saved = await rolling.advanceRollingState({
    lines: previous,
    recentCount: 1,
    chatFn: async () => ({ text: "- fatos anteriores preservados" }),
  });
  const retained = Array.from({ length: 12 }, (_, i) => line(i + 20));
  let delta = "";
  const resumed = await rolling.advanceRollingState({
    lines: retained,
    recentCount: 3,
    ...saved,
    chatFn: async (messages) => { delta = messages[1].content; return { text: "- fatos anteriores + linhas retidas" }; },
  });
  assert.equal(resumed.reset, false);
  assert.match(delta, /Fala 20 /);
  assert.match(resumed.summary, /fatos anteriores/);
  assert.equal(resumed.cursorId, "28");
});

test("fila mantém dirty por sessão, descarta resultado obsoleto e não bloqueia outra sessão", async () => {
  const queue = rolling.createRollingQueue();
  const firstCall = deferred();
  const secondCall = deferred();
  const otherCall = deferred();
  const started = [];
  const saved = [];
  const makeJob = (id, lines, pending) => ({
    lines,
    recentCount: 1,
    loadState: () => ({ summary: "", count: 0, cursorId: "", signature: "" }),
    chatFn: async (messages) => {
      started.push([id, messages[1].content]);
      return pending.promise;
    },
    save: (result) => saved.push([id, result.summary, result.cursorId]),
  });
  const linesA = Array.from({ length: 9 }, (_, i) => line(i + 1));
  const linesA2 = [...linesA, ...Array.from({ length: 7 }, (_, i) => line(i + 10))];
  const linesB = Array.from({ length: 9 }, (_, i) => line(i + 101));

  queue.schedule("A", makeJob("A-old", linesA, firstCall));
  await Promise.resolve();
  queue.schedule("A", makeJob("A-new", linesA2, secondCall));
  queue.schedule("B", makeJob("B", linesB, otherCall));
  await Promise.resolve();
  assert.deepEqual(started.map(([id]) => id), ["A-old", "B"]);

  otherCall.resolve({ text: "- B facts" });
  firstCall.resolve({ text: "- stale A facts" });
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(started.map(([id]) => id), ["A-old", "B", "A-new"]);
  assert.match(started[2][1], /Fala 1 /);
  assert.match(started[2][1], /Fala 15 /);
  assert.equal(saved.some(([id]) => id === "A-old"), false);

  secondCall.resolve({ text: "- latest A facts" });
  await queue.whenIdle();
  assert.deepEqual(saved.map(([id, summary]) => [id, summary]), [["B", "- B facts"], ["A-new", "- latest A facts"]]);
});

test("fila não cancela uma sumarização válida por chamadas repetidas do mesmo snapshot", async () => {
  const queue = rolling.createRollingQueue();
  const pending = deferred();
  let calls = 0;
  const saved = [];
  const lines = Array.from({ length: 9 }, (_, i) => line(i + 1));
  const job = () => ({
    lines,
    recentCount: 1,
    loadState: () => ({ savedSummary: "", summarizedCount: 0, cursorId: "", signature: "" }),
    chatFn: async () => { calls += 1; return pending.promise; },
    save: (result) => saved.push(result.summary),
  });
  queue.schedule("same", job());
  await Promise.resolve();
  queue.schedule("same", job());
  pending.resolve({ text: "- snapshot válido" });
  await queue.whenIdle();
  assert.equal(calls, 1);
  assert.deepEqual(saved, ["- snapshot válido"]);
});

test("falha preserva estado, reinício reabre cursor por ID e retoma sem retrocesso", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "helios-rolling-state-"));
  try {
    let store = createMeetingsStore(dir);
    const session = store.create({ title: "Synthetic session" });
    const lines = Array.from({ length: 12 }, (_, i) => line(i + 1));
    const initial = await rolling.advanceRollingState({
      lines,
      recentCount: 3,
      chatFn: async () => ({ text: "- fato-alvo do início" }),
    });
    store.update(session.id, {
      rollingSummary: initial.summary,
      rollingCount: initial.count,
      rollingCursorId: initial.cursorId,
      rollingSignature: initial.signature,
    });

    const extended = [...lines, ...Array.from({ length: 7 }, (_, i) => line(i + 13))];
    await assert.rejects(rolling.advanceRollingState({
      lines: extended,
      recentCount: 3,
      savedSummary: initial.summary,
      summarizedCount: initial.count,
      cursorId: initial.cursorId,
      signature: initial.signature,
      chatFn: async () => { throw new Error("synthetic timeout"); },
    }), /synthetic timeout/);

    store = createMeetingsStore(dir);
    const reopened = store.get(session.id);
    assert.equal(reopened.rollingCursorId, "9");
    assert.equal(reopened.rollingCount, 9);
    assert.equal(reopened.rollingSummary, "- fato-alvo do início");

    let delta = "";
    const resumed = await rolling.advanceRollingState({
      lines: extended,
      recentCount: 3,
      savedSummary: reopened.rollingSummary,
      summarizedCount: reopened.rollingCount,
      cursorId: reopened.rollingCursorId,
      signature: reopened.rollingSignature,
      chatFn: async (messages) => {
        delta = messages[1].content;
        assert.match(delta, /Resumo acumulado até aqui:[\s\S]*fato-alvo do início/);
        return { text: "- resumo atualizado" };
      },
    });
    assert.doesNotMatch(delta, /Fala 1 /);
    assert.match(delta, /Fala 10 /);
    assert.ok(resumed.count >= reopened.rollingCount);
    assert.equal(resumed.cursorId, "16");
    assert.match(resumed.summary, /resumo atualizado/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("fixture sintética de 60+ minutos mantém fato-alvo na ordem fornecida ao resumo", async () => {
  const lines = Array.from({ length: 70 }, (_, i) => ({
    ...line(i + 1, i === 0 ? "Fato-alvo: orçamento anual aprovado em R$ 240 mil." : `Parte da reunião ${i + 1} ${"contexto e andamento ".repeat(3)}`),
    at: new Date(Date.UTC(2026, 0, 1, 9, i)).toISOString(),
  }));
  let input = "";
  const result = await rolling.advanceRollingState({
    lines,
    recentCount: 5,
    chatFn: async (messages) => { input = messages[1].content; return { text: "- Fato-alvo: orçamento anual aprovado em R$ 240 mil." }; },
  });
  assert.match(input, /Fato-alvo: orçamento anual aprovado em R\$ 240 mil/);
  assert.ok(input.indexOf("Fato-alvo") < input.indexOf("Parte da reunião 65"));
  assert.equal(result.cursorId, "65");
  assert.match(result.signature, /^[a-f0-9]{64}$/);
});
