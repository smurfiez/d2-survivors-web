# Wave 5 — Cross-Repo Adversarial QA, Golden Refresh & Hard-Cutover Rollout

> **3 parallel cards** validating every anti-cheat, networking, desktop, and deployment boundary end-to-end before coordinated rollout.

---

## Card `W5A-qa-anticheat`

- **Repo:** `/Users/smurf/games/d2-private-server`
- **Write Scope:**
  - `test/adversarial-bun-suite.test.ts` *(new)*
- **DO NOT TOUCH:** Production source files (if QA exposes a bug, log it clearly for Integrator fix before Gate 5).

### Adversarial Matrix (All 9 Exploit Classes Must Be Tested End-to-End)
1. **Slow-motion & speedhack (`21–33 Hz` pace):** 3+ epochs at `15 Hz` (0.5× Cheat Engine slow-mo) and `45 Hz` (1.5× speedhack) are hard-rejected; tick advance while server-paused returns `run_paused`.
2. **Micro-pause scumming:** `> 4/min` pauses `< 1500 ms` on a ranked Terror run triggers `force_server_verify = 1` + `shadow_flagged_at` without leaking threshold hints in the WS response.
3. **Sticky Act 1 seed-fishing:** Aborting Act 1 at 20s five times in a row yields the **exact same `seed0`**; clearing Act 1, dying, or playing `>= 3 min` unlocks a fresh CSPRNG seed.
4. **Hardcore Alt-F4 idle-tail dead-man's switch:** Unexpected WS disconnect → 60s grace expiry → `simulateIdleTail(180)` → hero dying standing still marks HC run `death`; reconnecting within 60s = 0 strikes; 3 disconnects in 30d = 7-day ranked restriction.
5. **Concurrent `save_rev` item duping:** 2 parallel `town_action` requests with the same `clientRev` apply exactly once and return `409 save_rev_conflict` to the duplicate.
6. **Item provenance forgery:** End-of-run claim carrying an unknown item provenance or duplicate `unique_item_uid` is hard-rejected and rolled back via `lineage.ts`.
7. **Peer-verifier collusion & bitflip tolerance:** Rubber-stamping a hidden cheated canary permanently bans verifier & re-queues approved runs; ASN and `/24` subnet duplicates are rejected; a trusted worker's first single bitflip enters 3-canary quarantine and recovers after 3 canary passes.
8. **Silent client tamper routing:** Non-native `requestAnimationFrame` / foreign `<script>` in `tamperSignals` forces `force_server_verify = 1` with zero client error message.
9. **Milestone 2 lockstep exploit kills:** `illegal_move`, `stale_screen_cmd`, `offer_seed_mismatch`, `epoch_seed_mismatch`, and forged `essences`/`gold` deltas all trigger hard rejection + lineage rollback.

### Verify
```bash
cd /Users/smurf/games/d2-private-server && bun test test/adversarial-bun-suite.test.ts
```

---

## Card `W5B-qa-legacy-ws`

- **Repos:** `/Users/smurf/games/d2-private-server` + `/Users/smurf/games/d2-survivors-web`
- **Write Scope:**
  - `d2-private-server/test/e2e-ws-legacy.test.ts` *(new)*
  - `d2-survivors-web/tools/electrobun/test/prod-hardening.test.mjs` *(new)*
- **DO NOT TOUCH:** Production source files.

### Implementation Steps
1. **`d2-private-server/test/e2e-ws-legacy.test.ts`:**
   - Spins up a real local `Bun.serve` instance on port `0` (`127.0.0.1`) with an in-memory SQLite DB + mock upstream leaderboard server:
     - Runs full Legacy Claim flow (lookup → start → verify SC & HC-only → hijack rejection → partial 500 + resync).
     - Opens real WebSocket to `/ws-game`: first-frame `auth`, gzip `0x01` `epoch_commit`, zip-bomb `> 1 MiB` frame dropped (`1009`), reconnect + `reqId` replay dedup, `worker_ready` → server push `verify_job` → `verify_verdict` → `run_finalized`.
     - Asserts HTTP `POST /v1/replays/lease` → `403 push_only` and HTTP `POST /v1/run/softcore/start` → `426 ws_required`.
