-- A run's integrity note where it says something (online/src/integrity.ts): the desktop app's check of its own app.asar
-- (`patched`) or an outside script in the page (the d2_zh.js bookmarklet, a built-in replaced), as JSON, written with
-- the run's facts as it ends (replays.ts recordFacts); null for every other run. A signal for a moderator to read
-- (`online-mod integrity`, moderation.ts integrityNow), never anything that refuses, flags or punishes on its own.
-- Its partial index holds the noted runs alone, so the read touches no others and a plain run writes no index row.
-- Safe under the Worker before it: a column it never names. The Worker after it needs it (deploy/online.sh applies the
-- migrations before the Worker goes up).
ALTER TABLE run_facts ADD COLUMN integrity TEXT;
CREATE INDEX run_facts_integrity ON run_facts (ended) WHERE integrity IS NOT NULL;
