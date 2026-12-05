HELIOS-1: ignore stale `runAI` deltas/results and insert transcript rows by numeric id in `renderer/meeting/app.js`.
HELIOS-2: cap interview Groq attempts at 8 s and return the safe EN/PT fallback in `src/meeting-host.js`.
HELIOS-3: use 300 ms settling for a complete question ending in `?`, retaining 1300 ms and the 6 s speech guard otherwise.
HELIOS-4: normalize spoken numbers 1–20 in English/Portuguese before checking supported profile numbers in `src/meeting-prompts.js`.
Each item gets mock/stub regression coverage, a dedicated commit, and two post-commit test runs; finish with `npm test`, `npm run lint`, and `npm run check`.
