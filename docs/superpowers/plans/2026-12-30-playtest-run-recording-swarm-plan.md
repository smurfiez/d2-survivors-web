# Online Run Recording & Zero-False-Flag Browser Playtest — Swarm Implementation Plan

> **Target Repo:** `/Users/smurf/games/d2-survivors-web` (spawning local `/Users/smurf/games/d2-private-server` as an isolated test subprocess — **read-only** toward `d2-private-server` and `d2-replay`)
> **Stop Boundary:** Scoped local git commit in `d2-survivors-web` + passing unit & live E2E playtest verification + passing independent Wave 3 code review. **Do NOT push to any remote, do NOT deploy, and do NOT modify game simulation or server production code.**
> **Execution Mode:** Swarm-friendly (4 disjoint-ownership parallel workers in Wave 1 → Coordinator integration, live E2E run, & scoped local commit in Wave 2 → independent read-only reviewer in Wave 3).

---

## 1. Objective & Acceptance Criteria

Build an automated browser end-to-end playtest suite (`tools/browser/playtest/`) and an OpenCode project slash command (`.opencode/commands/playtest-runs.md`) that:

1. Launches the **real** browser client (`tools/browser/serve.mjs` serving `work/deminified/web`) against a **real** local `d2-private-server` (`bun run src/index.ts`) backed by an isolated temporary SQLite database (`DB_PATH`), strict invariants (`D2S_INVARIANTS_MODE=enforce`), real local D2 data (`D2S_D2_DIR`), and exact `replay.lock.json` `build` + `lockId`.
2. Drives real gameplay runs using **native Chromium DevTools Protocol inputs only** (`Input.dispatchKeyEvent`, `Input.dispatchMouseEvent`, and real tab switching via `Target.createTarget` / `Target.activateTarget`)—with **zero** JS monkey-patching, **zero** injected foreign `<script>` tags, and **zero** tick skipping or clock warping.
3. Exercises the exact gameplay paths known to cause false-positive anti-cheat flags or replay partings:
   - **Scenario 1 (`standard`):** Boot → Title → `PLAY ONLINE` → `SOFTCORE` → Hero Select (Amazon) → New Run → real-time movement/kiting & `Digit1` level-up card picks across `>= 3` epochs (`>= 900` ticks, crossing `tickEpochCountBefore >= 2` pace enforcement) → `Escape` → `SAVE AND EXIT`.
   - **Scenario 2 (`pause-visibility`):** Second run (verifying lineage `parent_run_id` & `seq`) → in-run `Escape` pause (`>= 3s`, verifying `verified_stop_ms > 0`) → resume → real Chromium tab switch (`Target.createTarget` + `Target.activateTarget` for `>= 3s`, firing genuine `visibilitychange` → `pause_start("hidden")` → `server_pause_ms > 0`) → switch back (`pause_end`) → play through `>= 3` epochs → `SAVE AND EXIT`.
   - **Scenario 3 (`continue-midrun`):** `CONTINUE` / subsequent run on the saved hero → open Character/Inventory (`C`) and Mercenary (`O`) panels mid-run (plus equip/interact if an item is present, exercising mid-run save/panel commands and drawless `mercGear` parity) → play through `>= 3` epochs → `SAVE AND EXIT`.
4. After **each** run finishes, executes the real server replay adjudicator (`adjudicateRun` from `../d2-private-server/src/replay/adjudicator.ts` via Bun) and asserts:
   - Run recorded cleanly: `status === 'ended'`, monotonic/contiguous `run_epochs` with `turns_hash_verified === 1`, contiguous `run_acts`, `end_save_version >= start_save_version`, non-null `items_at_end`.
   - Zero unnecessary flags: `tamper_signals_json === null`, `server_flags_json === null`, `ranked_eligible === 1`, `force_server_verify === 0`, `invalidated_by === null`, `measured_hz` strictly in `[21, 33]`, `account_signals.soft_flag_score` is `0`/null, `shadow_flagged_at === null`, zero rollback entries in `audit_log`.
   - Full replay agreement: `adjudication.result === 'pass'`, `runs.verdict_outcome === 'pass'`, non-null `verdict_accepted_at`.
   - Zero uncaught page exceptions and zero browser console errors.

---

## 2. Hard Guardrails (Read Before Starting)

1. **NEVER run `git add -A` or `git add .`!** `d2-survivors-web` has pre-existing unrelated modified and untracked files in the working tree. Stage **only** the exact files listed in Section 3.
2. **Strict test-only scope:**
   - **Do NOT edit** any files in `/Users/smurf/games/d2-private-server` or `/Users/smurf/games/d2-replay`.
   - **Do NOT edit** game simulation, shim, or server runtime files (`src/`, `tools/browser/shim/`, `tools/browser/serve.mjs`, `tools/video/browser.ts`, `replay.lock.json`, `public/changelog.json`).
   - **Do NOT weaken assertions** if a live playtest run fails! If genuine gameplay triggers a real anti-cheat flag, invariant fault, or replay parting during Wave 2, **fail loudly**, preserve the temp DB snapshot + adjudication verdict + screenshots under `work/playtest-<ts>/`, report the exact root cause and evidence, and **stop** (do not commit a broken or watered-down test).
