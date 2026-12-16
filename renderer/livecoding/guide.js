"use strict";

(function exposeGuideParser(root) {
  function section(text, number) {
    const match = String(text || "").match(new RegExp(`#{2,4}\\s*${number}\\.[^\\n]*\\n([\\s\\S]*?)(?=\\n#{2,4}\\s*${number + 1}\\.|$)`, "i"));
    return match ? match[1].trim() : "";
  }

  function speakingLines(text) {
    const result = new Map();
    const regex = /(?:No\s+)?Passo\s+(\d+(?:\.\d+)?)\s*[:—-]\s*["“]([^\n"”]+)["”]/gi;
    for (const match of String(text || "").matchAll(regex)) result.set(match[1], match[2].trim());
    return result;
  }

  function parseCodeBlocksFallback(source) {
    const steps = [];
    const parts = source.split(/(```[^\n]*\n[\s\S]*?```)/g);
    let idx = 0;
    for (let i = 0; i < parts.length; i++) {
      const seg = parts[i];
      if (!seg || !seg.startsWith("```")) continue;
      idx += 1;
      const code = seg.replace(/^```[^\n]*\n?/, "").replace(/```$/, "").trim();
      const before = (parts[i - 1] || "").trim().split(/\r?\n/).filter(Boolean);
      const heading = before.length ? before[before.length - 1].replace(/^[-*#>\s]+/, "").replace(/\*\*/g, "").trim() : `Passo ${idx}`;
      const body = before.slice(0, -1).join("\n").trim();
      steps.push({ number: String(idx), title: heading.slice(0, 90) || `Passo ${idx}`, body, code, say: "" });
    }
    if (!steps.length && source.trim()) {
      steps.push({ number: "1", title: "Guia", body: source.trim(), code: "", say: "" });
    }
    return steps;
  }

  function parseGuide(text) {
    const source = String(text || "").slice(0, 50000);
    if (!source.trim()) return [];
    const steps = [];
    const prep = section(source, 1);
    if (prep) steps.push({ number: "Preparar", title: "Preparar no VS Code", body: prep, code: "", say: "" });
    const details = section(source, 2);
    const speaks = speakingLines(section(source, 3));
    const headings = [...details.matchAll(/(?:^|\n)[^\n]*Passo\s+(\d+(?:\.\d+)?)\s*[:—-][^\n]*/gi)];
    if (headings.length) {
      for (let i = 0; i < headings.length; i++) {
        const match = headings[i];
        const start = match.index + (match[0].startsWith("\n") ? 1 : 0);
        const end = i + 1 < headings.length ? headings[i + 1].index : details.length;
        const block = details.slice(start, end).trim();
        const titleLine = block.split(/\r?\n/, 1)[0];
        const number = titleLine.match(/Passo\s+(\d+(?:\.\d+)?)/i)?.[1] || `${i + 1}`;
        const codeMatch = block.match(/```[^\n]*\n([\s\S]*?)```/);
        const body = block.replace(/^.*Passo\s+\d+(?:\.\d+)?\s*[:—-]\s*/i, "").replace(/```[^\n]*\n[\s\S]*?```/, "").trim();
        const title = titleLine.replace(/^.*?Passo\s+\d+(?:\.\d+)?\s*[:—-]\s*/i, "").replace(/\*\*/g, "").trim() || `Passo ${number}`;
        steps.push({ number, title, body, code: codeMatch ? codeMatch[1].trim() : "", say: speaks.get(number) || "" });
      }
    } else if (details) {
      const fallback = parseCodeBlocksFallback(details);
      if (fallback.length > 1 || (fallback.length === 1 && fallback[0].code)) steps.push(...fallback);
      else steps.push({ number: "2", title: "Passo a passo", body: details, code: "", say: "" });
    } else if (!steps.length) {
      steps.push(...parseCodeBlocksFallback(source));
    }
    return steps;
  }

  const exported = { parseGuide };
  if (typeof module !== "undefined" && module.exports) module.exports = exported;
  else root.HeliosLiveGuide = exported;
})(typeof window !== "undefined" ? window : globalThis);
