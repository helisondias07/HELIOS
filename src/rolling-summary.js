"use strict";

const crypto = require("node:crypto");
const { redact } = require("../server/util");

const ROLLING_MIN_UNCOVERED_CHARS = 1000;
const ROLLING_SUMMARY_MAX = 900;
const CHUNK_MAX_CHARS = 10000;

function formatSpeaker(who) {
  if (who === "me") return "Você";
  if (who === "them") return "Outro(s)";
  return "Voz misturada";
}

function formatLines(lines) {
  return (Array.isArray(lines) ? lines : [])
    .filter((l) => l && String(l.text || "").trim())
    .map((l) => `${formatSpeaker(l.who)}: ${redact(String(l.text).trim())}`);
}

function compactOlderLines(lines, maxChars = 700) {
  const rows = formatLines(lines);
  if (!rows.length) return "";
  const full = rows.join("\n");
  if (full.length <= maxChars) return full;
  const half = Math.max(120, Math.floor((maxChars - 24) / 2));
  return `${full.slice(0, half).trim()}\n[…]\n${full.slice(full.length - half).trim()}`.slice(0, maxChars);
}

function rollingSummaryPrompt(previousSummary, newLines) {
  const prev = redact(String(previousSummary || "").trim()).slice(0, ROLLING_SUMMARY_MAX);
  const block = formatLines(newLines).join("\n").slice(0, 8000);
  return [
    {
      role: "system",
      content: [
        "Comprima o histórico anterior de uma reunião em andamento em português do Brasil.",
        "Mantenha SOMENTE fatos, nomes, números, valores, requisitos, decisões e prazos explicitamente falados.",
        "Máximo de 6 tópicos curtos (até 800 caracteres no total). Nunca invente nem adicione suposições.",
      ].join("\n"),
    },
    {
      role: "user",
      content: [
        prev ? `Resumo acumulado até aqui:\n"""\n${prev}\n"""` : "",
        `Novas falas que saíram da janela recente:\n"""\n${block}\n"""`,
        "Devolva apenas o resumo atualizado em tópicos curtos começando com \"- \".",
      ].filter(Boolean).join("\n\n"),
    },
  ];
}

function cursorFor(line) {
  return line && line.id != null ? String(line.id) : "";
}

function prefixSignature(lines) {
  const stable = (Array.isArray(lines) ? lines : []).map((line) => [
    cursorFor(line),
    String((line && line.who) || ""),
    String((line && line.at) || ""),
    String((line && line.text) || ""),
  ]);
  return crypto.createHash("sha256").update(JSON.stringify(stable)).digest("hex");
}

function rollingPosition(olderLines, { summarizedCount = 0, cursorId = "", signature = "" } = {}) {
  const legacyCount = Math.min(olderLines.length, Math.max(0, Number(summarizedCount) || 0));
  let index = -1;
  const savedCursor = String(cursorId || "");
  if (savedCursor) {
    index = olderLines.findIndex((line) => cursorFor(line) === savedCursor);
    if (index < 0) {
      const priorId = Number(savedCursor);
      const liveIds = olderLines.map(cursorFor).filter(Boolean).map(Number);
      const smallestLiveId = liveIds.reduce((smallest, id) => Math.min(smallest, id), Infinity);
      if (Number.isFinite(priorId) && Number.isFinite(smallestLiveId) && smallestLiveId > priorId) {
        return { index: -1, count: 0, cursorId: "", signature: "", reset: false, clipped: true };
      }
    }
  } else if (legacyCount) {
    index = legacyCount - 1;
  }

  const invalid = (savedCursor && index < 0)
    || (index >= 0 && signature && prefixSignature(olderLines.slice(0, index + 1)) !== signature);
  if (invalid) return { index: -1, count: 0, cursorId: "", signature: "", reset: true };

  return {
    index,
    count: index + 1,
    cursorId: index >= 0 ? (savedCursor || cursorFor(olderLines[index])) : "",
    signature: index >= 0 ? (signature || prefixSignature(olderLines.slice(0, index + 1))) : "",
    reset: false,
  };
}

function effectiveRollingSummary({ lines = [], recentLines = [], savedSummary = "", summarizedCount = 0, cursorId = "", signature = "" } = {}) {
  const all = Array.isArray(lines) ? lines : [];
  const recLen = Array.isArray(recentLines) ? recentLines.length : 0;
  const olderLines = all.slice(0, Math.max(0, all.length - recLen));
  if (!olderLines.length) return "";
  const position = rollingPosition(olderLines, { summarizedCount, cursorId, signature });
  const uncovered = olderLines.slice(position.index + 1);
  const parts = [];
  if (!position.reset && savedSummary && String(savedSummary).trim()) {
    parts.push(redact(String(savedSummary).trim()).slice(0, ROLLING_SUMMARY_MAX));
  }
  if (uncovered.length) {
    const fallback = compactOlderLines(uncovered, parts.length ? 450 : 750);
    if (fallback) parts.push(fallback);
  }
  return parts.join("\n").slice(0, 1300);
}

