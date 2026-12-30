# Fix `verdict.goldDelta` Unbanked Gold Parity, Disconnect Tolerance, & Complete E2E Playtest — Swarm Implementation Plan

> **Target Build ID:** `20261230.1` (keep existing unreleased numeric `YYYYMMDD.N` build ID; re-sync `replay.lock.json` to the new `d2-replay` commit)
> **Stop Boundary:** Scoped local commits across `d2-replay`, `d2-private-server`, and `d2-survivors-web` + lockstep `replay.lock.json` sync (`29/29 checks clean`) + all 3 live E2E playtest scenarios passing + passing independent Wave 3 review. **Do NOT push to any remote and do NOT deploy to live servers or Cloudflare Pages.**
> **Execution Mode:** Swarm-friendly (2 parallel workers in Wave 1 with disjoint repo ownership → sequential lockstep sync, full tests, live 3-scenario E2E playtest, & scoped commits in Wave 2 → independent read-only reviewer in Wave 3).

---

## 1. Incident & Root Cause Summary

The live E2E playtest (`tools/browser/playtest/run-recording.mjs`) on `d2-survivors-web` `5878fd3` / `d2-replay` `cb197e5` caught a genuine false-ban bug on normal `SAVE AND EXIT` with unbanked gold:

- Run `r_29b548b5-653a-42f1-b95d-f0d85c048379` (952 ticks, 6 epochs, `measuredHz: 29.85`) achieved clean replay agreement (`parted: null`, `agreed: [1]`, `faults: []`, `verdict.gold: 27`), yet failed adjudication with `gold_delta_mismatch` (`expected 27 actual 0`) + `forged_gold_delta` (`expected 0 actual 27`), triggering rollback invalidation, `confirmedCheats: 2`, and `standing: "banned"`.

### Confirmed Bugs

1. **`d2-replay` computes `verdict.goldDelta` from unbanked `finalSave.gold` instead of `finalGame.carriedGold()`:**
   - On `SAVE AND EXIT`, the live client's `leaveRun()` (`d2-survivors-web/src/game/Game.ts:13318`) calls `bankGold(false)` → `purse.ended(save, world)` (`runSave.ts:380`), banking unbanked run gold into `save.gold` and emitting `finish_patch_json: [{ path: ["gold"], value: 27 }]`.
   - The replay never simulates `leaveRun()`/`bankGold()`, so `finalGame.save.gold` remains `0` while `finalGame.carriedGold()` returns `27` (which `play.ts:864` already uses for `verdict.gold` per HOR-7090).
   - Commit `c9a1d12` changed `d2-replay/src/runner/replay/play.ts:1064-1066` to `endGold - startGold` using `finalSave.gold` instead of `finalGame.carriedGold()`.
   - Using `finalGame.carriedGold()` is exact across every clean ending:
     - **Softcore `SAVE AND EXIT` (`quit`):** `purse.live === true` → `carriedGold() === finalSave.gold + unbanked` (matches banked end save, including signed negative delta when mid-run spending exceeds pickups).
     - **Softcore `death` / `won`:** `Game.update` already called `bankGold()` → `purse.live === false` → `carriedGold() === finalSave.gold`.
     - **Hardcore `death`:** `Game.update` already called `purse.lost(world)` → `purse.live === false, world.gold = 0` → `carriedGold() === finalSave.gold` (unbanked gold dies with her).

2. **`d2-private-server` `verdictSaveMismatch` rejects unbanked gold on abrupt disconnects:**
   - In `/Users/smurf/games/d2-private-server/src/replay/claim.ts:465-470`, `Math.abs(actual - endGoldDelta) > 1e-6` requires exact equality even when a client abruptly disconnected (`end_reason` in `['left', 'abandoned_disconnect', 'run_over']`) before `bankHidden`/`bankGold` could send a finish patch.
   - In that ungraceful disconnect case, the player's saved `endGoldDelta` (banked only) is legitimately `<= verdict.goldDelta` (carried = banked + unbanked). Allowing `endGoldDelta <= actual + 1e-6` strictly for ungraceful endings prevents false `gold_delta_mismatch` flags while still rejecting any forged gold gain (`endGoldDelta > actual + 1e-6`) and keeping exact equality for `quit`, `death`, and `won`.

