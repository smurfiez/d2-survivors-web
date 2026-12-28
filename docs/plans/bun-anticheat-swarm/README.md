# OpenCode + `deepseek1214flash` Swarm Plan — Full Bun Stack, Max-Speed Replays (JIT vs AOT), Legacy Claim, `/ws-game`, Autoscaler & Anti-Cheat

> **Target Runner:** OpenCode with **`deepseek1214flash`** running parallel subagents in isolated `git worktree` checkouts (one card per worker).  
> **Cutover Strategy:** **Clean hard cutover** — retire Node `better-sqlite3`, `ws`, `vendor/replay-kit/`, and legacy HTTP run endpoints cleanly; deploy `d2-private-server` (Bun), `d2-survivors-web` (Cloudflare Pages), and Electrobun together.  
> **Golden Replays:** Locally generated **synthetic multi-act harness runs** using local D2 data (`D2S_D2_DIR="/Users/smurf/Library/Application Support/D2 Survivors/d2"` — zero SSH or prod DB required).  
> **Explicit Scope Boundary:** Behavioral bot / TAS detection (reaction-time floors, movement entropy, near-miss ratios, grind cadence) is **deferred**.

---

## 1. Repositories & Current Baseline

| Repo | Absolute Path | Baseline Commit | Role |
| :--- | :--- | :--- | :--- |
| **`d2-replay`** | `/Users/smurf/games/d2-replay` | `1717706` | Shared deterministic simulation (`src/sim/`), fast static replay engine, `@d2s/replay/bun-pool`, `@d2s/replay/browser-worker` |
| **`d2-private-server`** | `/Users/smurf/games/d2-private-server` | `66bb5d2` | Native Bun server (`Bun.serve` + `bun:sqlite` + `better-auth`), Legacy Claim, `/ws-game`, `/ws-signal`, Autoscaler, Adjudicator |
| **`d2-survivors-web`** | `/Users/smurf/games/d2-survivors-web` | `5571a2e` | Browser client (Cloudflare Pages), Vite TypeScript game, `/ws-game` shim, Electrobun CEF + Bun desktop shell |

---

## 2. Master Wave DAG (26 Micro-Sized Worker Cards + 6 Integrator Gates)

```mermaid
flowchart TB
    W0I["Wave 0 Integrator: Frozen 00-contracts (db.ts, config.ts, rate-limit.ts, ws-game-protocol)"]
    subgraph W0["Wave 0 (2 Parallel Workers)"]
        W0A["W0A-oracle-synth (d2-replay)"]
        W0B["W0B-bun-auth-db (d2-private-server)"]
    end
    G0["Gate 0: baseline-oracle.json frozen + bun:sqlite/better-auth green"]

    subgraph W1["Wave 1 — Max-Speed d2-replay (5 Parallel Workers)"]
        W1A["W1A-static-runner"]
        W1B["W1B-clock-crypto"]
        W1C["W1C-drawless-pixi"]
        W1D["W1D-monomorphic"]
        W1E["W1E-runtimes"]
    end
    G1["Gate 1: 100% Bit-Exact Trace Parity + Bun JIT vs AOT Showdown"]

    subgraph W2["Wave 2 — Full Bun Server + Legacy Claim + /ws-game + Electrobun (9 Parallel Workers)"]
        W2A["W2A-server-http-account"]
        W2B["W2B-server-auth-lineage"]
        W2C["W2C-server-game-kit"]
        W2D["W2D-ws-hub + HC Idle-Tail"]
        W2E["W2E-ws-runs-pace + Sticky Seeds"]
        W2F["W2F-town-saves + save_rev CAS"]
        W2G["W2G-legacy-claim (BEFORE Autoscaler)"]
        W2H["W2H-web-ws (Browser Shim)"]
        W2I["W2I-electrobun-pool + Prod Strip"]
    end
    G2["Gate 2: Integrator wires index.ts, app.ts, login.ts; retire Node/ws/vendor-kit"]

    subgraph W3["Wave 3 — Phase 2->3 Autoscaler, Hardening & 3-Repo Lock (4 Parallel Workers)"]
        W3A["W3A-autoscaler"]
        W3B["W3B-adjudicator"]
        W3C["W3C-replays-lb-cutover"]
        W3D["W3D-lock-ops-systemd"]
    end
    G3["Gate 3 (Milestone 1: 20261224.1-fork.1): 0 Drift + Full Parity"]

    subgraph W4["Wave 4 — Milestone 2 Lockstep d2/bot Exploit Kills in Shared TS (3 Parallel Workers)"]
        W4A["W4A-sim-guards"]
        W4B["W4B-offer-epoch-seeds"]
        W4C["W4C-server-m2-verdict"]
    end
    G4["Gate 4 (Milestone 2: 20261224.1-fork.2): All Exploits Hard-Rejected"]

    subgraph W5["Wave 5 — Adversarial QA, Golden Refresh & Hard-Cutover Rollout (3 Parallel Workers)"]
        W5A["W5A-qa-anticheat"]
        W5B["W5B-qa-legacy-ws"]
        W5C["W5C-rollout-prep"]
    end
    G5["Gate 5: Coordinated Hard Cutover (smurf-sg-1 Bun + Pages + Electrobun)"]

    W0I --> W0A & W0B --> G0
    G0 --> W1A & W1B & W1C & W1D & W1E --> G1
    G1 --> W2A & W2B & W2C & W2D & W2E & W2F & W2G & W2H & W2I --> G2
    G2 --> W3A & W3B & W3C & W3D --> G3
    G3 --> W4A & W4B & W4C --> G4
    G4 --> W5A & W5B & W5C --> G5
```

