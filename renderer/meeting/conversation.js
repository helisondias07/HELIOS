"use strict";

(function exposeConversation(root) {
  function createConversationQueue({ respond, onState = () => {}, maxQueue = 8 }) {
    let enabled = false;
    let busy = false;
    let generation = 0;
    const queue = [];
    const idleWaiters = [];

    function notify() {
      onState({ enabled, busy, queued: queue.length });
      if (!busy && queue.length === 0) idleWaiters.splice(0).forEach((resolve) => resolve());
    }

    async function pump() {
      if (busy) return;
      busy = true;
      notify();
      try {
        while (enabled && queue.length) {
          const text = queue.shift();
          const current = generation;
          notify();
          try {
            await respond(text, { isCurrent: () => enabled && generation === current });
          } catch { /* Uma fala com falha não interrompe as próximas. */ }
        }
      } finally {
        busy = false;
        notify();
      }
    }

    function setEnabled(value) {
      const next = Boolean(value);
      if (next === enabled) return enabled;
      enabled = next;
      generation += 1;
      if (!enabled) queue.length = 0;
      notify();
      if (enabled) void pump();
      return enabled;
    }

    function enqueue(text) {
      const clean = String(text || "").trim();
      if (!enabled || !clean) return false;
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

  const exported = { createConversationQueue };
  if (typeof module !== "undefined" && module.exports) module.exports = exported;
  else root.HeliosConversation = exported;
})(typeof window !== "undefined" ? window : globalThis);
