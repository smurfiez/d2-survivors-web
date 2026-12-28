# Wave 3 — Phase 2 (`ServerWithShadow`) → Auto-Phase 3 (`PeerOffload`) Autoscaler, Hardening & 3-Repo Lock *(Milestone 1: `20261224.1-fork.1`)*

> **4 parallel cards** across `d2-private-server` and `d2-survivors-web`.  
> **Clean Hard Cutover:** Pull leases return `403 push_only`, legacy HTTP run endpoints return `426 ws_required`, and `kit.lock.json` is replaced by 3-repo `replay.lock.json`.

---

## Card `W3A-autoscaler`

- **Repo:** `/Users/smurf/games/d2-private-server`
- **Write Scope:**
  - `src/replay/autoscaler.ts` *(new)*
  - `test/autoscaler.test.ts` *(new)*
- **DO NOT TOUCH:** `src/replay/adjudicator.ts`, `src/ws-game.ts`, `src/config.ts`

### Implementation Steps
1. Create `src/replay/autoscaler.ts` exporting:
   ```ts
   export const MODE_PHASE2 = 'phase2_server_shadow';
   export const MODE_PHASE3 = 'phase3_peer_offload';
   export function createAutoscaler(opts?: { now?: () => number; maxDuty?: () => number; minAsns?: () => number })
   // -> { mode(), recordJobRuntime(ms), dutyUtilization(), nextPacerDelayMs(), evaluate(signals), snapshot() }
   export function pickFairAdjudicationJob<T extends { account_id: string; reason: string; requested_at: number; force_server_verify?: number }>(
     pendingRows: readonly T[],
     recentAccountCounts: Map<string, number>,
   ): T | null
   ```
2. Exact state-machine rules:
   - Starts in `MODE_PHASE2`.
   - Accepts live `duty60s` from `warmWorkerStats().duty60s` (or local rolling 60s window) vs `verifyMaxDuty()` (`0.35`).
   - **`PHASE2 -> PHASE3`** ONLY when `(queueDepth >= 15 || waitP95Ms >= 120_000 || dutyUtil >= 0.90 * maxDuty)` holds continuously for `>= 60_000 ms` **AND** `trustedOnlineAsns >= autoscaleMinAsns()` (`30`).
   - **`PHASE3 -> PHASE2`** immediately when `trustedOnlineAsns < 25`, OR when `queueDepth <= 3 && dutyUtil <= 0.50 * maxDuty` holds continuously for `>= 300_000 ms` (5-min hysteresis).
   - `nextPacerDelayMs()`: computes sleep delay to keep server replay worker duty `<= verifyMaxDuty()` (`0.35`).
   - `pickFairAdjudicationJob`: strict tier priority:
     1. `top_k` / `force_server_verify === 1` / `item_origin` / `chase_item`
     2. `disputed` / `flagged` / `reaudit`
     3. `phase2_server` / `sample`
     Within each tier, pick lowest `recentAccountCounts.get(account_id) ?? 0`, breaking ties by oldest `requested_at`.
3. Write `test/autoscaler.test.ts` covering sybil floor `< 30` blocking Phase 3, 60s sustained pressure transition, immediate drop at `< 25` ASNs, 5-min cool-down hysteresis, duty pacer delay, and fair round-robin starvation prevention.

### Verify
```bash
cd /Users/smurf/games/d2-private-server && bun test test/autoscaler.test.ts
```

---

## Card `W3B-adjudicator`

- **Repo:** `/Users/smurf/games/d2-private-server`
- **Write Scope:**
  - `src/replay/adjudicator.ts` *(ported from `.mjs` + extended)*
  - `test/adjudicator-autoscaler.test.ts` *(new)*
- **DO NOT TOUCH:** `src/replay/autoscaler.ts`, `src/api/replays.ts`, `src/index.ts`

### Implementation Steps
1. Port `src/replay/adjudicator.mjs` → `src/replay/adjudicator.ts` onto `bun:sqlite` + `@d2s/replay/bun-pool`:
   - Wire `createAutoscaler()`, `pickFairAdjudicationJob()`, `nextPacerDelayMs()`, and live `warmWorkerStats().duty60s`. Export `getAutoscaler()`.
   - Permanently route **Top-100** (`adjudicateTopK() = 100`) and any run with `runs.force_server_verify = 1` (e.g., silent tamper signals or micro-pause flags) to server-side verification.
   - Implement `gradeShadowVotes(db, runId, serverOutcome)`:
     - Grades all `replay_votes WHERE run_id = ? AND is_shadow = 1` against server ground truth.
     - **Bitflip tolerance:** On a trusted worker's **first** mismatch against ground truth, set `validator_stats.quarantined_until = now + 86400_000` and `quarantine_canaries_left = 3` (must pass 3 hidden canaries to recover). On a second mismatch or any failed canary, permanently ban (`shadow_banned = 1`, `slashes++`) and re-queue every run that worker previously approved!
   - Implement `enqueueDelayedReaudits(db, now)`: periodically schedules background re-audits (`job_kind = 'reaudit'`) for finalized Top-100 runs.
   - Accept `{ onRunFinalized, onSaveRestored }` callbacks to emit instant `/ws-game` pushes upon verification completion or lineage rollback.
