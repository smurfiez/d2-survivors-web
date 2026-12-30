# Drawless Replay Merc Panel, Spurious `offer_seed_mismatch`, & Zero-Turn Job Log — Swarm Implementation Plan

> **Target Build ID:** `20261230.1` (numeric `YYYYMMDD.N` per `/Users/smurf/games/d2-private-server/docs/versioning.md`)
> **Stop Boundary:** Local commits + lockstep `replay.lock.json` sync + full test verification + end-of-plan independent code review. **Do NOT push to any remote and do NOT deploy to live servers or Cloudflare Pages.**
> **Execution Mode:** Swarm-friendly (disjoint file ownership per worker in Wave 1 → sequential lockstep sync & scoped commits in Wave 2 → independent review in Wave 3).

---

## 1. Incident & Root Cause Summary

Run `r_d033fecc-2e3b-40eb-939a-bfb3064c7f17` (softcore Warlock, Act 2, 5,575 ticks, synced Electrobun client) agreed on all of Act 1 (`agreed: [1]`) and failed at Act 2 tick 4612 with:

- `verdict.parted`: `{ act: 2, tick: 4612, why: "a command failed: no mercGear screen to press wear on" }`
- `verdict.faults`: `["offer_seed_mismatch"]`
- Consequence: server invalidated and rolled back the run as `offer_seed_mismatch`, incrementing `confirmed_cheats` and demoting standing to `unranked`.

### Confirmed Bugs

1. **Drawless replay skips `loadHirelings()` (`d2-replay` + `d2-survivors-web`):**
   - Drawless replay skips `ui.json` (`assets.ui === null` in `/Users/smurf/games/d2-replay/src/runner/harness/headless/env.ts:22,538-541`), while keeping `hirelings.json` in `SIM_ONLY_D2_JSON`.
   - Yet `void loadHirelings().then(...)` is nested inside `if (assets.ui)` in `/Users/smurf/games/d2-replay/src/sim/Game.ts:1851-1857` (and `/Users/smurf/games/d2-survivors-web/src/game/Game.ts:1856-1862`).
   - Result: `this.hirelings` stays `null` in drawless replay → `openMerc('playing')` returns early at `if (!merc || !view || !gear || !info) return;` → `screenActs.get('mercGear')` is never registered → the subsequent `mercGear.wear` command throws `"no mercGear screen to press wear on"`. (`mercDollOn` at `Game.ts:12516` also reads `this.hirelings`.)
   - Additionally, `/Users/smurf/games/d2-replay/src/sim/hirelingArt.ts:198` caches a module-level `loading` promise without `registerResetHook`, and calls `ownPortraits()` (canvas/sprite rendering) even in drawless mode.

2. **Early parting falsely emits `offer_seed_mismatch` (`d2-replay`):**
   - In `/Users/smurf/games/d2-replay/src/runner/replay/play.ts:664-667`, `done()` unconditionally calls `onlineRun?.finalizeOfferSeeds()` even when `verdict.parted`, `error`, or `unplayable` stopped replay early.
   - Unreached future offer seeds (`tick > 4612`) have `entry.used === false`, so `finalizeOfferSeeds()` appends `'offer_seed_mismatch'` to `verdict.faults`.
   - Server `/Users/smurf/games/d2-private-server/src/replay/claim.ts:668-671` checks `verdict.faults` before `verdict.parted`, turning any early parting on a run with later level-ups into a hard-reject `offer_seed_mismatch` cheat strike.

3. **Zero-turn WS batches carrying `log.header` / `log.tail` are dropped (`d2-private-server`):**
   - In `/Users/smurf/games/d2-private-server/src/replay/job.ts:186-199`, `buildJob()` groups segmented WS epochs by `seg.source` and skips `if (item.count === 0) continue;`, discarding any `log.header` or `log.tail` attached to a zero-turn batch (e.g. an Act 1 → Act 2 transition tail sent after turns were flushed).