async function advanceRollingState({ lines = [], recentCount = 0, savedSummary = "", summarizedCount = 0, cursorId = "", signature = "", chatFn } = {}) {
  const all = Array.isArray(lines) ? lines : [];
  const olderEnd = Math.max(0, all.length - Math.max(0, recentCount));
  const olderLines = all.slice(0, olderEnd);
  const position = rollingPosition(olderLines, { summarizedCount, cursorId, signature });
  const priorSummary = position.reset ? "" : (savedSummary || "");
  const deltaLines = olderLines.slice(position.index + 1);
  const deltaChars = deltaLines.reduce((sum, l) => sum + String((l && l.text) || "").length, 0);
  if (!chatFn || deltaChars < ROLLING_MIN_UNCOVERED_CHARS) {
    return {
      updated: false,
      reset: position.reset,
      summary: priorSummary,
      count: position.count,
      cursorId: position.cursorId,
      signature: position.signature,
    };
  }
  const r = await chatFn(rollingSummaryPrompt(priorSummary, deltaLines), { fast: true, maxTokens: 320 });
  const next = redact(String((r && r.text) || "").trim()).slice(0, ROLLING_SUMMARY_MAX);
  if (!next) {
    return {
      updated: false,
      reset: position.reset,
      summary: priorSummary,
      count: position.count,
      cursorId: position.cursorId,
      signature: position.signature,
    };
  }
  return {
    updated: true,
    reset: position.reset,
    summary: next,
    count: olderEnd,
    cursorId: cursorFor(olderLines[olderEnd - 1]),
    signature: prefixSignature(olderLines),
  };
}

function createRollingQueue() {
  const workers = new Map();

  async function drain(entry) {
    while (entry.dirty) {
      entry.dirty = false;
      const revision = entry.revision;
      const job = entry.latest;
      try {
        const state = typeof job.loadState === "function" ? await job.loadState() : {};
        const result = await advanceRollingState({
          ...state,
          ...job,
          lines: job.lines,
          chatFn: job.chatFn,
        });
        if (revision !== entry.revision) {
          entry.dirty = true;
          continue;
        }
        if (result.updated || result.reset) await job.save(result);
      } catch (error) {
        if (revision !== entry.revision) {
          entry.dirty = true;
          continue;
        }
        if (typeof job.onError === "function") job.onError(error);
      }
    }
  }

  function launch(key, entry) {
    entry.running = true;
    entry.promise = drain(entry).finally(() => {
      entry.running = false;
      if (entry.dirty) launch(key, entry);
      else workers.delete(key);
    });
  }

  function schedule(sessionId, job) {
    const key = String(sessionId || "__memory__");
    const snapshotKey = `${Math.max(0, Number(job.recentCount) || 0)}:${prefixSignature(job.lines)}`;
    let entry = workers.get(key);
    if (!entry) {
      entry = { dirty: false, revision: 0, running: false, latest: null, latestKey: "", promise: Promise.resolve() };
      workers.set(key, entry);
    }
    if (entry.running && entry.latestKey === snapshotKey) return entry.promise;
    entry.latest = job;
    entry.latestKey = snapshotKey;
    entry.revision += 1;
    entry.dirty = true;
    if (!entry.running) launch(key, entry);
    return entry.promise;
  }

  async function whenIdle() {
    while (workers.size) await Promise.all([...workers.values()].map((entry) => entry.promise));
  }

  return { schedule, whenIdle };
}

function splitTranscriptChunks(lines, maxChunkChars = CHUNK_MAX_CHARS) {
  const rows = formatLines(lines);
  if (!rows.length) return [];
  const chunks = [];
  let current = [];
  let size = 0;
  for (const row of rows) {
    const clipped = row.slice(0, maxChunkChars);
    if (current.length && size + clipped.length + 1 > maxChunkChars) {
      chunks.push(current.join("\n"));
      current = [clipped];
      size = clipped.length;
    } else {
      current.push(clipped);
      size += clipped.length + (current.length > 1 ? 1 : 0);
    }
  }
  if (current.length) chunks.push(current.join("\n"));
  return chunks;
}

function chunkSummaryPrompt(chunkText, index, total, { title = "", objective = "", playbookHint = "" } = {}) {
  return [
    {
      role: "system",
      content: [
        `Extraia os fatos reais da parte ${index + 1} de ${total} da transcrição de uma reunião, em português do Brasil.`,
        "Liste apenas: temas discutidos, decisões combinadas, valores/números citados e pendências/próximos passos (com responsável e prazo SOMENTE se falados).",
        "Não invente nada. Máximo de 10 tópicos objetivos.",
        title ? `Título: ${String(title).slice(0, 120)}` : "",
        objective ? `Objetivo: ${String(objective).slice(0, 400)}` : "",
        playbookHint || "",
      ].filter(Boolean).join("\n"),
    },
    {
      role: "user",
      content: `Parte ${index + 1}/${total}:\n"""\n${chunkText}\n"""`,
    },
  ];
}

module.exports = {
  ROLLING_MIN_UNCOVERED_CHARS,
  ROLLING_SUMMARY_MAX,
  CHUNK_MAX_CHARS,
  formatLines,
  compactOlderLines,
  rollingSummaryPrompt,
  prefixSignature,
  rollingPosition,
  effectiveRollingSummary,
  advanceRollingState,
  createRollingQueue,
  splitTranscriptChunks,
  chunkSummaryPrompt,
};