---

## 2. Hard Guardrails (Read Before Starting)

1. **NEVER run `git add -A` or `git add .`** in `d2-survivors-web` or `d2-private-server`! Both repos have pre-existing unrelated modified/untracked files. Stage **only** the exact files listed in Wave 2.
2. **Strict Wave 2 ordering (required by `bin/sync-replay-lock.ts` and `bin/check-repo-sync.ts`):**
   - Commit `d2-replay` **first** so `git rev-parse --short HEAD` in `d2-replay` points to the new commit before syncing `replay.lock.json`.
   - Keep `d2-survivors-web/public/changelog.json[0].build === "20261230.1"` (do not bump to `.2`).
   - Run `D2S_BUILD=20261230.1 bun run bin/sync-replay-lock.ts` and `bun run bin/check-repo-sync.ts` from `/Users/smurf/games/d2-private-server`.
3. **Strict playtest integrity:**
   - **Never weaken assertions** in `tools/browser/playtest/assert-run.mjs` or `tools/browser/playtest/run-recording.mjs`.
   - If the live 3-scenario playtest (`standard`, `pause-visibility`, `continue-midrun`) uncovers a *different* genuine false flag in `pause-visibility` or `continue-midrun`, **stop**, keep artifacts under `work/playtest-*/`, and report the exact DB/verdict/screenshot diagnostics instead of committing broken playtest results.
4. **No remote push, no live deploy, no editing production DB.**

---

## 3. Swarm Topology & File Ownership

```mermaid
flowchart TD
    subgraph Wave1["Wave 1: Parallel Workers (Disjoint Repos)"]
        W1["W1-replay\nd2-replay/src/runner/replay/play.ts\nd2-replay/tests/goldDelta.test.ts"]
        W2["W2-server\nd2-private-server/src/replay/claim.ts\nd2-private-server/test/m2-verdict.test.ts"]
    end

    W1 --> Wave2
    W2 --> Wave2

    Wave2["Wave 2: Coordinator (Sequential)\n1. Commit d2-replay\n2. Sync replay.lock.json (D2S_BUILD=20261230.1) & check-repo-sync (29/29)\n3. Run unit tests across all 3 repos\n4. Run live 3-scenario E2E playtest (standard, pause-visibility, continue-midrun)\n5. Scoped local commits in d2-private-server & d2-survivors-web"]
    Wave2 --> Wave3["Wave 3: W3-reviewer (Read-Only)\nAudit all 3 commits, check-repo-sync, playtest hygiene & live E2E evidence -> PASS / FAIL"]
```

| Worker | Repo | Exclusive Write Ownership |
| :--- | :--- | :--- |
| `W1-replay` | `/Users/smurf/games/d2-replay` | `src/runner/replay/play.ts`, `tests/goldDelta.test.ts` (new) |
| `W2-server` | `/Users/smurf/games/d2-private-server` | `src/replay/claim.ts`, `test/m2-verdict.test.ts` |
| `Coordinator` | All 3 repos | Wave 2 lockstep `replay.lock.json` sync, full test + live E2E playtest verification, scoped local commits, Wave 3 fixups if needed |
| `W3-reviewer` | All 3 repos | **Read-only** final code & test review |

---

## 4. Detailed Task Specifications

### Wave 1 — Parallel Workers

---

#### Task W1-replay: Use `finalGame.carriedGold()` for `verdict.goldDelta` (`/Users/smurf/games/d2-replay`)