3. **Zero client tampering in test code:**
   - Never overwrite or wrap `requestAnimationFrame`, `performance.now`, `WeakMap.prototype.get`, `Storage.prototype.setItem`, or `CanvasRenderingContext2D.prototype.drawImage`.
   - Never inject `<script src="...">` tags into `/play/`.
   - Any `Runtime.evaluate` used for read-only readiness checks must not mutate game state or window globals.
4. **No remote push, no live deploy, no touching production DB or `smurf-sg-1`.**
5. **Disjoint file ownership in Wave 1:** Each worker modifies **only** its assigned files below.

---

## 3. Swarm Topology & File Ownership

```mermaid
flowchart TD
    subgraph Wave1["Wave 1: Parallel Workers (Disjoint Files)"]
        W1["W1-db\ntools/browser/playtest/db-helper.ts"]
        W2["W2-assert\ntools/browser/playtest/assert-run.mjs\ntools/browser/test/playtest-assert.test.mjs"]
        W3["W3-browser\ntools/browser/playtest/cdp-browser.mjs\ntools/browser/playtest/opfs-seed.mjs"]
        W4["W4-opencode\n.opencode/commands/playtest-runs.md\npackage.json"]
    end

    W1 --> Wave2
    W2 --> Wave2
    W3 --> Wave2
    W4 --> Wave2

    Wave2["Wave 2: Coordinator (Sequential)\n1. Create tools/browser/playtest/run-recording.mjs\n2. Run unit tests (node --test)\n3. Run live E2E playtest (all 3 scenarios + adjudicator)\n4. Scoped git add + local commit (only if all pass)"]
    Wave2 --> Wave3["Wave 3: W5-reviewer (Read-Only)\nAudit diff, guardrails, tamper hygiene, assertions,\nunit + E2E test evidence -> PASS / FAIL"]
```

| Worker | Exclusive Write Ownership |
| :--- | :--- |
| `W1-db` | `tools/browser/playtest/db-helper.ts` |
| `W2-assert` | `tools/browser/playtest/assert-run.mjs`, `tools/browser/test/playtest-assert.test.mjs` |
| `W3-browser` | `tools/browser/playtest/cdp-browser.mjs`, `tools/browser/playtest/opfs-seed.mjs` |
| `W4-opencode` | `.opencode/commands/playtest-runs.md`, `package.json` |
| `Coordinator` | `tools/browser/playtest/run-recording.mjs` (+ Wave 2 integration, live test execution, scoped git commit, Wave 3 fixups if needed) |
| `W5-reviewer` | **Read-only** (no file edits) |

---

## 4. Detailed Task Specifications

### Wave 1 — Parallel Workers

---

#### Task W1-db: Bun SQLite & Adjudicator Helper (`tools/browser/playtest/db-helper.ts`)

Create `/Users/smurf/games/d2-survivors-web/tools/browser/playtest/db-helper.ts` (invoked via `bun tools/browser/playtest/db-helper.ts <cmd> ...`).

**Why Bun:** `d2-private-server` uses `bun:sqlite` and `@d2s/replay/bun-pool`. Running DB seeding, inspection, and adjudication via Bun imports the server's exact modules without schema or SQLite driver drift.

**Imports (relative from `tools/browser/playtest/` to sibling repo `../d2-private-server/`):**
- `openDb` from `../../../../d2-private-server/src/db.ts`
- `mintSession` from `../../../../d2-private-server/src/auth/session.ts`
- `REPLAY_LOCK, BUILD` from `../../../../d2-private-server/src/config.ts`
- `adjudicateRun` from `../../../../d2-private-server/src/replay/adjudicator.ts`
- `shutdownWarmWorker` from `../../../../d2-private-server/src/replay/verify.ts`
*(Verify exact relative depth from `/Users/smurf/games/d2-survivors-web/tools/browser/playtest/db-helper.ts` → `../../../../d2-private-server/src/...` = 4 levels up to `/Users/smurf/games/`.)*

**Subcommands (all print a single JSON object to stdout, exit `0` on success, non-zero with error JSON on stderr/stdout on failure):**

1. `seed-account --db <path> [--name <displayName>] [--account-id <id>]`
   - Calls `openDb(dbPath)`.
   - Inserts clean account row into `accounts`:
     `id = accountId || 'acct_playtest_' + crypto.randomUUID().slice(0, 8)`, `name = displayName || 'PlaytestHero'`, `invite_needed = 0`, `claimed = 0`, `name_reset = 0`, `created_at = Date.now()` (check `standing` column default `'ok'` — explicitly ensure `standing = 'ok'` if column exists).
   - Inserts `account_files` row: `(account_id, manifest_hash, build, install_kind, attested_at)` with `manifest_hash = 'seed'`, `build = BUILD`, `install_kind = 'browser'`, `attested_at = Date.now()`.
   - Calls `const token = mintSession(db, accountId)`.
   - Closes DB and prints:
     `{ ok: true, accountId, name, token, build: BUILD, lockId: REPLAY_LOCK.lockId }`.

