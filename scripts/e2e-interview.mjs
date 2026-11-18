/* global process, Buffer, WebSocket, fetch, console, setTimeout, setInterval */
// E2E multi-turno REAL: recrutadora (TTS no alto-falante → loopback "them") + candidato (WAV TTS injetado no caminho do
// microfone "me") + silêncios longos. Verifica: transcrição, tradução PT, sugestão AUTOMÁTICA e Alt+S.
// Segurança: toda voz de teste morre junto com o HELIOS (watchdog do PID + fechamento do CDP + saída do script).
import fs from "node:fs";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { createRequire } from "node:module";
// Uso (Windows, HELIOS aberto com --remote-debugging-port=9333):
//   OUT_DIR=%TEMP%\helios-e2e ROUND=M1 MIC=1 ELECTRON_PID=<pid> node scripts/e2e-interview.mjs
const { registerVoice, unregisterVoice } = createRequire(import.meta.url)("../src/test-voices.js");

const PORT = Number(process.env.CDP_PORT || 9333);
const OUT = process.env.OUT_DIR;
const ROUND = process.env.ROUND || "M";
const EPID = Number(process.env.ELECTRON_PID || 0);
const SILENCE = (process.env.SILENCE_MS || "35000,45000,30000,60000,30000,40000").split(",").map(Number);
const MIC = process.env.MIC === "1";
fs.mkdirSync(OUT, { recursive: true });
const LOG = path.join(OUT, `round-${ROUND}.log`);
const log = (...a) => { const s = `[${new Date().toISOString()}] ${a.join(" ")}`; console.log(s); fs.appendFileSync(LOG, s + "\n"); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- voz de teste amarrada ao HELIOS ----
const kids = new Set();
function killKids() { for (const k of kids) { try { spawnSync("taskkill", ["/PID", String(k.pid), "/T", "/F"], { stdio: "ignore" }); } catch { /* já terminou */ } } kids.clear(); }
let dying = false;
function die(why, code = 2) { if (dying) return; dying = true; log("ENCERRANDO:", why); killKids(); setTimeout(() => process.exit(code), 200); }
process.on("exit", killKids);
process.on("SIGINT", () => die("SIGINT"));
process.on("SIGTERM", () => die("SIGTERM"));
if (EPID) setInterval(() => { try { process.kill(EPID, 0); } catch { die("HELIOS fechou (pid sumiu) — voz de teste parada"); } }, 700);

function say(text, voice = "Microsoft Zira Desktop") {
  const ps = `Add-Type -AssemblyName System.Speech; $s=New-Object System.Speech.Synthesis.SpeechSynthesizer; $s.SelectVoice('${voice}'); $s.Rate=0; $s.Volume=100; $s.Speak(@'\n${text.replace(/'/g, "''")}\n'@)`;
  return new Promise((res) => {
    if (dying) return res(0);
    const t0 = Date.now();
    const k = spawn("powershell.exe", ["-NoProfile", "-Command", ps], { stdio: "ignore", windowsHide: true });
    kids.add(k);
    registerVoice(k.pid);
    k.on("exit", () => { kids.delete(k); unregisterVoice(k.pid); res(Date.now() - t0); });
  });
}
function wav(text, file, voice = "Microsoft Zira Desktop") {
  const ps = `Add-Type -AssemblyName System.Speech; $s=New-Object System.Speech.Synthesis.SpeechSynthesizer; $s.SelectVoice('${voice}'); $s.Rate=0; $s.SetOutputToWaveFile('${file}'); $s.Speak(@'\n${text.replace(/'/g, "''")}\n'@); $s.Dispose()`;
  spawnSync("powershell.exe", ["-NoProfile", "-Command", ps], { stdio: "ignore", windowsHide: true });
  return fs.readFileSync(file).toString("base64");
}

async function targets() { return (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); }
async function waitTarget(pred, ms = 30000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { try { const t = (await targets()).find(pred); if (t) return t; } catch { /* ainda abrindo */ } await sleep(500); }
  throw new Error("target não apareceu");
}
async function connect(t, name) {
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const pend = new Map();
  ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); } };
  ws.onclose = () => { for (const p of pend.values()) p.rej(new Error("cdp closed")); pend.clear(); if (name === "meeting") die("janela da reunião fechou — voz de teste parada"); };
  const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pend.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (expression, timeout = 60000) => {
    const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture: true, timeout });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  const shot = async (n) => { const r = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync(path.join(OUT, n), Buffer.from(r.data, "base64")); };
  return { send, ev, shot };
}