2. Write `test/adjudicator-autoscaler.test.ts` covering Top-100 permanent server routing, `force_server_verify = 1` routing, bitflip 3-canary quarantine vs permanent ban + retroactive re-audit, and WS push callbacks.

### Verify
```bash
cd /Users/smurf/games/d2-private-server && bun test test/adjudicator-autoscaler.test.ts
```

---

## Card `W3C-replays-lb-cutover`

- **Repo:** `/Users/smurf/games/d2-private-server`
- **Write Scope:**
  - `src/api/replays.ts`, `src/api/leaderboard.ts`, `src/api/runs.ts` *(ported from `.mjs`)*
  - `src/replay/{quorum,canary,job,claim,proof}.ts` *(ported from `.mjs`)*
  - `test/replays-push.test.ts` *(new)*, `test/leaderboard-lineage.test.ts` *(new)*
- **DO NOT TOUCH:** `src/replay/{autoscaler,adjudicator,verify}.ts`, `src/api/ws-runs.ts`, `src/app.ts`

### Implementation Steps
1. **`src/api/replays.ts` & `src/replay/{quorum,canary}.ts`:**
   - Enforce `pushOnlyLeases()` (`true`): HTTP `POST /v1/replays/lease` returns `403 { error: 'push_only' }`.
   - Export `issuePushedLease(db, { accountId, ipBucket, ipSubnet, asn, engineFamily, mode })` serving blinded `initial | shadow | canary | reaudit` jobs:
     - Inject 10–15% hidden blinded canaries (known-cheated + known-good).
     - Quarantined workers (`quarantine_canaries_left > 0`) receive **canaries only** until all 3 pass.
     - **ASN & `/24` Subnet Separation:** Never assign a run to a verifier matching the runner's `account_id`, `ip_bucket`, `ip_subnet`, or `asn`, nor two verifiers sharing the same `ip_subnet` or `asn`.
   - Export `handlePushedVerdict` / `handlePushedDrop` for `ws-game.ts`.
2. **`src/replay/claim.ts` & `src/replay/job.ts`:**
   - **Item Provenance Validation:** Check every end-of-run item in `item_states` traces to a valid `provenance_id` (`run:* | craft:* | gamble:* | legacy:*`) and reject any duplicate `unique_item_uid` across items/saves (`verdict_outcome = 'fail'`, `forged_item_provenance`).
   - **Tiered Silent Enforcement:** Hard proofs (replay mismatch, forged provenance, slow-mo pace violation, failed canary) immediately refuse/hide/ban; soft signals (`tamper_signals_json`, micro-pause excess) keep `force_server_verify = 1` + `shadow_flagged_at` without sending detection hints to client.
3. **`src/api/leaderboard.ts` & `src/api/runs.ts` (Clean Hard Cutover):**
   - `leaderboard.ts`: enforce `lineage_verified = 1` unconditionally on public ranked boards (keep `is_legacy = 1` snapshots and owner-only pending view intact); exclude `account_signals.shadow_flagged_at IS NOT NULL` accounts from public Top-100.
   - `runs.ts`: hard-cutover all legacy HTTP run endpoints (`POST /v1/run/:mode/{start,batch,end}`) to return `426 { error: 'ws_required' }`!
4. Write `test/replays-push.test.ts` and `test/leaderboard-lineage.test.ts` testing `403 push_only`, `426 ws_required`, ASN + `/24` verifier exclusion, canary-only quarantine, duplicate `unique_item_uid` rejection, and `lineage_verified = 1` + shadow-flag exclusion on Top-100.

### Verify
```bash
cd /Users/smurf/games/d2-private-server && bun test test/replays-push.test.ts test/leaderboard-lineage.test.ts
```

---

## Card `W3D-lock-ops-systemd`

