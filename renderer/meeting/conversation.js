"use strict";

(function exposeConversation(root) {
  const FILLER_RE = /^(?:ah+|eh+|uh+|um+|hm+|hmm+|mhm+|aham|uhum|ok(?:ay)?|t[aá](?: bom| certo| ótimo)?|beleza|show(?: de bola)?|certo|entendi|perfeito|legal|massa|sim|n[aã]o|claro|exato|exatamente|isso(?: mesmo| a[ií])?|verdade|valeu|obrigad[oa]|oi|ol[aá]|al[oô]|tudo bem|pode deixar|combinado|tranquilo|fechou|bora|vamos l[aá]|hum+|po[is]? [eé]|yeah|yep|yup|sure|right|got it|makes sense|sounds good|thanks|thank you|cool|nice)[.!?,…\s]*$/i;

  function isConversationalFiller(text) {
    const clean = String(text || "").replace(/\s+/g, " ").trim();
    if (!clean) return true;
    const words = clean.replace(/[^\p{L}\p{N}\s]/gu, " ").trim().split(/\s+/).filter(Boolean);
    if (words.length <= 1 && !/\?/.test(clean) && clean.length < 4) return true;
    return FILLER_RE.test(clean);
  }

  function createConversationQueue({ respond, onState = () => {}, interrupt = () => false, maxQueue = 8, filterFiller = false }) {
    let enabled = false;
    let busy = false;
    let generation = 0;
    const queue = [];
    const idleWaiters = [];

    function notify() {
      onState({ enabled, busy, queued: queue.length });
      if (!busy && queue.length === 0) idleWaiters.splice(0).forEach((resolve) => resolve());
    }

    async function pump(epoch = generation) {
      if (busy) return;
      busy = true;
      notify();
      try {
        while (epoch === generation && enabled && queue.length) {
          const text = queue.shift();
          const current = generation;
          notify();
          try {
            await respond(text, { isCurrent: () => enabled && generation === current });
          } catch { /* Uma fala com falha não interrompe as próximas. */ }
        }
      } finally {
        if (epoch === generation) { busy = false; notify(); }
      }
    }

    function setEnabled(value) {
      const next = Boolean(value);
      if (next === enabled) return enabled;
      enabled = next;
      generation += 1;
      busy = false;
      if (!enabled) queue.length = 0;
      notify();
      if (enabled) void pump();
      return enabled;
    }

    function enqueue(text) {
      const clean = String(text || "").trim();
      if (!enabled || !clean) return false;
      if (filterFiller && isConversationalFiller(clean)) return false;
      if (busy && interrupt(clean)) {
        generation += 1;
        busy = false;
        queue.length = 0;
      }
      if (queue.length >= maxQueue) queue.shift();
      queue.push(clean);
      notify();
      void pump();
      return true;
    }

    function whenIdle() {
      if (!busy && queue.length === 0) return Promise.resolve();
      return new Promise((resolve) => idleWaiters.push(resolve));
    }

    return { setEnabled, enqueue, whenIdle, get enabled() { return enabled; } };
  }

  const exported = { createConversationQueue, isConversationalFiller };
  if (typeof module !== "undefined" && module.exports) module.exports = exported;
  else root.HeliosConversation = exported;
})(typeof window !== "undefined" ? window : globalThis);
