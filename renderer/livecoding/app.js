"use strict";

const $ = (id) => document.getElementById(id);
const state = { steps: [], index: 0, opacity: 0.6, clickThrough: false, streaming: false };

function render() {
  const step = state.steps[state.index];
  const count = state.steps.length;
  $("streamBadge").classList.toggle("hidden", !state.streaming);
  $("stepCount").textContent = count
    ? `${state.index + 1} / ${count} · ${step.number === "Preparar" ? "Preparar" : `Passo ${step.number}`}`
    : (state.streaming ? "Analisando tela e código…" : "Sem guia");
  $("stepFill").style.width = count ? `${Math.round(((state.index + 1) / count) * 100)}%` : "0%";
  $("stepTitle").textContent = step ? step.title : (state.streaming ? "Montando passo a passo…" : "Gere um guia no painel");
  $("stepBody").textContent = step ? step.body : (state.streaming ? "Lendo editor, erro e transcrição em tempo real." : "O guia aparece aqui com baixa opacidade para você digitar à mão no editor.");
  $("stepBody").classList.toggle("hidden", !step && !state.streaming ? false : Boolean(step && !step.body));
  $("stepCode").textContent = step ? step.code : "";
  $("stepCode").classList.toggle("hidden", !step || !step.code);
  $("sayText").textContent = step ? step.say : "";
  $("sayBox").classList.toggle("hidden", !step || !step.say);
  $("btnPrevious").disabled = !step || state.index === 0;
  $("btnNext").disabled = !step || state.index >= count - 1;
  $("empty").classList.toggle("hidden", count > 0 || state.streaming);
}

function setOpacity(value, persist = true) {
  const n = Number(value);
  state.opacity = Math.min(1, Math.max(0.3, Number.isFinite(n) ? n : 0.6));
  $("surface").style.setProperty("--panel-alpha", String(state.opacity));
  $("opacity").value = String(state.opacity);
  $("opacityValue").textContent = `${Math.round(state.opacity * 100)}%`;
  if (persist) window.liveCoding.setOpacity(state.opacity);
}

function navigate(delta) {
  if (!state.steps.length) return;
  state.index = Math.max(0, Math.min(state.steps.length - 1, state.index + delta));
  render();
}

function setClickThrough(on) {
  state.clickThrough = Boolean(on);
  $("clickthrough").textContent = state.clickThrough ? "Atravessando" : "Clique ativo";
  $("clickthrough").classList.toggle("is-through", state.clickThrough);
}

$("btnPrevious").addEventListener("click", () => navigate(-1));
$("btnNext").addEventListener("click", () => navigate(1));
$("btnRefresh").addEventListener("click", () => { if (window.liveCoding.refresh) window.liveCoding.refresh(); });
$("btnHide").addEventListener("click", () => window.liveCoding.hide());
$("codeAskForm").addEventListener("submit", (event) => {
  event.preventDefault();
  const prompt = $("codeAskInput").value.trim();
  if (!prompt || !window.liveCoding.ask) return;
  $("codeAskInput").value = "";
  window.liveCoding.ask(prompt);
});
$("opacity").addEventListener("input", (event) => setOpacity(event.currentTarget.value));
window.liveCoding.onGuide((guide) => {
  const isStreaming = Boolean(guide && guide.streaming);
  const nextSteps = HeliosLiveGuide.parseGuide(guide && guide.text);
  const keepIndex = isStreaming && state.steps.length > 0 && state.index < nextSteps.length;
  state.streaming = isStreaming;
  state.steps = nextSteps;
  if (!keepIndex) state.index = 0;
  if (guide && guide.opacity != null) setOpacity(guide.opacity, false);
  render();
});
window.liveCoding.onOpacity((value) => setOpacity(value, false));
window.liveCoding.onHotkey((action) => {
  if (action === "next") navigate(1);
  else if (action === "previous") navigate(-1);
  else if (action === "clickthrough-on") setClickThrough(true);
  else if (action === "clickthrough-off") setClickThrough(false);
});

render();