---

## 2. Hard Guardrails (Read Before Starting)

1. **NEVER run `git add -A` or `git add .`** in `d2-survivors-web` or `d2-private-server`! Both repos have pre-existing unrelated modified/untracked files in the working tree. Stage **only** the exact files modified by this plan.
2. **Strict Wave 2 ordering (required by `bin/sync-replay-lock.ts` and `bin/check-repo-sync.ts`):**
   - Commit `d2-replay` changes **first** so `git rev-parse --short HEAD` in `d2-replay` is the new commit.
   - Ensure `d2-survivors-web/public/changelog.json[0].build === "20261230.1"` **before** running `sync-replay-lock.ts` (because `sync-replay-lock.ts` runs `check-repo-sync.ts` at the end and fails if `changelog.json[0].build` does not match `D2S_BUILD`).
   - Then run `D2S_BUILD=20261230.1 bun run bin/sync-replay-lock.ts` from `/Users/smurf/games/d2-private-server`.
3. **No remote push, no live deploy, no editing production DB.** Stop after local commits + passing tests + passing final review.
4. **Disjoint file ownership in Wave 1:** Each worker edits **only** its assigned files below.

---

## 3. Swarm Topology & File Ownership

```mermaid
flowchart TD
    subgraph Wave1["Wave 1: Parallel Workers (Disjoint Files)"]
        W1["W1-audit (read-only)\nAudit d2-replay drawless/UI gates"]
        W2["W2-replay\nd2-replay fixes + tests"]
        W3["W3-web\nd2-survivors-web Game.ts + changelog.json"]
        W4["W4-server\nd2-private-server job.ts + ws-runs.test.ts"]
    end

    W1 --> Gate15["Wave 1.5 (Coordinator)\nApply any extra sim-affecting drawless fixes from W1-audit"]
    W2 --> Gate15
    W3 --> Gate2
    W4 --> Gate2

    Gate15 --> Gate2["Wave 2 (Coordinator - Sequential)\n1. Commit d2-replay\n2. Run D2S_BUILD=20261230.1 bun run bin/sync-replay-lock.ts\n3. Run full test suites across all 3 repos\n4. Scoped local commits in d2-survivors-web & d2-private-server"]
    Gate2 --> Wave3["Wave 3 (Independent Reviewer Agent)\nAudit commits, diffs, check-repo-sync 29/29, tests -> PASS/FAIL"]
```

| Worker | Repo | Exclusive Write Ownership |
| :--- | :--- | :--- |
| `W1-audit` | `/Users/smurf/games/d2-replay` | **Read-only** (no file edits) |
| `W2-replay` | `/Users/smurf/games/d2-replay` | `src/sim/Game.ts`, `src/sim/hirelingArt.ts`, `src/runner/replay/play.ts`, `tests/offerSeedConsume.test.ts`, `tests/drawlessHirelings.test.ts` (new) |
| `W3-web` | `/Users/smurf/games/d2-survivors-web` | `src/game/Game.ts`, `public/changelog.json` |
| `W4-server` | `/Users/smurf/games/d2-private-server` | `src/replay/job.ts`, `test/ws-runs.test.ts` |
| `Coordinator` | All 3 repos | Wave 1.5 follow-ups (if any), Wave 2 `replay.lock.json` sync + scoped git commits |
| `W5-reviewer` | All 3 repos | **Read-only** final code & test review |

---

## 4. Detailed Task Specs

### Wave 1 — Parallel Workers

