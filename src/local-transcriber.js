"use strict";

const { spawn } = require("node:child_process");
const path = require("node:path");

const TIMEOUT_MS = 30000;

function runChild(command, args, { input, signal, timeoutMs = TIMEOUT_MS, env } = {}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(Object.assign(new Error("Transcrição local cancelada."), { cancelled: true }));
    let settled = false;
    const child = spawn(command, args, { stdio: ["pipe", "pipe", "pipe"], windowsHide: true, env });
    const stdout = [];
    const stderr = [];
    const fail = (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
      reject(error);
    };
    const abort = () => {
      child.kill();
      fail(Object.assign(new Error("Transcrição local cancelada."), { cancelled: true }));
    };
    const timer = setTimeout(() => {
      child.kill();
      fail(new Error("Transcrição local excedeu o limite de 30 segundos."));
    }, timeoutMs);
    signal?.addEventListener("abort", abort, { once: true });
    child.stdout.on("data", (chunk) => stdout.push(chunk));
    child.stderr.on("data", (chunk) => stderr.push(chunk));
    child.on("error", (error) => fail(new Error(`ASR local indisponível: não foi possível iniciar ${command} (${error.message}).`)));
    child.on("close", (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
      if (code !== 0) {
        const detail = Buffer.concat(stderr).toString("utf8").trim().slice(-600);
        return reject(new Error(`ASR local indisponível (código ${code}). ${detail || "Verifique Python, faster-whisper, pesos locais e FFmpeg."}`));
      }
      resolve(Buffer.concat(stdout));
    });
    child.stdin.on("error", () => {});
    child.stdin.end(input);
  });
}

async function transcribeLocal(audio, { language = "auto", signal } = {}) {
  const ffmpeg = await runChild("ffmpeg", [
    "-hide_banner", "-loglevel", "error", "-nostdin", "-i", "pipe:0",
    "-f", "f32le", "-ac", "1", "-ar", "16000", "pipe:1",
  ], { input: Buffer.from(audio), signal });
  if (!ffmpeg.length) return { text: "", language: "", skipped: true };
  const python = process.env.HELIOS_LOCAL_PYTHON || "python";
  const rawHelper = path.join(__dirname, "local-transcriber.py");
  const helper = rawHelper.includes("app.asar") && !rawHelper.includes("app.asar.unpacked")
    ? rawHelper.replace("app.asar", "app.asar.unpacked")
    : rawHelper;
  const request = Buffer.from(JSON.stringify({
    audio: ffmpeg.toString("base64"),
    language: ["pt", "en"].includes(language) ? language : "auto",
  }));
  const stdout = await runChild(python, [helper], {
    input: request,
    signal,
    env: {
      ...process.env,
      HF_HUB_OFFLINE: "1",
      TRANSFORMERS_OFFLINE: "1",
      HF_HUB_DISABLE_TELEMETRY: "1",
    },
  });
  try {
    return JSON.parse(stdout.toString("utf8"));
  } catch {
    throw new Error("ASR local indisponível: resposta inválida do processo local.");
  }
}

module.exports = { transcribeLocal, runChild, TIMEOUT_MS };