1. **Edit `/Users/smurf/games/d2-replay/src/runner/replay/play.ts` (around lines 1064–1066):**
   - Replace:
     ```ts
     const startGold = Number((start as { gold?: unknown } | null)?.gold ?? 0) || 0;
     const endGold = Number((finalSave as { gold?: unknown } | null)?.gold ?? 0) || 0;
     verdict.goldDelta = endGold - startGold;
     ```
   - With:
     ```ts
     const startGold = Number((start as { gold?: unknown } | null)?.gold ?? 0) || 0;
     // Match tally() (HOR-7090): SAVE AND EXIT banks unbanked run gold outside the input log, so use
     // carriedGold() (bank + live unbanked gold). After death/won/HC-lost, purse.live is false so
     // carriedGold() equals finalSave.gold.
     const rawEndGold = typeof finalGame?.carriedGold === 'function'
       ? finalGame.carriedGold()
       : (finalSave as { gold?: unknown } | null)?.gold;
     const endGold = Number(rawEndGold ?? 0) || 0;
     verdict.goldDelta = endGold - startGold;
     ```

2. **Create `/Users/smurf/games/d2-replay/tests/goldDelta.test.ts`:**
   - Mirror the lightweight `replayJob` harness pattern from `tests/offerSeedConsume.test.ts` (`vi.mock('../src/runner/harness/headless/boot.ts', ...)` + `fakeLoader`).
   - Cover all 5 cases:
     1. **Unbanked `SAVE AND EXIT` gold:** `start.gold = 0`, `finalGame.save.gold = 0`, `finalGame.carriedGold = () => 27` → asserts `verdict.gold === 27` and `verdict.goldDelta === 27`.
     2. **Signed negative delta (mid-run spend + unbanked pickup):** `start.gold = 500`, `finalGame.save.gold = 100` (spent 400), `finalGame.carriedGold = () => 127` (+27 unbanked) → asserts `verdict.goldDelta === -373`.
     3. **Already-banked ending (Softcore `death`/`won`):** `start.gold = 10`, `finalGame.save.gold = 60`, `finalGame.carriedGold = () => 60` (`purse.live === false`) → asserts `verdict.goldDelta === 50`.
     4. **Hardcore death (unbanked gold lost):** `start.gold = 100`, `finalGame.save.gold = 100`, `finalGame.carriedGold = () => 100` (`purse.lost` zeroed `world.gold`) → asserts `verdict.goldDelta === 0`.
     5. **Fallback when `carriedGold` is absent:** `start.gold = 10`, `finalGame.save.gold = 35`, no `carriedGold` method → asserts `verdict.goldDelta === 25`.

3. **Worker Verification (`W1-replay`):**
   ```sh
   cd /Users/smurf/games/d2-replay && npm run typecheck && npx vitest run tests/goldDelta.test.ts tests/offerSeedConsume.test.ts tests/offerEpochSeeds.test.ts
   ```

---

#### Task W2-server: Disconnect Tolerance in `verdictSaveMismatch` (`/Users/smurf/games/d2-private-server`)

1. **Edit `/Users/smurf/games/d2-private-server/src/replay/claim.ts` (around lines 463–471):**
   - Define `const UNGRACEFUL_END_REASONS = new Set(['left', 'abandoned_disconnect', 'run_over']);` near the top of `claim.ts` (or inside `verdictSaveMismatch`).
   - Update the `goldDelta` check so graceful endings (`quit`, `death`, `won`, or unspecified) still enforce exact equality (`Math.abs(actual - endGoldDelta) <= 1e-6`), while ungraceful disconnects (`left`, `abandoned_disconnect`, `run_over`) allow `endGoldDelta <= actual + 1e-6` (unbanked floor gold lost on crash, never forged upward):
     ```js
     const endGoldDelta = goldOf(end) - goldOf(start);
     const ungracefulEnd = UNGRACEFUL_END_REASONS.has(String(run.end_reason ?? ''));
     if (hasOwn(verdict, 'goldDelta') && verdict.goldDelta !== undefined) {
       const actual = verdict.goldDelta;
       const invalid = typeof actual !== 'number' || !Number.isFinite(actual)
         || (ungracefulEnd ? endGoldDelta > actual + 1e-6 : Math.abs(actual - endGoldDelta) > 1e-6);
       if (invalid) {
         add('goldDelta', endGoldDelta, actual, 'gold_delta_mismatch');
       }
     }
     ```
   - Keep `forged_gold_delta` (`claimedGold > allowedGold + 1e-6`) at lines 537–545 strictly untouched!