- **Repos:** `/Users/smurf/games/d2-private-server`, `/Users/smurf/games/d2-survivors-web`
- **Write Scope:**
  - `d2-private-server/bin/check-repo-sync.ts` *(new — replaces `check-sister-sync.mjs`)*
  - `d2-private-server/bin/sync-replay-lock.ts` *(new — replaces `sync-replay-kit.mjs`)*
  - `d2-private-server/deploy/d2s-bun.service` *(new Bun systemd unit for `smurf-sg-1`)*
  - `d2-survivors-web/tools/browser/lib/build-src.mjs`
  - `d2-survivors-web/tools/browser/lib/build-web.mjs`
  - `d2-survivors-web/tools/browser/deploy/pages/deploy.sh`
  - `d2-survivors-web/tools/browser/test/build-web.test.mjs`
- **DO NOT TOUCH:** `d2-survivors-web/src/*`, `d2-private-server/src/*`

### Implementation Steps
1. Create `d2-private-server/bin/sync-replay-lock.ts`:
   - Runs `bun run src/runtimes/buildRuntimes.ts` in `../d2-replay`, computes `replay.lock.json` (`build`, `replayCommit`, `workerSha256`, `protocolSha256`, `guardsSha256`, `lockId`), writes it identically to `d2-private-server/replay.lock.json` and `d2-survivors-web/replay.lock.json`, and invokes `check-repo-sync.ts`.
2. Create `d2-private-server/bin/check-repo-sync.ts`:
   - Verifies byte/SHA-256 parity across all 3 repos for: `replay.lock.json`, `d2-replay/dist/browser-worker.js`, `ws-game-protocol.{ts,js}` constants, `signaling-core`, `protocol-vectors.json`, and (in Wave 4) `anticheatGuards.ts`.
3. Update `d2-survivors-web/tools/browser/lib/build-src.mjs` & `build-web.mjs`:
   - Copy pre-bundled `../d2-replay/dist/browser-worker.js` to `work/dist/replay-worker.js` → `work/build/web/shim/replay-worker.js` (retiring the 11.3 MB `work/build/web/kit/` tree from Cloudflare Pages!).
   - Verify `replay.lock.json` by default (`--no-verify-kit` replaced by `--no-verify-lock` for local tests only; `deploy.sh` ALWAYS verifies lock!).
   - Keep `assertOutputSafety`, `assertShimRelativeImports`, placeholder checks, and `window.__d2LockId` injection.
4. Create `d2-private-server/deploy/d2s-bun.service`:
   - Hardened systemd service running `/usr/local/bin/bun run /srv/d2/d2s/src/index.ts` as non-root `d2s` user, `EnvironmentFile=/etc/d2s-online.env`, `Restart=on-failure`, memory/FD limits.
5. Update `tools/browser/test/build-web.test.mjs` for `replay.lock.json` + `/shim/replay-worker.js`.

### Verify
```bash
cd /Users/smurf/games/d2-private-server && bun run bin/sync-replay-lock.ts && bun run bin/check-repo-sync.ts
cd /Users/smurf/games/d2-survivors-web && node --test tools/browser/test/build-web.test.mjs
```

---

## Gate 3 (Milestone 1 Gate — `20261224.1-fork.1`)

**Integrator Wiring (`d2-private-server/src/index.ts` & `src/app.ts`):**
1. Link `ws-game.ts` ↔ `adjudicator.ts` (`getAutoscaler`, `trustedOnlineAsnCount`, `onRunFinalized`, `onSaveRestored`, `enqueueDelayedReaudits`) and `replays.ts` (`issuePushedLease`, `handlePushedVerdict`, `handlePushedDrop`).
2. Delete deprecated `kit.lock.json`, `bin/check-sister-sync.mjs`, and `bin/sync-replay-kit.mjs`.
3. Run full 3-repo Milestone 1 verification:
   ```bash
   cd /Users/smurf/games/d2-replay && bun run typecheck && bun test && bun run src/runner/replay/bench.ts --dir work/golden-replays --runner static --trace --against work/baseline-oracle.json
   cd /Users/smurf/games/d2-private-server && bun run typecheck && bun test && bun run bin/check-repo-sync.ts
   cd /Users/smurf/games/d2-survivors-web && node tools/browser/lib/build-src.mjs --build 20261224.1-fork.1 && node tools/browser/lib/build-web.mjs --api-base https://d2s-api.smurfiez.com --build 20261224.1-fork.1 && npx tsc && node --test tools/browser/test/ && node --test tools/electrobun/test/
   ```
**Milestone 1 Pass Criteria:** 100% bit-exact parity vs `baseline-oracle.json`, 0 drift in `check-repo-sync.ts`, 0 errors across all 3 repos.