2. `inspect --db <path> --account <accountId> [--run <runId>]`
   - Calls `openDb(dbPath)`.
   - Queries:
     - `account`: `SELECT * FROM accounts WHERE id = ?`
     - `accountSignals`: `SELECT * FROM account_signals WHERE account_id = ?`
     - `saves`: `SELECT account_id, mode, version, hash, save_rev, lineage_run_id, updated_at, length(save_json) AS save_bytes FROM saves WHERE account_id = ?`
     - `runs`: `SELECT * FROM runs WHERE account_id = ? [AND id = ?] ORDER BY started_at ASC` (strip huge `save_at_start` blob or return `save_at_start_bytes` so stdout stays compact & readable, while keeping all metadata/flag/verdict columns intact!).
     - `epochsByRun`: map of `runId -> SELECT run_id, epoch_idx, tick_start, tick_end, turns_hash, server_unpaused_ms, received_at, act, act_completed, final, turns_hash_verified FROM run_epochs WHERE run_id = ? ORDER BY epoch_idx ASC`.
     - `actsByRun`: map of `runId -> SELECT run_id, act, seed, issued_at FROM run_acts WHERE run_id = ? ORDER BY act ASC`.
     - `actionsByRun`: map of `runId -> SELECT * FROM run_actions WHERE run_id = ? ORDER BY id ASC`.
     - `adjudicationsByRun`: map of `runId -> SELECT * FROM adjudications WHERE run_id = ?`.
     - `auditLog`: `SELECT * FROM audit_log WHERE target_id IN (...) OR actor_id = ? ORDER BY id ASC` (or all rows if `< 100`, since temp DB is isolated).
   - Closes DB and prints JSON.

3. `adjudicate --db <path> --run <runId>`
   - Expects `D2S_D2_DIR` in environment (fail loudly if unset or missing).
   - Calls `openDb(dbPath)`.
   - Calls `const result = await adjudicateRun(db, runId, { decidedBy: 'playtest' })`.
   - Always calls `await shutdownWarmWorker()` in `finally` before `db.close()` so the Bun process exits cleanly without hanging!
   - Re-reads `run` (omitting raw `save_at_start` text), `accountSignals`, `adjudication` row, and `auditLog` rows for `runId`.
   - Prints `{ ok: true, result, run, accountSignals, adjudicationRow, auditLog }`.

**Worker Verification (`W1-db`):**
```sh
TMPDB=$(mktemp /tmp/d2s-playtest-w1-XXXXXX.db)
bun tools/browser/playtest/db-helper.ts seed-account --db "$TMPDB"
bun tools/browser/playtest/db-helper.ts inspect --db "$TMPDB" --account "$(bun tools/browser/playtest/db-helper.ts seed-account --db "$TMPDB" --name Test2 | node -e 'const d=JSON.parse(require("fs").readFileSync(0,"utf8")); console.log(d.accountId)')"
rm -f "$TMPDB" "$TMPDB-wal" "$TMPDB-shm"
```

---

#### Task W2-assert: Anti-Cheat & Recording Assertions + Unit Tests (`tools/browser/playtest/assert-run.mjs` & `tools/browser/test/playtest-assert.test.mjs`)

1. **Create `/Users/smurf/games/d2-survivors-web/tools/browser/playtest/assert-run.mjs`:**
   - Export `DEFAULT_PACE_MIN_HZ = 21`, `DEFAULT_PACE_MAX_HZ = 33`.
   - Export `evaluateCleanRun(snapshot, expectations = {})` returning `{ ok: boolean, failures: string[], metrics: { ... } }` and `assertCleanRun(snapshot, expectations = {})` throwing a detailed `Error` listing **every** failure (do not stop at the first failure—report all violations together!).
   - `snapshot` shape:
     ```js
     {
       run,               // row from runs table
       epochs,            // ordered run_epochs rows for run.id
       acts,              // ordered run_acts rows for run.id
       accountSignals,    // row from account_signals or null
       adjudication,      // result object from adjudicateRun()
       auditLog,          // audit_log rows for this run/account
       consoleErrors,     // string[] from browser
       uncaughtErrors,    // string[] from browser
     }
     ```
   - `expectations` shape (with strict defaults):
     ```js
     {
       scenario = 'standard',
       allowedEndReasons = ['quit', 'death', 'won'],
       minEpochs = 3,
       minTicks = 600,
       paceMinHz = 21,
       paceMaxHz = 33,
       requireServerPauseMs = false,    // true for pause-visibility scenario
       requireVerifiedStopMs = false,   // true for pause-visibility scenario
       expectedParentRunId = undefined, // when verifying multi-run lineage
       expectedSeq = undefined,         // when verifying run seq increment
       requireVerdictPass = true,
     }
     ```
   - **Mandatory checks inside `evaluateCleanRun`:**
     1. **Run existence & status:** `run` exists, `run.status === 'ended'`, `allowedEndReasons.includes(run.end_reason)`.
     2. **Ticks & epochs:**
        - `Number(run.ticks) >= minTicks`
        - `Array.isArray(epochs) && epochs.length >= minEpochs`
        - For each `i` in `0..epochs.length - 1`:
          - `Number(epochs[i].epoch_idx) === i` (strictly monotonic from 0)
          - `Number(epochs[i].tick_start) === (i === 0 ? 0 : Number(epochs[i - 1].tick_end))` (contiguous)
          - `Number(epochs[i].tick_end) >= Number(epochs[i].tick_start)`
          - `Number(epochs[i].turns_hash_verified) === 1`
        - Final epoch `Number(epochs.at(-1).tick_end) === Number(run.ticks)`.
     3. **Acts:** `Array.isArray(acts) && acts.length >= 1`, contiguous `acts[i].act === i + 1`, `acts.length >= Number(run.act ?? 1)`.
     4. **Save & item capture:**
        - `Number(run.end_save_version) >= Number(run.start_save_version ?? 0)`
        - `typeof run.items_at_end === 'string' && run.items_at_end.length >= 2` (valid JSON object).
     5. **Zero tamper signals:**
        - `run.tamper_signals_json == null || run.tamper_signals_json === ''` (any non-null value—even soft tamper `patched`—is a failure with the exact JSON printed!).
     6. **Zero server flags:**
        - `run.server_flags_json == null || run.server_flags_json === ''` (any `pace_violation`, `pause_budget_exceeded`, `write_fault`, `rule_fault`, `number_fault`, `reach_fault`, `run_fault`, `body_fault`, etc. fails with full JSON).
     7. **Eligibility & invalidation:**
        - `Number(run.ranked_eligible) === 1`
        - `Number(run.force_server_verify ?? 0) === 0`
        - `run.invalidated_by == null` and `run.invalidated_reason == null`
     8. **Measured pace:**
        - `Number.isFinite(Number(run.measured_hz))` and `Number(run.measured_hz) >= paceMinHz && Number(run.measured_hz) <= paceMaxHz`.
     9. **Account signals:**
        - If `accountSignals` exists:
          - `Number(accountSignals.soft_flag_score ?? 0) === 0`
          - `accountSignals.shadow_flagged_at == null`
          - `Number(accountSignals.hc_disconnects_30d ?? 0) === 0`
          - `Number(accountSignals.confirmed_cheats ?? 0) === 0` (if present on `account` or `accountSignals`)
     10. **Replay adjudication verdict:**
         - When `requireVerdictPass`:
           - `adjudication?.error == null`
           - `(adjudication?.result ?? adjudication?.outcome) === 'pass'`
           - `run.verdict_outcome === 'pass'`
           - `run.verdict_accepted_at != null`
         - `auditLog` contains zero rollback / invalidation actions (`action` matching `/rollback|invalidate|ban|strike/i`) targeting `run.id`.
     11. **Scenario-specific checks:**
         - If `requireServerPauseMs`: `Number(run.server_pause_ms ?? 0) > 0`.
         - If `requireVerifiedStopMs`: `Number(run.verified_stop_ms ?? 0) > 0`.
         - If `expectedParentRunId !== undefined`: `run.parent_run_id === expectedParentRunId`.
         - If `expectedSeq !== undefined`: `Number(run.seq) === expectedSeq`.
     12. **Browser cleanliness:**
         - `(uncaughtErrors ?? []).length === 0`
         - `(consoleErrors ?? []).length === 0`