2. **Add regression tests in `/Users/smurf/games/d2-private-server/test/m2-verdict.test.ts`:**
   - Verify that for `end_reason = 'abandoned_disconnect'` (and `'left'`, `'run_over'`):
     - `start.gold = 10`, `end.gold = 10` (`endGoldDelta = 0`), `verdict = { gold: 27, goldDelta: 27 }` → **zero** `gold_delta_mismatch` (client crashed before banking 27 unbanked gold).
     - `start.gold = 10`, `end.gold = 40` (`endGoldDelta = 30`), `verdict = { gold: 27, goldDelta: 27 }` → **still fails** with `gold_delta_mismatch` (forged extra gold).
   - Verify that for `end_reason = 'quit'` (graceful `SAVE AND EXIT`):
     - `start.gold = 10`, `end.gold = 37` (`endGoldDelta = 27`), `verdict = { gold: 27, goldDelta: 27 }` → **passes** with `[]`.
     - `start.gold = 10`, `end.gold = 10` (`endGoldDelta = 0`), `verdict = { gold: 27, goldDelta: 27 }` → **still fails** with `gold_delta_mismatch` (exact equality preserved for graceful endings).

3. **Worker Verification (`W2-server`):**
   ```sh
   cd /Users/smurf/games/d2-private-server && bun test test/m2-verdict.test.ts && bun run typecheck
   ```

---

### Wave 2 — Coordinator: Lockstep Sync, Full Tests, Live E2E Playtest, & Scoped Commits

Execute these steps **in exact order**:

1. **Commit `d2-replay` first** (required so `replayCommit` in `replay.lock.json` captures the new commit):
   ```sh
   cd /Users/smurf/games/d2-replay
   npm run typecheck && npm test
   git status -s
   git add src/runner/replay/play.ts tests/goldDelta.test.ts
   git diff --staged --stat
   git commit -m "fix(replay): compute verdict.goldDelta from carriedGold to match SAVE AND EXIT banking"
   ```

2. **Rebuild runtimes & sync `replay.lock.json` across `d2-private-server` and `d2-survivors-web` (keeping `20261230.1`):**
   ```sh
   cd /Users/smurf/games/d2-private-server
   D2S_BUILD=20261230.1 bun run bin/sync-replay-lock.ts
   bun run bin/check-repo-sync.ts
   ```
   - Confirm `29/29 checks clean` and that `replay.lock.json` in both repos has `build: "20261230.1"` and the new `d2-replay` short SHA.

3. **Run unit test suites across all 3 repos:**
   - `d2-replay`: `npm run typecheck && npm test`
   - `d2-private-server`: `bun run typecheck && bun test`
   - `d2-survivors-web`: `node --test tools/browser/test/playtest-assert.test.mjs && node --test tools/browser/test/ws-client-suite.test.mjs`

4. **Run the full 3-scenario live E2E playtest in `/Users/smurf/games/d2-survivors-web`:**
   ```sh
   cd /Users/smurf/games/d2-survivors-web
   node tools/browser/playtest/run-recording.mjs
   ```
   - Confirm exit code `0` and JSON summary shows **all 3 scenarios** (`standard`, `pause-visibility`, `continue-midrun`) with:
     - `ok: true`
     - `epochs >= 3`, `ticks >= 600`, `measuredHz` in `[21, 33]`
     - `tamperSignals: null`, `serverFlags: null`, `rankedEligible: 1`, `forceServerVerify: 0`, `softFlagScore: 0`
     - `verdictOutcome: "pass"` from the real Bun adjudicator
     - `pause-visibility` has `serverPauseMs > 0` and `verifiedStopMs > 0`
     - `consoleErrors: []`, `uncaughtErrors: []`
   - **Guardrail:** If `pause-visibility` or `continue-midrun` hits another genuine game/server false flag, **STOP**, preserve `work/playtest-*/`, do NOT weaken assertions, do NOT commit `d2-survivors-web` playtest files yet, and report full diagnostics!