const TURNS = [
  { id: "greeting", q: ["Hi Helison, can you hear me okay? How are you today?"], a: "Hi! Yes, I can hear you well. I'm fine, thank you." },
  { id: "about-yourself", q: ["Great. So, to start, can you tell me about yourself?"], a: "Sure. I am a front-end developer focused on e-commerce. I work with Wake and Nuvemshop stores." },
  { id: "similar-q-shopify", q: ["Nice. Can you tell me about your experience with Shopify?"], a: "My Shopify experience is basic, but I learn fast and I know e-commerce themes well." },
  { id: "split-maintenance", q: ["And what would you check first", "on a store you have never seen before?"], pauseMs: 2200, a: "First I would check the theme, the apps and the checkout flow." },
  { id: "follow-up", q: ["You mentioned the checkout flow. Why that first?"], a: "Because problems in checkout cost sales directly." },
  { id: "availability-alt-s", q: ["What is your availability during the week?"], a: "I can work part time, around twenty hours per week.", hotkey: true },
];

const t = await waitTarget((x) => x.type === "page" && /renderer\/index\.html/.test(x.url));
const main = await connect(t, "main");
const meetingId = await main.ev(`(async () => {
  await helios.setSettings({ chunkSeconds: 6, meetingLang: "auto" });
  const m = await helios.createMeeting({ title: "E2E multi-turno ${ROUND} (teste, apagar)", objective: "Teste automático", agenda: "", notes: "", playbook: "entrevista-rh", mode: "meeting", captureMic: ${MIC}, captureSystem: true, captureScreen: false, consented: true });
  await helios.startMeeting(m.id);
  await helios.openMeeting(m.id);
  return m.id;
})()`);
log("reunião", meetingId, "mic real:", MIC);
const mt = await waitTarget((x) => x.type === "page" && /renderer\/meeting\/index\.html/.test(x.url));
const meet = await connect(mt, "meeting");
for (let i = 0; i < 60; i++) { const r = await meet.ev(`typeof state !== "undefined" && state.recording`).catch(() => false); if (r) break; if (i === 12) await meet.ev(`start()`).catch(() => {}); await sleep(500); }
// microfone de teste: WAV do candidato entra no MESMO gravador/VAD/STT do microfone ("me")
await meet.ev(`(() => { const dest = state.ctx.createMediaStreamDestination(); const r = makeRecorder(dest.stream, state.ctx, state.ctx.createMediaStreamSource(dest.stream), "me"); state.recs.push(r); window.__fakeMic = dest; return true; })()`);
log("gravando", JSON.stringify(await meet.ev(`({ recording: state.recording, recs: state.recs.length, pb: state.session && state.session.playbook })`)));
await meet.shot(`${ROUND}-00-inicio.png`);