#### Task W1-audit: Audit Drawless / `assets.ui` / `SIM_ONLY_D2_JSON` Gates (`d2-replay`, Read-Only)
- **Goal:** Ensure no *other* simulation-affecting loader, panel, or command breaks in drawless replay (`assets.ui === null`, `isDrawless() === true`, `SIM_ONLY_D2_JSON` filter).
- **Inspect:**
  1. All occurrences of `assets.ui`, `this.ui`, `isDrawless` across `/Users/smurf/games/d2-replay/src/sim/`.
  2. All JSON/asset fetches in `/Users/smurf/games/d2-replay/src/sim/` against `SIM_ONLY_D2_JSON` in `/Users/smurf/games/d2-replay/src/runner/harness/headless/env.ts:22`.
  3. All module-level cached promises/state in `loadHirelings` and sibling loaders (`assets.ts`, `hirelingArt.ts`, `tristram`, `warlock`, `scenery`, `catalog`) for missing `registerResetHook` when warm workers reuse the module across runs.
  4. All `SCREEN_CALLS` screens (`levelUp`, `boons`, `gear`, `mercGear`, `town`, `sold`, `resurrect`, `gamble`) to verify none depend on `assets.ui` or skipped visual assets to register `screenActs`.
- **Deliverable:** A concise structured report listing every hit classified as `SAFE (visual/audio only)` vs `BUG (sim/command-affecting)` with exact `file:line` and proposed one-line fix.

---

#### Task W2-replay: Fix Drawless `loadHirelings` & Early-Parted `finalizeOfferSeeds` (`/Users/smurf/games/d2-replay`)

1. **Edit `/Users/smurf/games/d2-replay/src/sim/Game.ts` (around lines 1851–1861):**
   - Move `loadHirelings()` **outside** `if (assets.ui)` so `this.hirelings` always loads in drawless replay (`assets.ui === null`):
     ```ts
     // The mercenaries' rows, names and panel art (HOR-1679), for his panel (HOR-1682) and mercDollOn; loaded
     // even without D2 UI art so drawless replays can still open mercGear and apply hireling doll actions.
     void loadHirelings().then((hirelings) => {
       this.hirelings = hirelings;
       if (hirelings && assets.ui) this.hud.useHirelings(hirelings);
     });
     if (assets.ui) {
       this.hud.useD2Ui(assets.ui);
       useWorldFonts(assets.ui);
       this.actCard = new ActCard(assets.ui);
       this.actCard.onShown = (card) => this.hud.actCardUp(card);
       this.actCard.onHidden = () => this.hud.actCardDown();
     }
     ```

2. **Edit `/Users/smurf/games/d2-replay/src/sim/hirelingArt.ts` (around lines 196–215):**
   - Import `isDrawless` from `./drawless.ts` and `registerResetHook` from `./resetHooks.ts`.
   - Add `registerResetHook(() => { loading = null; });` right next to `let loading: Promise<HirelingsManifest | null> | null = null;`.
   - In `loadHirelings()`, skip `ownPortraits()` when `isDrawless()` is true:
     ```ts
     const portraitsPromise = isDrawless()
       ? Promise.resolve<Partial<Record<HirelingType, string | null>>>({})
       : ownPortraits();
     loading ??= Promise.all([fetchJson<HirelingsManifest>(d2Url('hirelings.json')), portraitsPromise]).then(([manifest, portraits]) => {
     ```

3. **Edit `/Users/smurf/games/d2-replay/src/runner/replay/play.ts` (around lines 662–667):**
   - Only run `onlineRun?.finalizeOfferSeeds()` when the replay finished without early parting, error, or unplayable exit:
     ```ts
     const done = (extra: Partial<ReplayVerdict> = {}) => {
       const merged = { ...verdict, ...extra };
       if (!merged.parted && !merged.error && !merged.unplayable) onlineRun?.finalizeOfferSeeds();
       return { ...merged, ...benchParts(), seconds: (Date.now() - started) / 1000 - verdict.bootSeconds, maxRssMB: maxRssMB() };
     };
     ```
   - Double-check: `verdict.faults` is mutated in-place by `reportOfferFault` (`addFault`), so `merged.faults` already shares the same array reference (or re-read `faults: [...verdict.faults]` if `extra.faults` is absent) — verify that any fault emitted during `validateReplaySeeds` or `nextOfferSeed()` *before* parting is still present in the returned verdict!
   - Also check `play.ts` lines 950–1060 to confirm whether `done()` is called *after* `verdict.parted` is assigned on all early-return paths (lines 904, 922, 938, 991, etc. assign `verdict.parted = ...; return;` inside `booted.play`, then fall through to line 1068 `return done(...)`, so `merged.parted` IS truthy on all early exits!).