---

## 3. Plan Files (Read Order for OpenCode)

1. **[00-contracts.md](./00-contracts.md)** — **Mandatory reference for every worker.** Frozen SQLite DDL, 30 Hz-calibrated config defaults, rate presets, `/ws-game` wire schemas, `@d2s/replay` exports, and `replay.lock.json` schema.
2. **[wave-0-foundation.md](./wave-0-foundation.md)** — Wave 0 Integrator + `W0A-oracle-synth`, `W0B-bun-auth-db` + Gate 0.
3. **[wave-1-replay-speed.md](./wave-1-replay-speed.md)** — `W1A`–`W1E` (5 cards in `d2-replay`) + Gate 1 (Bit-Exact Parity + JIT vs AOT Showdown).
4. **[wave-2-bun-server-ws.md](./wave-2-bun-server-ws.md)** — `W2A`–`W2I` (9 micro-cards across all 3 repos) + Gate 2.
5. **[wave-3-autoscaler-hardening.md](./wave-3-autoscaler-hardening.md)** — `W3A`–`W3D` (4 cards) + Gate 3 (Milestone 1).
6. **[wave-4-milestone2-locks.md](./wave-4-milestone2-locks.md)** — `W4A`–`W4C` (3 cards in shared TS, zero regex patching) + Gate 4 (Milestone 2).
7. **[wave-5-qa-rollout.md](./wave-5-qa-rollout.md)** — `W5A`–`W5C` (3 QA/rollout cards) + Gate 5.

---

## 4. Universal `deepseek1214flash` Worker Guardrails

Paste this preamble into every OpenCode worker prompt (or reference `docs/plans/bun-anticheat-swarm/README.md` §4):

1. **Exclusive Write Lock:** Edit **ONLY** files listed under `Write Scope` in your card. Never edit `src/db.ts`, `src/config.ts`, `src/rate-limit.ts`, `src/index.ts`, `src/app.ts`, `replay.lock.json`, or another card's files.
2. **Exact Frozen Names:** Import and use the exact SQLite columns, config getters, wire message types, and TypeScript exports defined in `00-contracts.md`. Do **not** invent alternative field names.
3. **30 Hz Simulation Law (`TICK = 1 / 30`):** D2 Survivors simulates at **30 ticks/second**, NOT 60 Hz.
   - 10s epoch = **`300` ticks** (`EPOCH_TICKS = 300`).
   - 6s Hardcore idle-tail = **`180` ticks** (`HC_IDLE_TAIL_TICKS = 180`).
   - Unpaused pace band = **`21–33` Hz** (`PACE_MIN_HZ = 21`, `PACE_MAX_HZ = 33`).