const results = [];
for (const [i, turn] of TURNS.entries()) {
  if (dying) break;
  const n = String(i + 1).padStart(2, "0");
  const before = await meet.ev(`({ lines: state.lines.length, chat: state.chat.length, diag: state.diag.length })`);
  for (const [k, p] of turn.q.entries()) { await say(p); if (k < turn.q.length - 1) await sleep(turn.pauseMs || 1500); }
  const spokeAt = Date.now();
  let gotLineMs = null, gotPtMs = null, gotAnsMs = null, viaHotkey = false;
  if (turn.hotkey) {
    // recrutadora terminou → espera a linha e aperta Alt+S (atalho global) como o Helison faria
    for (let w = 0; w < 30 && !gotLineMs; w++) { await sleep(300); if ((await meet.ev(`state.lines.length`)) > before.lines) gotLineMs = Date.now() - spokeAt; }
    spawnSync("powershell.exe", ["-NoProfile", "-Command", "$w=New-Object -ComObject WScript.Shell; $w.SendKeys('%s')"], { stdio: "ignore" });
    viaHotkey = true;
  }
  for (let w = 0; w < 100; w++) {
    await sleep(300);
    const s = await meet.ev(`({ n: state.lines.length, pt: state.lines.slice(${before.lines}).filter(l => l.lang === "en").every(l => l.pt), chat: state.chat.length })`);
    if (s.n > before.lines && gotLineMs == null) gotLineMs = Date.now() - spokeAt;
    if (s.n > before.lines && s.pt && gotPtMs == null) gotPtMs = Date.now() - spokeAt;
    if (s.chat > before.chat) { gotAnsMs = Date.now() - spokeAt; break; }
  }
  await sleep(800);
  const snap = await meet.ev(`({ lines: state.lines.slice(${before.lines}).map(l => ({ who: l.who, lang: l.lang, text: l.text, pt: l.pt })), answer: (state.chat.slice(${before.chat}).pop() || {}).text || "", answers: state.chat.length - ${before.chat}, diag: state.diag.slice(${before.diag}) })`);
  await meet.shot(`${ROUND}-${n}-${turn.id}.png`);
  // candidato responde pelo "microfone"
  const b64 = wav(turn.a, `${OUT}\\ans-${n}.wav`);
  await meet.ev(`(async () => { const bytes = Uint8Array.from(atob(${JSON.stringify(b64)}), c => c.charCodeAt(0)); const buf = await state.ctx.decodeAudioData(bytes.buffer); const src = state.ctx.createBufferSource(); src.buffer = buf; src.connect(window.__fakeMic); const t = performance.now(); src.start(); await new Promise(r => src.onended = r); return Math.round(performance.now() - t); })()`, 60000);
  await sleep(3500);
  const me = await meet.ev(`state.lines.slice(${before.lines}).filter(l => l.who === "me").map(l => l.text)`);
  const auto = snap.diag.some((d) => d.ev === "auto-suggest");
  const row = { id: turn.id, spoken: turn.q.join(" / "), lineMs: gotLineMs, ptMs: gotPtMs, answerMs: gotAnsMs, auto, viaHotkey, answers: snap.answers, lines: snap.lines, candidateHeard: me, answer: snap.answer, diag: snap.diag };
  results.push(row);
  log(`${turn.id}: linha=${gotLineMs}ms PT=${gotPtMs}ms sugestão=${gotAnsMs}ms auto=${auto} altS=${viaHotkey} n=${snap.answers} | them=${JSON.stringify(snap.lines.filter(l => l.who === "them").map(l => l.text + " → " + l.pt))} | me=${JSON.stringify(me)}`);
  log("   →", String(snap.answer).replace(/\s+/g, " ").slice(0, 300));
  fs.writeFileSync(path.join(OUT, `round-${ROUND}.json`), JSON.stringify({ meetingId, results }, null, 2));
  const gap = SILENCE[i % SILENCE.length];
  log(`   silêncio ${gap / 1000}s`);
  await sleep(gap);
}
const allDiag = await meet.ev(`state.diag`);
fs.writeFileSync(path.join(OUT, `round-${ROUND}-diag.json`), JSON.stringify(allDiag, null, 2));
await meet.ev(`(async () => { try { stopSession(); } catch (e) { return String(e); } return "ok"; })()`).catch(() => {});
log("fim", ROUND);
killKids();
process.exit(0);
