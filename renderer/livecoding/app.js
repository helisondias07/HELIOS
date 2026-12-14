"use strict";

const $ = (id) => document.getElementById(id);
const state = { steps: [], index: 0, opacity: 0.6, clickThrough: false };

function render() {
  const step = state.steps[state.index];
  const count = state.steps.length;
  $("stepCount").textContent = count ? `${state.index + 1} de ${count} · ${step.number === "Preparar" ? "Preparar" : `Passo ${step.number}`}` : "Sem guia";
  $("stepTitle").textContent = step ? step.title : "Gere um guia com Alt+C";
  $("stepBody").textContent = step ? step.body : "O texto aparece aqui. Você digita manualmente no editor.";
  $("stepCode").textContent = step ? step.code : "";
  $("stepCode").classList.toggle("hidden", !step || !step.code);
  $("sayText").textContent = step ? step.say : "";
  $("sayBox").classList.toggle("hidden", !step || !step.say);
  $("btnPrevious").disabled = !step || state.index === 0;
  $("btnNext").disabled = !step || state.index >= count - 1;
  $("empty").classList.toggle("hidden", count > 0);
}

function setOpacity(value, persist = true) {
  const n = Number(value);
  state.opacity = Math.min(1, Math.max(0.3, Number.isFinite(n) ? n : 0.6));
  $("surface").style.setProperty("--panel-alpha", String(state.opacity));
  $("opacity").value = String(state.opacity);
  $("opacityValue").textContent = state.opacity.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 2 });
  if (persist) window.liveCoding.setOpacity(state.opacity);
}

function navigate(delta) {
  if (!state.steps.length) return;
  state.index = Math.max(0, Math.min(state.steps.length - 1, state.index + delta));
  render();
}

function setClickThrough(on) {
  state.clickThrough = Boolean(on);
  $("clickthrough").textContent = state.clickThrough ? "Atravessando cliques · Ctrl+Alt+M para voltar" : "Clique ativo · Ctrl+Alt+M atravessa";
}

$("btnPrevious").addEventListener("click", () => navigate(-1));
$("btnNext").addEventListener("click", () => navigate(1));
$("btnHide").addEventListener("click", () => window.liveCoding.hide());
$("opacity").addEventListener("input", (event) => setOpacity(event.currentTarget.value));
window.liveCoding.onGuide((guide) => {
  state.steps = HeliosLiveGuide.parseGuide(guide && guide.text);
  state.index = 0;
  setOpacity(guide && guide.opacity, false);
  render();
});
window.liveCoding.onOpacity((value) => setOpacity(value, false));
window.liveCoding.onHotkey((action) => {
  if (action === "next") navigate(1);
  else if (action === "previous") navigate(-1);
  else if (action === "clickthrough-on") setClickThrough(true);
  else if (action === "clickthrough-off") setClickThrough(false);
});
document.addEventListener("keydown", (event) => {
  if (event.altKey && event.key === "PageDown") { event.preventDefault(); navigate(1); }
  else if (event.altKey && event.key === "PageUp") { event.preventDefault(); navigate(-1); }
  else if (event.ctrlKey && event.altKey && event.key.toLowerCase() === "m") window.liveCoding.toggleClickThrough();
  else if (event.ctrlKey && event.altKey && event.key.toLowerCase() === "h") window.liveCoding.hide();
});
render();