4. **Tests in `/Users/smurf/games/d2-replay`:**
   - Update `/Users/smurf/games/d2-replay/tests/offerSeedConsume.test.ts` (and/or add a test covering `replayJob` / `done` behavior when a verdict exits early with `parted !== null`):
     - Verify an early-parted replay with unreached future `offerSeeds` does **not** add `offer_seed_mismatch` to `verdict.faults`.
     - Verify an offer-seed fault that occurred *before* parting (or in `validateReplaySeeds`) is **still** preserved in `verdict.faults`.
     - Verify a non-parted completed replay with leftover unused `offerSeeds` **still** faults `offer_seed_mismatch`.
   - Create `/Users/smurf/games/d2-replay/tests/drawlessHirelings.test.ts`:
     - Verify `loadHirelings()` in drawless mode loads `hirelings.json` without calling canvas/portrait rendering, resets cleanly via reset hooks, and that booting `Game` with `assets.ui = null` populates `game.hirelings` so `openMerc` / `command('merc')` registers `screenActs.get('mercGear')` (preventing `"no mercGear screen to press wear on"`).
   - Run verification in `/Users/smurf/games/d2-replay`:
     ```sh
     npm run typecheck && npx vitest run tests/offerSeedConsume.test.ts tests/offerEpochSeeds.test.ts tests/drawlessHirelings.test.ts
     ```

---

#### Task W3-web: Mirror `loadHirelings()` Parity & Bump Changelog (`/Users/smurf/games/d2-survivors-web`)

1. **Edit `/Users/smurf/games/d2-survivors-web/src/game/Game.ts` (around lines 1856–1866):**
   - Move `void loadHirelings().then(...)` out of `if (assets.ui)` to match `d2-replay/src/sim/Game.ts`:
     ```ts
     // The mercenaries' rows, names and panel art (HOR-1679), for his panel (HOR-1682) and mercDollOn.
     void loadHirelings().then((hirelings) => {
       this.hirelings = hirelings;
       if (hirelings && assets.ui) this.hud.useHirelings(hirelings);
     });
     if (assets.ui) {
       this.hud.useD2Ui(assets.ui);
       useWorldFonts(assets.ui);
       this.actCard = new ActCard(assets.ui);
       this.actCard.onShown = (card) => this.hud.actCardUp(card);
       this.actCard.onHidden = () => this.hud.actCardDown();
     }
     ```
   - Check `/Users/smurf/games/d2-survivors-web/src/game/hirelingArt.ts` — keep `ownPortraits()` normal on web (no drawless flag in web client unless it exists; do not break web Frost Grump portrait).

2. **Edit `/Users/smurf/games/d2-survivors-web/public/changelog.json`:**
   - Prepend a new top entry for `20261230.1` matching the exact schema of existing entries:
     ```json
     {
       "build": "20261230.1",
       "date": "2026-12-30",
       "at": "2026-12-30T00:00:00.000Z",
       "lines": [
         { "kind": "fix", "text": "Equipping gear on your mercenary mid-run no longer fails online replay verification" }
       ]
     },
     ```
   - Run verification in `/Users/smurf/games/d2-survivors-web`:
     ```sh
     npm run typecheck
     ```

---

#### Task W4-server: Preserve Zero-Turn WS Batch `log.header` / `log.tail` in `buildJob()` (`/Users/smurf/games/d2-private-server`)