4. **Bun Pitfall Cheat Sheet:**
   - `bun:sqlite`: Use `new Database(path)` (no `pragma()` method — run `db.exec('PRAGMA journal_mode = WAL;')`). Use `db.query(sql).get(...)` / `.all(...)` / `.run(...)` (or `db.prepare(sql)` which works similarly). For atomic write transactions use `db.exec('BEGIN IMMEDIATE')` ... `COMMIT` / `ROLLBACK` (do NOT use deferred `BEGIN` for CAS writes!).
   - `Bun.gunzipSync` returns `Uint8Array`; enforce a **streaming/bounded 1 MiB decompression cap** (check `DecompressionStream` or chunked `zlib.createGunzip` with byte counter abort — never blindly `gunzipSync` untrusted frames!).
   - `Bun.CryptoHasher('sha256').update(str).digest('hex')` is synchronous and zero-promise.
   - `Math.random()` Determinism Law (Wave 1 & Wave 4): **NEVER** skip, reorder, or add any call to `Math.random()` in `src/sim/` (`animateCast` and `classArt.ready()` touch RNG/timing — do NOT short-circuit them!).
5. **No Game Files or Secrets:** Never commit Blizzard files, `work/`, `extracted/`, `data/`, `public/d2/`, or `.env*`. Preserve `LICENSE.txt`, `LEGAL.md`, and visible credit to **D2 Survivors by framara** (`https://github.com/framara`).
6. **Mandatory Verification:** Run the card's exact `Verify` command before declaring completion. All tests must pass with zero skipped assertions and zero live external network calls.

---

## 5. Parallel `git worktree` Workflow for OpenCode

For each wave, the Orchestrator creates one worktree per card sharing a repo, spawns parallel OpenCode subagents (`deepseek1214flash`), verifies each branch, merges sequentially at the Gate, and removes worktrees:

```bash
# Example: spawning Wave 1 parallel worktrees inside /Users/smurf/games/d2-replay
REPO=/Users/smurf/games/d2-replay
BASE=/tmp/d2s-worktrees/w1
mkdir -p "$BASE"
for card in w1a-static-runner w1b-clock-crypto w1c-drawless-pixi w1d-monomorphic w1e-runtimes; do
  git -C "$REPO" worktree add -b "swarm/$card" "$BASE/$card" HEAD
  # Symlink node_modules so each worktree runs bun/tsc immediately without reinstall
  ln -s "$REPO/node_modules" "$BASE/$card/node_modules"
done

# At Gate 1: merge all 5 branches back into main (disjoint Write Scopes -> 0 conflicts)
cd "$REPO"
for card in w1a-static-runner w1b-clock-crypto w1c-drawless-pixi w1d-monomorphic w1e-runtimes; do
  git merge --no-ff "swarm/$card" -m "merge: $card"
  git worktree remove --force "$BASE/$card"
  git branch -d "swarm/$card"
done
```

> **Tip for `d2-private-server` & `d2-survivors-web`:** Also symlink `node_modules` (and `work/golden-replays` if needed) into each worktree so `bun test` / `tsc` / `node --test` run with zero setup delay.

---

## 6. Complete Card Index