2. **`d2-survivors-web/tools/electrobun/test/prod-hardening.test.mjs`:**
   - Verifies production Electrobun config & main process strip DevTools, refuse `--remote-debugging-port`, preserve `sandbox: true`, and wire `replay-bridge` to `@d2s/replay/bun-pool` with `FrameGate`.

### Verify
```bash
cd /Users/smurf/games/d2-private-server && bun test test/e2e-ws-legacy.test.ts
cd /Users/smurf/games/d2-survivors-web && node --test tools/electrobun/test/prod-hardening.test.mjs
```

---

## Card `W5C-rollout-prep`

- **Repos:** `/Users/smurf/games/d2-private-server` + `/Users/smurf/games/d2-survivors-web`
- **Write Scope:**
  - `d2-private-server/deploy/ROLLOUT.md` *(new)*
  - `d2-survivors-web/docs/notes/bun-migration-rollout.md` *(new)*
- **DO NOT TOUCH:** Code files under `src/` or `tools/browser/lib/`.

### Implementation Steps
1. Regenerate `d2-replay/work/golden-replays/` + `work/baseline-oracle-fork2.json` for `20261224.1-fork.2` and verify 100% parity on the winning Bun runtime mode (JIT vs AOT from Gate 1).
2. Write `d2-private-server/deploy/ROLLOUT.md` and `d2-survivors-web/docs/notes/bun-migration-rollout.md` detailing the exact **clean hard-cutover** sequence:
   - Step 1: Online SQLite backup on `smurf-sg-1` (`sqlite3 /srv/d2/d2s/data/d2s.db ".backup /srv/d2/backups/d2s-pre-bun-$(date +%Y%m%d%H%M).db"`).
   - Step 2: Sync `d2-replay` + `d2-private-server` to `smurf-sg-1`, run `bun install --frozen-lockfile`, stop old Node `d2s.service`, enable & start `d2s-bun.service`, verify `/health` reports `build: "20261224.1-fork.2"` and matching `lockId`, verify `/login` Legacy Claim panel and `/ws-game` upgrade.
   - Step 3: Deploy `d2-survivors-web` to Cloudflare Pages (`tools/browser/deploy/pages/deploy.sh --api-base https://d2s-api.smurfiez.com --build 20261224.1-fork.2 --project-name <pages-project>`).
   - Step 4: Tag & release Electrobun desktop builds (macOS arm64/x64, Windows x64, Linux x64) via GitHub Actions with **D2 Survivors by framara** (`https://github.com/framara`) and `LICENSE.txt` attribution intact.
   - Step 5: Smoke-test live browser + Electrobun: OAuth login, Legacy Claim lookup, Softcore/Hardcore run start → 10s epochs → finish → server replay verdict → leaderboard update.

### Verify
```bash
cd /Users/smurf/games/d2-survivors-web
node tools/browser/lib/build-src.mjs --build 20261224.1-fork.2
node tools/browser/lib/build-web.mjs --api-base https://d2s-api.smurfiez.com --build 20261224.1-fork.2
```

---

## Gate 5 (Final Hard-Cutover Release Gate)

All commands must exit `0` with clean git working trees and zero committed secrets or Blizzard files:
```bash
# 1. d2-replay
cd /Users/smurf/games/d2-replay && bun run typecheck && bun test

# 2. d2-private-server
cd /Users/smurf/games/d2-private-server && bun run typecheck && bun test && bun run bin/check-repo-sync.ts

# 3. d2-survivors-web
cd /Users/smurf/games/d2-survivors-web \
  && node tools/project.ts check \
  && npx tsc && npx tsc -p desktop && npx tsc -p online && npx tsc -p online/test \
  && node --test tools/browser/test/ \
  && node --test tools/electrobun/test/ \
  && node --test tools/leaderboard/test/ \
  && node --test reddit/test/ \
  && npx vitest run tests/project.test.ts tests/seo.test.ts tests/noSecrets.test.ts tests/fork-ui.test.ts tests/onlineScreen.test.ts tests/simGuards.test.ts tests/offerEpochSeeds.test.ts
```
Push `d2-replay`, `d2-private-server`, and `d2-survivors-web`, then execute `d2-private-server/deploy/ROLLOUT.md` in lockstep.