1. **Edit `/Users/smurf/games/d2-private-server/src/replay/job.ts` (around lines 186–246):**
   - Currently, lines 186–199 drop tagged WS groups whenever `item.count === 0`:
     ```js
     if (item.count === 0) continue;
     ```
   - Change this so zero-turn groups carrying `item.meta.log !== undefined` are still processed in exact chronological order to populate `headers` and `tails`, **without** emitting an empty `sum: null` batch into `job.batches` (which could accidentally set `act.tailFrom = 0` or shift `batch.n`):
     ```js
     if (item.count === 0) {
       if (item.meta.log !== undefined) {
         batchRows.push({ ...batchFromEpochMeta({}, { ...item.meta, act: item.act, count: 0, turnsB64: '' }, 0), _logOnly: true });
       }
       continue;
     }
     ```
   - And in the `for (const row of batchRows)` loop (lines 222–246), after extracting `header` and `tail` from `row.log`:
     ```js
     if (row._logOnly) continue;
     ```
   - Double-check: `actFrom` is unaffected (`count === 0`), `batch.n` is unaffected, `headers` preserves first header per act, `tails` preserves last non-empty tail per act (including a zero-turn tail sent after the last turn of an act!).

2. **Add regression test in `/Users/smurf/games/d2-private-server/test/ws-runs.test.ts`:**
   - Add a test after the existing `buildJob` test (~line 465) where an epoch contains a `source`-tagged `count: 0` segment carrying `log: JSON.stringify({ header: { act: 1, data: 'dh1' } })` (and/or a `count: 0` segment after turns carrying `log: JSON.stringify({ tail: [{ game: 'exitPortal', args: [0] }] })`), verifying:
     - `job.acts[0].header` equals `{ act: 1, data: 'dh1' }` and `job.data === 'dh1'`.
     - `job.acts[0].tail` equals `[{ game: 'exitPortal', args: [0] }]`.
     - `job.batches` still contains only the non-zero turn batch(es) with contiguous `n` starting at 1.

3. **Run verification in `/Users/smurf/games/d2-private-server`:**
   ```sh
   bun test test/ws-runs.test.ts && bun run typecheck
   ```

---

### Wave 1.5 — Coordinator Reconciliation (Conditional)

- Read `W1-audit`'s report.
- If `W1-audit` identifies any genuine `BUG (sim/command-affecting)` in drawless replay:
  - Apply the targeted fix + unit test in `d2-replay` (and mirror in `d2-survivors-web` if applicable).
  - Re-run affected tests before entering Wave 2.

---

### Wave 2 — Sequential Lockstep Sync, Full Verification, & Scoped Local Commits (Coordinator)

Execute these steps **in exact order**:

1. **Commit `d2-replay` first** (required so `replayCommit` in `replay.lock.json` matches `d2-replay` `HEAD`):
   ```sh
   cd /Users/smurf/games/d2-replay
   npm run typecheck && npm test
   git status -s
   git add src/sim/Game.ts src/sim/hirelingArt.ts src/runner/replay/play.ts tests/offerSeedConsume.test.ts tests/drawlessHirelings.test.ts
   # (plus any extra files fixed in Wave 1.5)
   git commit -m "fix(replay): load hirelings in drawless mode and skip finalizeOfferSeeds on early parting"
   ```

2. **Rebuild runtimes & sync `replay.lock.json` across `d2-private-server` and `d2-survivors-web`:**
   - First verify `d2-survivors-web/public/changelog.json[0].build` is `"20261230.1"`.
   - Run:
     ```sh
     cd /Users/smurf/games/d2-private-server
     D2S_BUILD=20261230.1 bun run bin/sync-replay-lock.ts
     bun run bin/check-repo-sync.ts
     ```
   - Confirm output shows `29/29 checks clean` and `lockId` begins with `20261230.1-<new-d2-replay-short-sha>-`.

3. **Run full test suites across all 3 repos:**
   - `d2-replay`: `npm run typecheck && npm test`
   - `d2-private-server`: `bun run typecheck && bun test`
   - `d2-survivors-web`: `npm run typecheck && npx vitest run tests/offerEpochSeeds.test.ts tests/wsRunTransport.test.ts`