2. **Create `/Users/smurf/games/d2-survivors-web/tools/browser/test/playtest-assert.test.mjs`:**
   - Use `node:test` + `node:assert/strict` (matching all sibling tests in `tools/browser/test/`).
   - Build a clean fixture `makeCleanSnapshot()` and test:
     - Clean run passes `assertCleanRun`.
     - Pause/visibility run with `server_pause_ms > 0`, `verified_stop_ms > 0`, `parent_run_id`, and `seq: 2` passes.
     - Fails clearly on each individual violation:
       1. `tamper_signals_json` set (both hard `foreignScripts` and soft `patched`)
       2. `server_flags_json` set (`pace_violation`, `pause_budget_exceeded`, `write_fault`)
       3. `measured_hz` too low (`18.5`) or too high (`35.2`)
       4. `ranked_eligible === 0` or `force_server_verify === 1`
       5. `invalidated_by` non-null
       6. `accountSignals.soft_flag_score === 1` or `shadow_flagged_at` non-null
       7. `verdict_outcome === 'fail'` or `adjudication.result !== 'pass'`
       8. Rollback entry present in `auditLog`
       9. Non-contiguous epochs (`tick_start` gap) or `turns_hash_verified === 0`
       10. Missing `server_pause_ms` / `verified_stop_ms` when required
       11. Uncaught browser exception or console error

**Worker Verification (`W2-assert`):**
```sh
node --test tools/browser/test/playtest-assert.test.mjs
```

---

#### Task W3-browser: Persistent-Profile CDP Browser Driver & Playable OPFS Seeder (`tools/browser/playtest/cdp-browser.mjs` & `tools/browser/playtest/opfs-seed.mjs`)

