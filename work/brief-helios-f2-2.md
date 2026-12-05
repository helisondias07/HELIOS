HELIOS-F2-2: harden existing incremental summary so long-meeting facts remain available with source order, without promising unlimited retention.
Scope: src/rolling-summary.js, src/meeting-host.js and a focused rolling-summary test; touch meetings-store only if persistence needs a cursor field.
Use stable per-session cursor/snapshot state, dirty reruns, stale-result rejection, and independent session workers; preserve deterministic fallback and current provider policy.
Cover append/edit/reorder/remove, concurrent sessions, failure/retry/restart, and a synthetic 60+ minute transcript with an explicit fact, ordered input, cursor ID, and snapshot signature.
Verify focused tests plus npm test/lint/check twice on the final commit; record logs, hashes, diff, limits, and QA handoff; no real data, paid calls, app install, push, or merge.