4. **Scoped local commits in `d2-survivors-web` and `d2-private-server` (NO `git add -A`!):**
   - Check `git diff --staged` before each commit to verify **zero** pre-existing unrelated modified files are staged.
   - In `/Users/smurf/games/d2-survivors-web`:
     ```sh
     git add src/game/Game.ts public/changelog.json replay.lock.json
     git diff --staged --stat
     git commit -m "fix(game): load hirelings independent of UI art and sync build 20261230.1"
     ```
   - In `/Users/smurf/games/d2-private-server`:
     ```sh
     git add src/replay/job.ts test/ws-runs.test.ts replay.lock.json
     git diff --staged --stat
     git commit -m "fix(replay): preserve zero-turn WS batch logs in buildJob and sync build 20261230.1"
     ```
   - **STOP before pushing or deploying.**

---

### Wave 3 — Independent End-of-Plan Code & Verification Review (`W5-reviewer`)

Spawn a fresh read-only reviewer agent (`W5-reviewer`) with **no implementation assumptions** to audit the completed work:

1. **Diff Inspection:** Run `git show HEAD` in all 3 repos (`/Users/smurf/games/d2-replay`, `/Users/smurf/games/d2-survivors-web`, `/Users/smurf/games/d2-private-server`).
2. **Checklist:**
   - [ ] `d2-replay/src/sim/Game.ts` calls `loadHirelings()` outside `if (assets.ui)` and guards `this.hud.useHirelings(hirelings)` on `assets.ui`.
   - [ ] `d2-replay/src/sim/hirelingArt.ts` resets `loading` via `registerResetHook` and skips `ownPortraits()` when `isDrawless()`.
   - [ ] `d2-replay/src/runner/replay/play.ts` skips `finalizeOfferSeeds()` when `parted`, `error`, or `unplayable` is set, while preserving any earlier `offer_seed_mismatch` / `validateReplaySeeds` faults and still running `finalizeOfferSeeds()` on completed clean replays.
   - [ ] `d2-survivors-web/src/game/Game.ts` mirrors `loadHirelings()` parity and `public/changelog.json[0].build === "20261230.1"`.
   - [ ] `d2-private-server/src/replay/job.ts` preserves `header` and `tail` on `count === 0` tagged WS groups without injecting empty `sum: null` batches into `job.batches` or altering `batch.n`.
   - [ ] `bun run bin/check-repo-sync.ts` in `d2-private-server` passes `29/29 checks clean`.
   - [ ] No pre-existing unrelated files were accidentally committed in `d2-survivors-web` or `d2-private-server`.
   - [ ] No remote pushes or live deploys occurred.
   - [ ] All tests and typechecks pass cleanly.
3. **Verdict Handling:**
   - If `W5-reviewer` reports any blocking issue → Coordinator fixes it, re-runs `sync-replay-lock.ts` if `d2-replay` changed (amending or adding a fixup commit), re-runs tests, and re-runs `W5-reviewer` until **PASS**.

---

## 5. Manual Follow-Up Notes (After Plan Completes — Outside Swarm Scope)

1. Push commits and perform lockstep deploy per `/Users/smurf/games/d2-private-server/docs/versioning.md`:
   - Update `D2S_BUILD=20261230.1` and `D2S_ACCEPT_BUILDS` in `/etc/d2s-online.env` and restart server.
   - Deploy Cloudflare Pages (`tools/browser/deploy/pages/deploy.sh`) immediately after cutover so `lockId` matches.
2. Optionally restore account `6eJah9W8pA26UcMZNKusckVgafRVngvn` (`standing: 'ok'`, clear the false `confirmedCheats` strike / reverse invalidation on `r_d033fecc-2e3b-40eb-939a-bfb3064c7f17`) via admin tools.