1. **Create `/Users/smurf/games/d2-survivors-web/tools/browser/playtest/cdp-browser.mjs`:**
   - Import `findChrome`, `platformFlags`, `Cdp`, `sleep` from `../../video/browser.ts` (do **not** modify `tools/video/browser.ts`).
   - Export `launchPlaytestBrowser({ port, profileDir, width = 1280, height = 720, scale = 1, gpu = process.platform === 'darwin', headed = false })`:
     - Creates `profileDir` (`mkdirSync(profileDir, { recursive: true })`) and launches Chrome with `--user-data-dir=${profileDir}`, `--remote-debugging-port=${port}`, `--window-size=${width},${height}`, `--mute-audio`, `--autoplay-policy=no-user-gesture-required`, `--no-first-run`, `--no-default-browser-check`, GPU flags when `gpu` is true (`--use-angle=metal` on darwin + `--enable-gpu`, `--ignore-gpu-blocklist`) else `--enable-unsafe-swiftshader`, plus `platformFlags()`.
     - **Important on background throttling:** Do **NOT** pass `--disable-renderer-backgrounding` or flags that prevent `visibilitychange` from firing when switching tabs! Let Chromium fire real `visibilitychange` events when a second tab is activated.
     - Connects BOTH:
       - `pageCdp`: page-level CDP WebSocket (`http://127.0.0.1:${port}/json/list`, first `type === 'page'` target) + saves `pageTargetId`.
       - `browserCdp`: browser-level CDP WebSocket (`http://127.0.0.1:${port}/json/version` → `webSocketDebuggerUrl`) for real tab lifecycle (`Target.createTarget`, `Target.activateTarget`, `Target.closeTarget`).
     - Subscribes to `Runtime.exceptionThrown` and `Runtime.consoleAPICalled` (`type === 'error'`), recording structured error arrays exposed via `getErrors()` and `clearErrors()`.
     - Exports clean native input helpers (zero JS injection):
       - `pressKey(cdp, code, { key, holdMs = 80 } = {})`: dispatches native `Input.dispatchKeyEvent` (`rawKeyDown` → wait `holdMs` → `keyUp`) with accurate `code`, `key`, `windowsVirtualKeyCode` for `Enter`, `Escape`, `ArrowUp`, `ArrowDown`, `ArrowLeft`, `ArrowRight`, `Digit1`, `Digit2`, `Digit3`, `KeyC`, `KeyO`, `KeyI`, `KeyW`, `Space`.
       - `holdKeys(cdp, codes, durationMs)`: holds one or more keys (e.g. `['ArrowRight']`, `['ArrowDown', 'ArrowRight']`) via `rawKeyDown`, sleeps `durationMs`, then releases all via `keyUp` in `finally`.
       - `clickCanvasD2(cdp, d2X, d2Y)`: reads `#frontend canvas` (or `canvas`) bounding client rect via read-only `Runtime.evaluate`, maps `800×600` D2 coordinates to viewport CSS coordinates, and dispatches native `Input.dispatchMouseEvent` (`mouseMoved` → `mousePressed` → `mouseReleased`).
       - `switchToBlankTabAndBack(browserCdp, pageTargetId, awayMs)`: calls `Target.createTarget({ url: 'about:blank' })`, `Target.activateTarget({ targetId: blankId })`, waits `awayMs`, calls `Target.activateTarget({ targetId: pageTargetId })`, closes `blankId` via `Target.closeTarget({ targetId: blankId })`.
       - `screenshot(cdp, outPath)`: calls `Page.captureScreenshot({ format: 'png' })` and writes to `outPath`.
       - `setIndexedDbSession(cdp, token)`: **only called on `/shim/seed.html` before navigating to `/play/`** — opens IndexedDB `d2s-web` (version 1, objectStore `kv`), writes `put(token, 'session')` and clears stale run keys (`localStorage.removeItem(...)` only for non-OPFS session leftovers, keeping `d2s:files` intact), never patching any prototypes!
       - `close({ deleteProfile = false })`: closes both CDP sockets, sends `SIGTERM` → `SIGKILL` fallback to Chrome, and only removes `profileDir` when `deleteProfile === true`.

2. **Create `/Users/smurf/games/d2-survivors-web/tools/browser/playtest/opfs-seed.mjs`:**
   - Reuse `zipSync` from `../shim/vendor/fflate.js` (same library `tools/browser/smoke.mjs` uses).
   - Export `pickDataDir(explicitPath)`: checks `explicitPath`, `process.env.D2_DATA_DIR`, `~/Library/Application Support/D2 Survivors/d2`, `~/Library/Application Support/D2 Survivors CDP/d2`.
   - Export `hasActiveOpfsSeed(cdp)`: on `/shim/seed.html`, reads OPFS `d2/active.json` (read-only) and checks whether `active?.gen` exists and `d2/<gen>/items.json` + `d2/<gen>/tiles.json` + `d2/<gen>/hirelings.json` exist.
   - Export `buildPlayableSeedZip(dataDir, outZipPath)`:
     - Collects all top-level `*.json` files in `dataDir` (including `items.json`, `itemstats.json`, `classes.json`, `monsters.json`, `monster-catalog.json`, `monster-missiles.json`, `missiles.json`, `hirelings.json`, `gear.json`, `tiles.json`, `town.json`, `scenery.json`, `frontend.json`, `audio.json`, `timings.json`, `automap.json`, `npcs.json`, `tristram.json`).
     - Collects essential visual directories: `frontend`, `ui`, `items`, `gear`, `hirelings`, `tiles`, `town`, `automap`, `sprites/npcs`, `sprites/overlays`, `sprites/units`, `sprites/missiles`, `sprites/monster-missiles`.
     - Collects Amazon class sprites (`sprites/classes/amazon*` or `sprites/classes/amazon/**`) and Act 1 monster sprites (parse `monsters.json` / `monster-catalog.json` for Act 1 looks if present, falling back cleanly if structure differs) so Act 1 renders smoothly without massive 800 MB zip bloat.
     - Packs uncompressed (`level: 0`) with `zipSync` into `outZipPath` and returns `{ zipPath, fileCount, bytes }`.
   - Export `seedOpfsViaPage(cdp, seedUrl, dataDir, tmpDir, { force = false })`:
     - Navigates to `seedUrl` (`/shim/seed.html`), checks `hasActiveOpfsSeed(cdp)` unless `force === true`.
     - If seeding is needed: builds zip via `buildPlayableSeedZip`, attaches file to `#zip` using CDP `DOM.getDocument` + `DOM.querySelector` (`#zip`) + `DOM.setFileInputFiles`, polls `#status` text until `/^Seeded /` (throws on `/^Seed failed:/` or timeout), and removes the temporary zip file in `finally`.

