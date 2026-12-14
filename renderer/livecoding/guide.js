"use strict";

(function exposeGuideParser(root) {
  function section(text, number) {
    const match = String(text || "").match(new RegExp(`###\\s*${number}\\.[^\\n]*\\n([\\s\\S]*?)(?=\\n###\\s*${number + 1}\\.|$)`, "i"));
    return match ? match[1].trim() : "";
  }

  function speakingLines(text) {
    const result = new Map();
    const regex = /(?:No\s+)?Passo\s+(2\.\d+)\s*:\s*["“]([^\n"”]+)["”]/gi;
    for (const match of String(text || "").matchAll(regex)) result.set(match[1], match[2].trim());
    return result;
  }

  function parseGuide(text) {
    const source = String(text || "").slice(0, 50000);
    const steps = [];
    const prep = section(source, 1);
    if (prep) steps.push({ number: "Preparar", title: "Preparar no VS Code", body: prep, code: "", say: "" });
    const details = section(source, 2);
    const speaks = speakingLines(section(source, 3));
    const headings = [...details.matchAll(/(?:^|\n)[^\n]*Passo\s+(2\.\d+)\s*[:—-][^\n]*/gi)];
    if (headings.length) {
      for (let i = 0; i < headings.length; i++) {
        const match = headings[i];
        const start = match.index + (match[0].startsWith("\n") ? 1 : 0);
        const end = i + 1 < headings.length ? headings[i + 1].index : details.length;
        const block = details.slice(start, end).trim();
        const titleLine = block.split(/\r?\n/, 1)[0];
        const number = titleLine.match(/Passo\s+(2\.\d+)/i)?.[1] || `${i + 1}`;
        const codeMatch = block.match(/```[^\n]*\n([\s\S]*?)```/);
        const body = block.replace(/^.*Passo\s+2\.\d+\s*[:—-]\s*/i, "").replace(/```[^\n]*\n[\s\S]*?```/, "").trim();
        const title = titleLine.replace(/^.*?Passo\s+2\.\d+\s*[:—-]\s*/i, "").trim() || `Passo ${number}`;
        steps.push({ number, title, body, code: codeMatch ? codeMatch[1].trim() : "", say: speaks.get(number) || "" });
      }
    } else if (details) {
      steps.push({ number: "2", title: "Passo a passo", body: details, code: "", say: "" });
    }
    return steps;
  }

  const exported = { parseGuide };
  if (typeof module !== "undefined" && module.exports) module.exports = exported;
  else root.HeliosLiveGuide = exported;
})(typeof window !== "undefined" ? window : globalThis);