| Wave | Card ID | Repo | Primary Write Scope | Est. LOC |
| :--- | :--- | :--- | :--- | :--- |
| **0** | `W0-Integrator` | All 3 | `db.ts`, `config.ts`, `rate-limit.ts`, `ws-game-protocol.{ts,js}` | ~450 |
| **0** | `W0A-oracle-synth` | `d2-replay` | `src/runner/replay/bench.ts`, `scripts/gen-golden.ts`, `tests/bench.test.ts` | ~300 |
| **0** | `W0B-bun-auth-db` | `d2-private-server` | `src/auth/better.ts`, `test/bun-foundation.test.ts` | ~200 |
| **1** | `W1A-static-runner` | `d2-replay` | `staticLoader.ts`, `resetState.ts`, `idleTail.ts`, `play.ts` | ~350 |
| **1** | `W1B-clock-crypto` | `d2-replay` | `headless/env.ts`, `saveHash.ts`, `inputLog.ts`, `gearTotals` cache | ~300 |
| **1** | `W1C-drawless-pixi` | `d2-replay` | `pixiDrawless.ts` (41 syms), `drawlessFlag.ts`, `checksum.ts`, audio/view guards | ~380 |
| **1** | `W1D-monomorphic` | `d2-replay` | `effects.ts`, `pickups.ts`, `minions.ts`, `portal.ts`, `Game.ts` factories | ~320 |
| **1** | `W1E-runtimes` | `d2-replay` | `src/runtimes/{browserWorker,bunPool,buildRuntimes}.ts`, `package.json` | ~380 |
| **2** | `W2A-server-http-account` | `d2-private-server` | `src/http.ts`, `src/api/{account,files}.ts` + tests | ~320 |
| **2** | `W2B-server-auth-lineage` | `d2-private-server` | `src/auth/{codes,oauth,session,turnstile}.ts`, `src/lineage.ts` + tests | ~350 |
| **2** | `W2C-server-game-kit` | `d2-private-server` | `src/game/*.ts`, `src/replay/verify.ts` (`@d2s/replay/bun-pool`) + tests | ~320 |
| **2** | `W2D-ws-hub` | `d2-private-server` | `src/ws-game.ts`, `src/signaling.ts` (`Bun.serve` WS + HC 60s/180t idle-tail) | ~380 |
| **2** | `W2E-ws-runs-pace` | `d2-private-server` | `src/api/ws-runs.ts` (10s epochs, sticky Act 1 seeds, pause, 21–33 Hz pace) | ~380 |
| **2** | `W2F-town-saves` | `d2-private-server` | `src/api/saves.ts` (`save_rev` CAS + provenance), `src/api/craft-server.ts` | ~380 |
| **2** | `W2G-legacy-claim` | `d2-private-server` | `src/api/legacy-claim.ts` (Name-Nonce Claim — BEFORE Autoscaler) | ~340 |
| **2** | `W2H-web-ws` | `d2-survivors-web` | `tools/browser/shim/{ws-transport,ws-run-client,online,replay-manager,index}.js` | ~400 |
| **2** | `W2I-electrobun-pool` | `d2-survivors-web` | `tools/electrobun/src/bun/{replay-bridge,index}.ts`, `preload.js`, `electrobun.config.ts` | ~260 |
| **3** | `W3A-autoscaler` | `d2-private-server` | `src/replay/autoscaler.ts` + `test/autoscaler.test.ts` | ~260 |
| **3** | `W3B-adjudicator` | `d2-private-server` | `src/replay/adjudicator.ts` (Top-100, bitflip quarantine, delayed re-audit) | ~340 |
| **3** | `W3C-replays-lb-cutover` | `d2-private-server` | `src/api/{replays,leaderboard,runs}.ts`, `src/replay/{quorum,canary,job,claim}.ts` | ~380 |
| **3** | `W3D-lock-ops-systemd` | All 3 | `replay.lock.json`, `check-repo-sync.ts`, `build-src.mjs`, `build-web.mjs`, `d2s-bun.service` | ~320 |
| **4** | `W4A-sim-guards` | `d2-replay` + `web` | Shared TS `anticheatGuards.ts` (`illegal_move`, `stale_screen_cmd`, strip `__d2game`) | ~280 |
| **4** | `W4B-offer-epoch-seeds` | `d2-replay` + `web` | Commit-reveal `offer_seed` + rolling `epoch_seed` + verdict `essences`/`gold` | ~340 |
| **4** | `W4C-server-m2-verdict` | `d2-private-server` | `src/replay/job.ts`, `src/replay/claim.ts` (M2 faults + essence/gold check) | ~240 |
| **5** | `W5A-qa-anticheat` | `d2-private-server` | `test/adversarial-bun-suite.test.ts` (all 9 exploit classes) | ~400 |
| **5** | `W5B-qa-legacy-ws` | `server` + `web` | `test/e2e-ws-legacy.test.ts`, `tools/electrobun/test/prod-hardening.test.mjs` | ~340 |
| **5** | `W5C-rollout-prep` | `server` + `web` | Refresh `20261224.1-fork.2` goldens, `deploy/ROLLOUT.md`, release notice | ~220 |