**Worker Verification (`W3-browser`):**
```sh
node --check tools/browser/playtest/cdp-browser.mjs && node --check tools/browser/playtest/opfs-seed.mjs
```

---

#### Task W4-opencode: OpenCode Slash Command & NPM Script (`.opencode/commands/playtest-runs.md` & `package.json`)

1. **Create `/Users/smurf/games/d2-survivors-web/.opencode/commands/playtest-runs.md`:**
   - Frontmatter:
     ```markdown
     ---
     description: Play live browser runs against an isolated local d2-private-server and verify clean recording, replay verdicts, and zero anti-cheat false flags
     ---
     ```
   - Body instructs OpenCode:
     1. Run `node tools/browser/playtest/run-recording.mjs $ARGUMENTS` from `/Users/smurf/games/d2-survivors-web` (do not pass `--keep-artifacts` unless debugging, or mention useful flags: `--scenarios standard,pause-visibility,continue-midrun`, `--headed`, `--fresh-profile`, `--play-seconds <n>`, `--keep-artifacts`).
     2. Parse the final JSON summary printed to stdout.
     3. Report a concise table for every scenario: `scenario`, `runId`, `ticks`, `epochs`, `measuredHz`, `serverPauseMs`, `verifiedStopMs`, `tamperSignals`, `serverFlags`, `rankedEligible`, `softFlagScore`, `verdictOutcome`, and `ok`.
     4. If **all** scenarios pass (`ok: true`), confirm that runs were recorded properly, adjudicated `pass`, and triggered zero anti-cheat flags.
     5. If **any** scenario fails (`ok: false`), inspect the failure diagnostics, saved DB snapshot (`work/playtest-*/d2s.db` via `bun tools/browser/playtest/db-helper.ts inspect`), and failure screenshots (`work/playtest-*/*.png`), and pinpoint which exact anti-cheat check, tamper signal, invariant fault, or replay mismatch triggered and which file/line in `d2-survivors-web`, `d2-private-server`, or `d2-replay` is responsible—**without weakening test assertions**.

2. **Edit `/Users/smurf/games/d2-survivors-web/package.json`:**
   - Add `"test:playtest": "node tools/browser/playtest/run-recording.mjs"` inside `"scripts"` (next to `"test"`).

**Worker Verification (`W4-opencode`):**
```sh
node -e 'const p = JSON.parse(require("fs").readFileSync("package.json","utf8")); if (!p.scripts["test:playtest"]) process.exit(1); console.log(p.scripts["test:playtest"]);'
```

---

### Wave 2 — Coordinator Integration, Live E2E Verification, & Scoped Local Commit

#### Step 2.1: Create `tools/browser/playtest/run-recording.mjs`

Wire together all Wave 1 modules into the main executable orchestrator:

1. **CLI Arguments:**
   - `--scenarios <csv>` (default: `standard,pause-visibility,continue-midrun`)
   - `--data <dir>` (default: `pickDataDir()`)
   - `--port <n>` (default: `5397`, web dev server port; fixed so cached OPFS origin matches across runs)
   - `--api-port <n>` (default: ephemeral free port)
   - `--cdp-port <n>` (default: ephemeral free port)
   - `--play-seconds <n>` (default: `35`; guarantees `>= 3` epochs at 30 Hz = `~1050` ticks so the server's `tickEpochCountBefore >= 2` pace check runs)
   - `--profile-dir <dir>` (default: `work/playtest-profile`)
   - `--fresh-profile` (deletes `profileDir` before launch and re-seeds OPFS)
   - `--headed` (launches visible Chrome window)
   - `--keep-artifacts` (keeps `work/playtest-<ts>/` DB + screenshots even on pass; always kept on failure)

2. **Isolated Local Stack Boot:**
   - Read `replay.lock.json` for `{ build, lockId }`.
   - Create `work/playtest-<timestamp>/` with `dbPath = path.join(runDir, 'd2s.db')`.
   - Run `bun tools/browser/playtest/db-helper.ts seed-account --db <dbPath>` → capture `{ accountId, token }`.
   - Spawn `bun run src/index.ts` in `/Users/smurf/games/d2-private-server` with env:
     ```js
     {
       ...process.env,
       HOST: '127.0.0.1',
       PORT: String(apiPort),
       BASE_URL: `http://127.0.0.1:${apiPort}`,
       DB_PATH: dbPath,
       D2S_BUILD: build,
       D2S_D2_DIR: dataDir,
       D2S_WEB_ORIGINS: `http://127.0.0.1:${webPort}`,
       D2S_INVARIANTS_MODE: 'enforce',
       D2S_LOCAL_ADJUDICATOR: '0', // deterministic adjudication via db-helper right after each run
     }
     ```
   - Wait for `GET http://127.0.0.1:${apiPort}/health` to return HTTP 200.
   - Spawn `node tools/browser/serve.mjs --port ${webPort} --api-base http://127.0.0.1:${apiPort} --build ${build}` in `/Users/smurf/games/d2-survivors-web`.
   - Wait for `GET http://127.0.0.1:${webPort}/shim/seed.html` to return HTTP 200.
   - Launch Chrome via `launchPlaytestBrowser({ port: cdpPort, profileDir, gpu: process.platform === 'darwin', headed })`.
   - Seed OPFS if needed via `seedOpfsViaPage(pageCdp, seedUrl, dataDir, runDir, { force: freshProfile })`.
   - Write minted session token via `setIndexedDbSession(pageCdp, token)`.
   - Navigate to `http://127.0.0.1:${webPort}/play/` and wait for Service Worker controller + `<canvas>` ready.