5. **Scoped local commits in `d2-private-server` and `d2-survivors-web` (ONLY when Step 4 exits `0` — NEVER `git add -A`!):**
   - Check `git diff --staged --stat` before each commit to verify zero pre-existing unrelated files are staged.
   - In `/Users/smurf/games/d2-private-server`:
     ```sh
     git add src/replay/claim.ts test/m2-verdict.test.ts replay.lock.json
     git diff --staged --stat
     git commit -m "fix(replay): tolerate unbanked gold loss on ungraceful disconnects and resync lock"
     ```
   - In `/Users/smurf/games/d2-survivors-web`:
     ```sh
     git add \
       replay.lock.json \
       tools/browser/playtest/db-helper.ts \
       tools/browser/playtest/assert-run.mjs \
       tools/browser/playtest/cdp-browser.mjs \
       tools/browser/playtest/opfs-seed.mjs \
       tools/browser/playtest/run-recording.mjs \
       tools/browser/test/playtest-assert.test.mjs \
       .opencode/commands/playtest-runs.md \
       package.json
     git diff --staged --stat
     git commit -m "test(browser): add local E2E playtest harness and resync replay lock"
     ```
   - **STOP before pushing or deploying.**

---

### Wave 3 — Independent End-of-Plan Code & Verification Review (`W3-reviewer`)

Spawn a fresh **read-only** reviewer subagent (`W3-reviewer`) with zero implementation bias to audit all completed work:

1. **Inspect commits & repo status:**
   - Run `git show --stat HEAD` and `git show HEAD` in `/Users/smurf/games/d2-replay`, `/Users/smurf/games/d2-private-server`, and `/Users/smurf/games/d2-survivors-web`.
   - Run `git status -s` in all 3 repos.
   - Run `cd /Users/smurf/games/d2-private-server && bun run bin/check-repo-sync.ts`.
2. **Audit Checklist (every item must pass):**
   - [ ] `d2-replay/src/runner/replay/play.ts` computes `verdict.goldDelta` from `finalGame.carriedGold()` (with `finalSave.gold` fallback), preserving signed deltas and HC death behavior.
   - [ ] `d2-replay/tests/goldDelta.test.ts` covers unbanked `SAVE AND EXIT`, signed negative spend+pickup, Softcore `death`/`won`, Hardcore `death`, and fallback without `carriedGold`.
   - [ ] `d2-private-server/src/replay/claim.ts` allows `endGoldDelta <= actual + 1e-6` strictly for `['left', 'abandoned_disconnect', 'run_over']`, keeps exact equality for graceful endings (`quit`, `death`, `won`), and preserves strict `forged_gold_delta` rejection.
   - [ ] `d2-private-server/test/m2-verdict.test.ts` tests both ungraceful disconnect acceptance and forged gold rejection, plus graceful exact-equality enforcement.
   - [ ] `bun run bin/check-repo-sync.ts` passes `29/29 checks clean` with `build: "20261230.1"`.
   - [ ] `tools/browser/playtest/*` has zero browser API monkey-patching, zero injected `<script>` tags, strict `D2S_INVARIANTS_MODE=enforce`, unweakened anti-cheat assertions, and clean teardown.
   - [ ] Verified test evidence: unit tests pass across all 3 repos AND `node tools/browser/playtest/run-recording.mjs` exited `0` with all 3 scenarios (`standard`, `pause-visibility`, `continue-midrun`) `ok: true` and `verdictOutcome: "pass"`.
   - [ ] Only the exact plan files were committed in each repo (no pre-existing unrelated files swept in).
   - [ ] No remote pushes or live deploys occurred.
3. **Outcome Handling:**
   - If `W3-reviewer` reports **FAIL** on any blocking item → Coordinator fixes it, re-runs `sync-replay-lock.ts` if `d2-replay` changed, re-runs unit tests + full live E2E playtest, updates commits, and re-runs `W3-reviewer` until **PASS**.