3. **Authentic Gameplay Driver Helpers (zero page patching):**
   - **Enter Online Softcore Camp / Hero Select:**
     - Wait for title screen to finish initial frame, press `Enter` (Title → Main Menu), wait briefly, press `Enter` (Main Menu first stone `PLAY ONLINE` → Online Screen), wait for `/v1/me` & account panel to resolve (`SOFTCORE` is first stone), press `Enter` (`SOFTCORE` → Online Hero Select).
     - Confirm via read-only `db-helper.ts inspect` or network/DOM readiness (no monkey-patching!). Note: if a first-time welcome popup or beta note appears on Online Screen, pressing `Enter` dismisses it (`buttonKeys` takes `Enter` for primary button); handle cleanly by checking screen progression and allowing a second `Enter` if no `run_start` has occurred yet.
   - **Start a Run (New Run or Continue):**
     - From Hero Select, Amazon is selected/focusable; `Enter` opens difficulty/start (or starts Normal immediately) and starts the run. Poll `db-helper.ts inspect` until a new row in `runs` appears with `status === 'open'` (recording `runId`).
     - If Hero Select shows the `CONTINUE` / `NEW RUN` popup (for Run 2 & Run 3 after Run 1 saved!):
       - `Enter` selects `CONTINUE` (first button).
       - `ArrowDown` then `Enter` selects `NEW RUN` (second button).
   - **Play Loop (`playActiveRun(pageCdp, dbPath, accountId, runId, { seconds, onMidRun })`):**
     - Alternates natural kiting movement using `holdKeys(pageCdp, dir, 650)` across `['ArrowRight']`, `['ArrowDown', 'ArrowRight']`, `['ArrowDown']`, `['ArrowLeft']`, `['ArrowUp']`, interspersed with periodic `pressKey(pageCdp, 'Digit1')` (picks card #1 if a level-up modal opened; harmless during normal play unless belt potion is in slot 1, or wait ~2.5s between `Digit1` taps!).
     - Runs optional `onMidRun` callback at scheduled elapsed checkpoints (e.g., Esc pause, tab switch, or `C` / `O` panel interaction).
     - Polls `db-helper.ts inspect` to verify epochs are advancing (`epochs.length >= 3`) before finishing (with a generous safety cap so runs don't loop forever if the hero died early—if `run.status === 'ended'` because `end_reason === 'death'`, stop playing cleanly!).
   - **Clean Exit (`saveAndExit(pageCdp, dbPath, accountId, runId)`):**
     - If `run.status === 'open'`:
       - Close any open modal/panel if needed, press `Escape` to open the Esc pause menu (`chosen = 0` = `RESUME`), wait 300ms, press `ArrowUp` once (wraps cleanly to last row `SAVE AND EXIT` in `gameMenuScreen`!), wait 200ms, press `Enter`.
       - Poll `db-helper.ts inspect` until `run.status === 'ended'` (up to 15s).
     - Wait 1.5s for Hero Select to settle before starting the next scenario.

4. **Scenario Execution Order:**
   - **`standard`:** Start new run → play `playSeconds` (`>= 35s`, `>= 3` epochs) → `SAVE AND EXIT` → `db-helper.ts adjudicate --run <runId>` → `assertCleanRun(..., { scenario: 'standard', minEpochs: 3, minTicks: 600, requireVerdictPass: true })`.
   - **`pause-visibility`:** Start Run 2 (`NEW RUN`) → play ~12s → press `Escape` (pause menu open) and wait 3.5s → press `Escape` (resume) → play ~12s → `switchToBlankTabAndBack(browserCdp, pageTargetId, 3500)` (genuine `visibilitychange` `pause_start("hidden")` → `pause_end`) → play remaining ~15s until `>= 3` tick epochs → `SAVE AND EXIT` → `adjudicate` → `assertCleanRun(..., { scenario: 'pause-visibility', minEpochs: 3, minTicks: 600, requireServerPauseMs: true, requireVerifiedStopMs: true, expectedParentRunId: run1.id, expectedSeq: 2, requireVerdictPass: true })`.
   - **`continue-midrun`:** Choose `CONTINUE` on Hero Select (if available, else start Run 3 on saved hero) → play ~12s → press `KeyC` (open Character/Inventory screen), pause 800ms, press `Escape` (close) → play ~8s → press `KeyO` (open Mercenary panel, exercising `openMerc` / `hirelings` / `mercGear` parity!), pause 800ms, press `Escape` (close) → play remaining ~18s until `>= 3` epochs → `SAVE AND EXIT` → `adjudicate` → `assertCleanRun(..., { scenario: 'continue-midrun', minEpochs: 3, minTicks: 600, expectedParentRunId: run2.id, expectedSeq: 3, requireVerdictPass: true })`.

5. **Teardown & JSON Summary:**
   - In `finally`: save failure screenshot if `!summary.ok` (or always if `--keep-artifacts`), close Chrome, kill `serve.mjs` and `d2-private-server` (`SIGTERM` + `SIGKILL` fallback), delete `work/playtest-<ts>/` only when `summary.ok && !keepArtifacts`.
   - Print compact JSON summary to stdout and exit `0` iff `summary.ok === true`.

#### Step 2.2: Run Verification Suites

1. **Unit tests:**
   ```sh
   node --test tools/browser/test/playtest-assert.test.mjs
   ```
2. **Existing browser tests regression check:**
   ```sh
   node --test tools/browser/test/ws-client-suite.test.mjs
   ```
3. **Full live E2E playtest:**
   ```sh
   node tools/browser/playtest/run-recording.mjs
   ```
   - Confirm exit code `0` and inspect the JSON output:
     - Every scenario (`standard`, `pause-visibility`, `continue-midrun`) has `ok: true`
     - `epochs >= 3`, `ticks >= 600`, `measuredHz` in `[21, 33]`
     - `tamperSignals === null`, `serverFlags === null`, `rankedEligible === 1`, `forceServerVerify === 0`, `softFlagScore === 0`
     - `verdictOutcome === 'pass'`
     - `pause-visibility` has `serverPauseMs > 0` and `verifiedStopMs > 0`
     - `consoleErrors: []`, `uncaughtErrors: []`
   - **If a live scenario fails due to a genuine game/server false flag:** DO NOT weaken assertions and DO NOT edit game/server code—stop, keep artifacts, and report full failure details to the user.

#### Step 2.3: Scoped Local Commit (Only When All Tests Pass)

Check `git status -s` and stage **only** the files created/modified by this plan:
```sh
git add \
  tools/browser/playtest/db-helper.ts \
  tools/browser/playtest/assert-run.mjs \
  tools/browser/playtest/cdp-browser.mjs \
  tools/browser/playtest/opfs-seed.mjs \
  tools/browser/playtest/run-recording.mjs \
  tools/browser/test/playtest-assert.test.mjs \
  .opencode/commands/playtest-runs.md \
  package.json
git diff --staged --stat
git commit -m "test(browser): add local E2E playtest harness for run recording and anti-cheat verification"
```
**STOP before pushing or deploying.**

---

### Wave 3 — Independent End-of-Plan Code & Verification Review (`W5-reviewer`)

Spawn a fresh **read-only** reviewer agent (`W5-reviewer`) with no implementation bias to audit the finished work:

1. **Inspect commit & working tree:**
   - Run `git show --stat HEAD` and `git show HEAD` in `/Users/smurf/games/d2-survivors-web`.
   - Run `git status -s` in `/Users/smurf/games/d2-survivors-web`, `/Users/smurf/games/d2-private-server`, and `/Users/smurf/games/d2-replay`.
2. **Audit Checklist (every item must pass):**
   - [ ] **No unrelated files committed:** Only the 8 plan files above appear in `git show --stat HEAD`; zero pre-existing modified/untracked files were swept in; zero changes in `d2-private-server` or `d2-replay`.
   - [ ] **Zero tamper / authentic browser control:** No code in `tools/browser/playtest/` patches `requestAnimationFrame`, `performance.now`, `WeakMap.prototype.get`, `Storage.prototype.setItem`, `CanvasRenderingContext2D.prototype.drawImage`, or injects `<script>` tags into `/play/`.
   - [ ] **Strict server enforcement:** `run-recording.mjs` runs `d2-private-server` with `D2S_INVARIANTS_MODE=enforce`, real `D2S_D2_DIR`, exact `replay.lock.json` `build`, and real `adjudicateRun` verification (never mocked or skipped).
   - [ ] **Complete anti-cheat assertions:** `assert-run.mjs` checks `tamper_signals_json`, `server_flags_json`, `ranked_eligible`, `force_server_verify`, `invalidated_by`, `measured_hz` (`[21, 33]`), `account_signals`, contiguous verified `run_epochs`, `run_acts`, `items_at_end`, `verdict_outcome === 'pass'`, and zero rollback entries in `audit_log`.
   - [ ] **Pause & mid-run edge cases genuinely exercised:** `pause-visibility` triggers real `server_pause_ms > 0` (via real tab switch) and `verified_stop_ms > 0` (via real Esc pause); `continue-midrun` exercises `CONTINUE` + `C` (Character) + `O` (Mercenary) panels + lineage chaining.
   - [ ] **Clean teardown & safety:** Chrome, `serve.mjs`, and `d2-private-server` are always torn down in `finally` and on `SIGINT`/`SIGTERM`; warm Bun worker is shut down cleanly in `db-helper.ts`; no temp DB leaked on pass unless `--keep-artifacts`.
   - [ ] **Verified test evidence:** `node --test tools/browser/test/playtest-assert.test.mjs` passes 100%, and `node tools/browser/playtest/run-recording.mjs` exited `0` with all 3 scenarios `ok: true` and `verdictOutcome: "pass"`.
   - [ ] **OpenCode command ready:** `.opencode/commands/playtest-runs.md` has valid frontmatter, accurate CLI path/flags, and clear failure-triage instructions.
   - [ ] **No remote push or live deploy occurred.**
3. **Review Outcome Handling:**
   - If `W5-reviewer` returns **FAIL** with any blocking finding → Coordinator fixes the finding, re-runs unit tests + live E2E playtest, updates the local commit, and re-runs `W5-reviewer` until **PASS**.
