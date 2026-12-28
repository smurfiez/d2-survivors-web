# Leaderboard Snapshot Tool Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development, superpowers:executing-plans, or the single-agent variant. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Snapshot `https://d2survivors.lol/leaderboards/` (via `https://api.d2survivors.lol/v1/lb`) into a local SQLite store with a resumable baseline and `/tiers`-driven incremental sweeps.

**Architecture:** Four Node ESM modules under `tools/leaderboard/` — `diff.mjs` (canonical hashing, board keys, board deltas), `api.mjs` (fetch client with retries/timeouts and response validation), `store.mjs` (`node:sqlite` schema and transactional writes), `plan.mjs` (baseline/incremental task planning) — plus `snapshot.mjs` CLI (`sweep`, `status`). One SQLite file at `work/leaderboard/leaderboards.sqlite` is the snapshot.

**Tech Stack:** Node 22+ ESM, built-in `node:sqlite` (`DatabaseSync`), global `fetch`, `node:crypto`, `node:test`. No external dependencies.

**Spec:** `docs/superpowers/specs/2026-12-28-leaderboard-snapshot-design.md`

## Global Constraints

- Node built-ins only; no npm dependencies, no package.json additions outside `tools/leaderboard/` (and none needed).
- API base default `https://api.d2survivors.lol/v1/lb`; override with env `LEADERBOARD_API_BASE` (used by tests).
- Default DB path `work/leaderboard/leaderboards.sqlite`; `--db <path>` overrides. Never write outside the DB path.
- Board classes only: `amazon`, `assassin`, `barbarian`, `druid`, `necromancer`, `paladin`, `sorceress`, `warlock`.
- Board row fields captured: `rank`, `id`, `player`, `name`, `class`, `level`, `time`, `endedAt`, `flags`, `continued`, `glow`, `replay`, `act`, `build`.
- Board key format: `sc:tier-<n>`, `sc:tier-<n>:<class>`, `hc:tier-<n>`, `hc:tier-<n>:<class>`; API path `boards/tier-<n>` or `boards/hc-tier-<n>`, optional `?class=<class>`, `&limit=1..100`.
- Ladder task keys: `hc-ladder:all`, `hc-ladder:<class>`; top task keys: `top:sc`, `top:hc`.
- `sweeps.kind` is one of `baseline`, `incremental`, `full`; `sweep_tasks.kind` is one of `board`, `ladder`, `top`.
- Exit codes: `0` complete, `1` failed/incomplete, `2` usage error.
- Tests make no live network calls: `node --test tools/leaderboard/test/`.

## Review Focus

- A Cloudflare HTML error page, truncated JSON, or malformed board/tiers payload fails the task with no partial DB writes and no silent null rows.
- A sweep killed mid-task resumes on rerun: done tasks are not refetched, no duplicate snapshots/deltas, no task committed twice.
- A board with `total > 100`, overlapping per-class slices, and `checking` pending rows upserts cleanly with no primary-key collisions and idempotent re-commit.
- `/tiers` shape drift: Hardcore gap tiers that vanish are swept once and removed from `tier_summary`; reappearing tiers plan as changed; a same-count/same-best swap stays undetected until `--full` (documented).
- Retry handling: 429/5xx/network/timeout retried with bounded backoff and `Retry-After`; 4xx other than 429/408 fails immediately; concurrency never exceeds the configured limit.

---

### Task 1: Board keys, hashing, and board deltas (`diff.mjs`)

**Files:**
- Create: `tools/leaderboard/diff.mjs`
- Test: `tools/leaderboard/test/diff.test.mjs`

**Interfaces:**
- Consumes: nothing.
- Produces:
  - `CLASSES: readonly string[]` — the 8 class ids above.
  - `canonicalJson(value: unknown): string` — JSON with object keys sorted recursively, no whitespace; throws on non-JSON values.
  - `contentHash(value: unknown): string` — sha256 hex of `canonicalJson(value)`.
  - `topContentHash(payload: object): string` — `contentHash` of payload with top-level `computed` removed.
  - `boardKey(mode: "sc"|"hc", tier: number, cls?: string|null): string`
  - `parseBoardKey(key: string): {mode: "sc"|"hc", tier: number, cls: string|null}` — throws on malformed key or unknown class.
  - `boardApiPath(key: string, opts?: {limit?: number}): string` — e.g. `boards/tier-100?class=amazon&limit=100`; `limit` clamped to 1..100.
  - `computeBoardDelta(prev: {rows:{rank:number,id:string}[], checking:{id:string}[]}|null, next: same): Array<{runId:string, change:"entered"|"exited"|"moved"|"pending_entered"|"pending_exited"|"promoted", oldRank:number|null, newRank:number|null}>` — deterministic order (sorted by `change`, then `runId`); `prev === null` returns `[]`.

- [ ] **Step 1: Write failing tests in `tools/leaderboard/test/diff.test.mjs`**

Cover:
- `boardKey("sc", 100)` → `"sc:tier-100"`; `boardKey("hc", 7, "amazon")` → `"hc:tier-7:amazon"`; `parseBoardKey` round-trips both; throws on `"sc:tier-0"`, `"sc:tier-1:bogus"`, `"tier-1"`, `"sc:1"`.
- `boardApiPath("sc:tier-100")` → `"boards/tier-100"`; `boardApiPath("hc:tier-100:amazon", {limit: 100})` → `"boards/hc-tier-100?class=amazon&limit=100"`; `limit: 1000` clamps to `100`; `limit: 0` throws.
- `canonicalJson({b:1,a:{d:2,c:3}})` equals `{"a":{"c":3,"d":2},"b":1}`; `contentHash` equal for differently ordered identical objects; changes when any value changes.
- `topContentHash({computed:"2026-12-28T15:00:00Z", mode:"softcore", classes:{}})` equals the hash with a different `computed` and differs with different `classes`.
- `computeBoardDelta(null, next)` → `[]`.
- prev rows `[1:a, 2:b, 3:c]`, pending `[p]`; next rows `[1:b, 2:a, 3:new]`, pending `[q]` → expect `exited` for `c` (oldRank 3), `entered` for `new` (newRank 3), `moved` for `a` (1→2) and `b` (2→1), `pending_entered` q, `pending_exited` p, sorted by change then runId.
- Promoted: prev checking `[x]`, next rows includes x → only `promoted` for x (no `entered`/`pending_exited`), newRank set, oldRank null.
- Re-commit identical boards → `[]`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test tools/leaderboard/test/diff.test.mjs`
Expected: FAIL, module `../diff.mjs` not found.

- [ ] **Step 3: Implement `tools/leaderboard/diff.mjs`**

Implement the exports above. `canonicalJson` sorts keys at every object level. `computeBoardDelta` builds id→rank maps; for each next ranked row: `promoted` if id was in prev `checking`, else `entered` if not in prev rows, else `moved` if rank differs; for each prev ranked id absent from next rows: `exited` (even if now in next checking); pending: `pending_entered` for next checking ids not in prev checking and not ranked in next; `pending_exited` for prev checking ids not in next checking and not ranked in next. Sort with `change.localeCompare` then `runId.localeCompare`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test tools/leaderboard/test/diff.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add tools/leaderboard/diff.mjs tools/leaderboard/test/diff.test.mjs
git commit -m "feat(leaderboard): board keys, canonical hashing, and board deltas"
```

---

### Task 2: API client with retry, timeout, and response validation (`api.mjs`)

**Files:**
- Create: `tools/leaderboard/api.mjs`
- Test: `tools/leaderboard/test/api.test.mjs`

**Interfaces:**
- Consumes: `CLASSES`, `boardApiPath` from `diff.mjs`.
- Produces:
  - `DEFAULT_BASE_URL = "https://api.d2survivors.lol/v1/lb"`
  - `class RequestError extends Error` with fields `status: number|null`, `body: string`, `path: string`.
  - `createClient({baseUrl = DEFAULT_BASE_URL, timeoutMs = 20000, retries = 3, retryBaseMs = 1000, fetchImpl = globalThis.fetch} = {})` returning:
    - `tiers(mode: "sc"|"hc"): Promise<{highest:number, tiers:Array<{tier:number, runs:number, players:number, best:{time:number, name:string|null, class:string}|null, classes:string[]}>}>`
    - `board(key: string, opts?: {limit?: number}): Promise<{board:string, total:number, rows:object[], checking:object[]}>`
    - `hcLadder(cls?: string|null): Promise<{total:number, rows:object[]}>`
    - `top(mode: "sc"|"hc"): Promise<object>`

- [ ] **Step 1: Write failing tests in `tools/leaderboard/test/api.test.mjs`**

Use a local `node:http` server bound to `127.0.0.1:0`; tests set `retryBaseMs: 5`, `timeoutMs: 100`. Cover:
- Endpoint paths and query strings: `tiers("hc")` hits `/tiers?mode=hc`; `board("hc:tier-7:amazon", {limit: 1})` hits `/boards/hc-tier-7?class=amazon&limit=1`; `hcLadder("amazon")` hits `/hc/ladder?class=amazon`; `hcLadder(null)` hits `/hc/ladder`; `top("sc")` hits `/top`, `top("hc")` hits `/top?mode=hc`.
- Retry: server returns 503 twice then 200 fixture → resolves, request count 3.
- 429 with `Retry-After: 0` then 200 → resolves.
- 400 → rejects with `RequestError` status 400, exactly 1 request (no retry).
- Malformed JSON (200, body `<html>`) → rejects with `RequestError`.
- Timeout: handler never responds (or delays > timeoutMs), 3 attempts then rejects with `RequestError` status `null`.
- Retries exhausted on 500 → rejects after 1 + retries requests.
- Validation: 200 `{}` for board/tiers/ladder/top rejects with `RequestError`; board row with unknown class or `rank: 0` in `rows` rejects; valid fixture passes and returns parsed JSON.

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test tools/leaderboard/test/api.test.mjs`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement `tools/leaderboard/api.mjs`**

- `request(path)`: `fetchImpl(baseUrl + "/" + path, {signal: AbortSignal.timeout(timeoutMs), headers: {accept: "application/json"}})`. Retry on thrown network/timeout errors and on status 408/429/5xx. Delay = `Retry-After` seconds when present on 429/503, else `retryBaseMs * 2**attempt` + `Math.random()*Math.min(250, retryBaseMs)`. After `retries` retries (total attempts `retries + 1`) throw `RequestError`. Parse JSON in try/catch → `RequestError`.
- Validators (internal, throw `RequestError` with path): tiers object with numeric `highest`, array `tiers`, each tier numeric `tier/runs/players`, `classes` array of known classes, `best` null or `{time:number, name:string|null, class:string}`; board object with numeric `total`, arrays `rows`/`checking`, each row `{rank:number, id:string, class in CLASSES, level:number, time:number, endedAt:string, flags:array, build:array}` (rows rank 1..100, checking rank 0); ladder object numeric `total` + array `rows`; top object with object `classes`.
- `tiers`, `board`, `hcLadder`, `top` call `boardApiPath`/paths and return validated JSON.

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test tools/leaderboard/test/api.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add tools/leaderboard/api.mjs tools/leaderboard/test/api.test.mjs
git commit -m "feat(leaderboard): API client with retries, timeouts, and response validation"
```

---

### Task 3: SQLite store and transactional writes (`store.mjs`)

**Files:**
- Create: `tools/leaderboard/store.mjs`
- Test: `tools/leaderboard/test/store.test.mjs`

**Interfaces:**
- Consumes: `contentHash`, `topContentHash`, `parseBoardKey`, `computeBoardDelta` from `diff.mjs`.
- Produces `openStore(dbPath: string): Store` with:
  - `close(): void`
  - `getOpenSweep(): {id:number, kind:string}|null`
  - `getTierSummary(): Array<{mode:string, tier:number, runs:number, players:number, bestTime:number|null, bestName:string|null, bestClass:string|null, classes:string[]}>`
  - `createSweepWithPlan({kind, observations, tasks}): number` — observations `Array<{mode,tier,runs,players,bestTime,bestName,bestClass,classes:string[]}>`, tasks `Array<{kind:"board"|"ladder"|"top", key:string}>`; one transaction inserts sweep + observations + tasks; returns sweep id.
  - `pendingTasks(sweepId: number): Array<{kind:string, key:string}>` (insertion order).
  - `markTaskFailed(sweepId: number, key: string, message: string): void`
  - `commitBoardTask(sweepId: number, key: string, fetchedAt: string, response: {total:number, rows:object[], checking:object[]}): {snapshotStored:boolean, changes:number}`
  - `commitLadderTask(sweepId: number, key: string, fetchedAt: string, response: object): {stored:boolean}`
  - `commitTopTask(sweepId: number, key: string, fetchedAt: string, response: object): {stored:boolean}`
  - `completeSweep(sweepId: number): void` — upserts `tier_summary` from this sweep's `tier_observations`, deletes `tier_summary` rows not present in this sweep's observations, sets sweep `complete` + `finished_at`, all in one transaction.
  - `status(): {lastCompleteSweep: object|null, openSweep: {id,kind,done:number,total:number}|null, counts:{runs:number, boardSnapshots:number, boardChanges:number, ladderSnapshots:number, topSnapshots:number}, lastSweepChanges:number}`

Schema is copied from the spec (`meta`, `sweeps`, `sweep_tasks`, `tier_summary`, `tier_observations`, `boards`, `board_state`, `board_snapshots`, `board_entries`, `board_pending`, `board_changes`, `runs`, `hc_ladder_snapshots`, `top_snapshots`). `meta.schema_version = "1"`.

- [ ] **Step 1: Write failing tests in `tools/leaderboard/test/store.test.mjs`**

Use `fs.mkdtempSync(path.join(os.tmpdir(), "lb-store-"))` for DB paths. Cover:
- `openStore` creates missing parent directories and schema; reopening existing file preserves data.
- `createSweepWithPlan` writes sweep, observations, tasks; `getOpenSweep` returns it; `pendingTasks` preserves insertion order; second call while open still allowed by store (CLI guards).
- `commitBoardTask` first capture: stores snapshot, entries, pending rows, upserted runs with `first_seen_sweep = sweepId`, `board_state` set, zero `board_changes`; task marked done and absent from `pendingTasks`.
- Re-commit of identical response for next sweep: no new snapshot row, zero changes, `runs` count unchanged, `last_seen_sweep` bumped.
- Changed response: new snapshot, deltas written (entered/exited/moved/promoted as per `computeBoardDelta`), run fields updated, `first_seen_sweep` preserved.
- Committing a task that is not pending for that sweep throws.
- `commitTopTask`: first stores; second with different `computed` but identical other fields stores nothing; changed classes content stores a new row.
- `commitLadderTask`: key `hc-ladder:all` stored with class null; identical re-commit stores nothing; changed stores new row.
- `completeSweep`: upserts `tier_summary` from observations, deletes a `tier_summary` row whose tier is absent from this sweep's observations, marks sweep complete; `getOpenSweep` null afterwards.
- `status()` counts match inserted rows and reports `done/total` for an open sweep.

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test tools/leaderboard/test/store.test.mjs`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement `tools/leaderboard/store.mjs`**

Use `DatabaseSync` from `node:sqlite`; `PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;`. Wrap multi-statement writes in `db.exec("BEGIN IMMEDIATE")` / `COMMIT` / `ROLLBACK` try-catch. Board task commit: parse key to upsert `boards`; validate task kind/pending status; hash canonical full response (`{board, total, rows, checking}` as returned — store `board` as key if needed; hash `{total, rows, checking}`); if board has current snapshot with same hash skip snapshot insert but still mark task done; otherwise insert snapshot, entries/pending, compute delta against previous snapshot entries/pending, insert `board_changes`, upsert runs (ranked + checking rows) with `INSERT ... ON CONFLICT(id) DO UPDATE` preserving `first_seen_sweep` and setting `last_seen_sweep = sweepId`, update `board_state`. Top task: hash with `topContentHash`; insert when no latest row or latest hash differs (compare by computing latest row's stored json hash); store `computed` and full JSON. Ladder task: hash full response; insert when changed. `hc_ladder_snapshots.class` derives from key (`all` → NULL).

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test tools/leaderboard/test/store.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add tools/leaderboard/store.mjs tools/leaderboard/test/store.test.mjs
git commit -m "feat(leaderboard): SQLite store for snapshots, runs, and deltas"
```

---

### Task 4: Sweep planning (`plan.mjs`)

**Files:**
- Create: `tools/leaderboard/plan.mjs`
- Test: `tools/leaderboard/test/plan.test.mjs`

**Interfaces:**
- Consumes: `CLASSES`, `boardKey` from `diff.mjs`.
- Produces `planSweep({kind: "baseline"|"full"|"incremental", tiersByMode: {sc: TiersResponse, hc: TiersResponse}, prevSummary: Array<{mode,tier,runs,players,bestTime,bestName,bestClass,classes:string[]}>}): {observations: Array<{mode,tier,runs,players,bestTime,bestName,bestClass,classes:string[]}>, tasks: Array<{kind:"board"|"ladder"|"top", key:string}>}`.
  - Always includes ladder tasks `hc-ladder:all` + 8 classes and top tasks `top:sc`, `top:hc`.
  - `baseline` and `full`: every listed tier (both modes) gets `board` task `boardKey(mode, tier)`; when `tier.runs > 100`, one per class in `tier.classes`.
  - `incremental`: union of listed tiers and `prevSummary` keys `mode:tier`.
    - Listed tier changed when new, or `runs`/`players`/`bestTime`/`bestName`/`bestClass` differs, or `classes` sets differ.
    - Vanished tier (prev only): changed; plan from stored summary (`runs > 100` gate, stored classes); no observation emitted.
    - Changed tier: all-class board + per-class boards when `oldRuns > 100 || newRuns > 100`, using union of old and new `classes` (old only for vanished).
    - Unchanged tiers: no board tasks; observation still emitted.
  - Observations cover every listed tier of both modes.
  - Duplicate task keys never emitted.

- [ ] **Step 1: Write failing tests in `tools/leaderboard/test/plan.test.mjs`**

Build small fixture tiers objects in-code. Cover:
- baseline: tiers SC `[1 (runs 50, classes [amazon, druid]), 101 (runs 500, classes [amazon, barbarian])]`, HC `[1 (runs 200, classes [amazon])]` → board tasks: `sc:tier-1`, `sc:tier-101`, `sc:tier-101:amazon`, `sc:tier-101:barbarian`, `hc:tier-1`, `hc:tier-1:amazon`; plus 9 ladder + 2 top = 13 tasks; 3 observations.
- full: identical task set to baseline regardless of prevSummary.
- incremental with identical prevSummary → only 11 non-board tasks, no board tasks, 3 observations.
- incremental changed tier (`sc` tier 101 `runs` 500→501) → board tasks only for `sc:tier-101` + its two class boards; no tasks for tier 1 or hc tier 1.
- changed `best.time`, changed `players`, changed `classes` each trigger the tier.
- vanished `hc:tier-5` in prevSummary, absent from tiers → plans `hc:tier-5` (+ class boards per stored rule) and emits no `hc` tier-5 observation.
- crossing gate down (`oldRuns 120 → newRuns 80`) plans class boards from old classes; crossing up (`oldRuns 80 → newRuns 120`) plans class boards from new classes; same-count swap is not detected (no board tasks) — asserts the documented limit.
- Every emitted kind/key pairs unique.

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test tools/leaderboard/test/plan.test.mjs`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement `tools/leaderboard/plan.mjs`**

Straightforward pure function per the rules above; use a `Set` of `kind + "\0" + key` to guard uniqueness; map tier fields to snake→camel names listed in Interfaces.

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test tools/leaderboard/test/plan.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add tools/leaderboard/plan.mjs tools/leaderboard/test/plan.test.mjs
git commit -m "feat(leaderboard): baseline and incremental sweep planning"
```

---

### Task 5: Sweep orchestration and CLI (`snapshot.mjs`)

**Files:**
- Create: `tools/leaderboard/snapshot.mjs`
- Create: `tools/leaderboard/test/fixtures.mjs` — fixture tiers/board/ladder/top payloads
- Create: `tools/leaderboard/test/mock-api.mjs` — `startMockApi({fixtures, failPaths?, delayMs?, onChange?})` over `node:http` returning `{url, requests: Array<{path, at}>, maxInFlight, close()}`
- Test: `tools/leaderboard/test/sweep.test.mjs`

**Interfaces:**
- Consumes: `createClient`, `DEFAULT_BASE_URL` from `api.mjs`; `openStore` from `store.mjs`; `planSweep` from `plan.mjs`.
- Produces:
  - `runSweep({store, client, full = false, concurrency = 4, log = () => {}}): Promise<{exitCode: 0|1|2, sweepId: number|null, tasksTotal: number, tasksDone: number}>`
  - `main(argv: string[], deps?: {stdout?, stderr?, client?}): Promise<number>` — `sweep` supports `--full`, `--db <path>`, `--concurrency <n>`; exit codes per Global Constraints. Invoked as program when `import.meta.url` matches `process.argv[1]` via `pathToFileURL`.
  - CLI reads `LEADERBOARD_API_BASE` into `createClient({baseUrl})` when no injected client.

Flow (from spec):
1. Find open sweep; if present and `--full`, exit 2; if present resume to step 4.
2. Fetch `client.tiers("sc")` and `client.tiers("hc")` before creating any sweep row; failure → exit 1, DB untouched.
3. `planSweep` with kind `baseline` (empty DB / no `tier_summary` and no prior sweep), `full` (flag), else `incremental`; call `store.createSweepWithPlan` once.
4. Worker pool of `concurrency` pulling `store.pendingTasks(sweepId)`; each task dispatched by kind (`board` → `client.board(key)`, `ladder` → `client.hcLadder(classFromKey)`, `top` → `client.top(mode)`), then `commitBoardTask`/`commitLadderTask`/`commitTopTask` with `new Date().toISOString()`. On any task failure after client retries: `store.markTaskFailed`, stop pulling new tasks, wait in-flight, return exit 1.
5. When no tasks pending: `store.completeSweep(sweepId)`, log summary, exit 0.

- [ ] **Step 1: Write fixtures and mock server helpers**

`fixtures.mjs`: export `tiersResponse(mode, tiers)` building `{highest, tiers}`; `boardResponse(boardKey, rows, checking = [])`; `ladderResponse(rows)`; `topResponse(mode, payload)`; `smallWorld()` returning `{tiers: {sc, hc}, boards: Map(path->response), ladders: Map(path->response), tops: Map(path->response)}` with 2 SC tiers (one with `runs > 100` and 2 classes), 1 HC tier, distinct row ids (`r_sc_1`, ...), valid fields per api validators.

`mock-api.mjs`: routes `/tiers`, `/tiers?mode=hc`, `/boards/...`, `/hc/ladder`, `/hc/ladder?class=...`, `/top`, `/top?mode=hc` from fixture maps; unknown path → 404 JSON; tracks request paths/order, concurrent in-flight max, supports delaying responses and failing specific paths with 500 (for retry-exhaustion tests) or a banner switch to stop failing.

- [ ] **Step 2: Write failing integration tests in `tools/leaderboard/test/sweep.test.mjs`**

Spawn `node tools/leaderboard/snapshot.mjs ... --db <tmp>` with env `LEADERBOARD_API_BASE=<mock url>` (`execFile` promisified). Cover:
- Baseline: exit 0; server saw board/ladder/top requests; DB has `sweeps` row kind `baseline` complete; `runs` has all fixture ids; `board_snapshots` count equals planned board tasks; `board_changes` count 0; `hc_ladder_snapshots` 9; `top_snapshots` 2.
- Unchanged second sweep: exit 0; server requests are exactly 2 `/tiers` + 9 ladder + 2 top (no `/boards/`); no new board snapshots; `sweeps` has two complete rows; second kind `incremental`.
- Changed tier: mutate mock fixtures for one board (new run id at rank 1, drop last row) and bump that tier's `runs`/`best`; sweep fetches only that tier's boards; `board_changes` has `entered` + `exited`; unchanged tiers not fetched; `runs` retains dropped run and adds new one.
- `/tiers` failure: mock returns 500 for `/tiers`; exit 1; `sweeps` table has 0 rows.
- Mid-sweep failure and resume: fail one board path with 503 so retries exhaust; exit 1; `sweeps` has one open row with pending tasks; clear failure; rerun without `--full`; exit 0; request log for rerun contains no already-done board paths; final rows equal an uninterrupted run (compare table row counts).
- `--full` with open sweep: exit 2, open sweep still open, pending tasks unchanged.
- `--full` on complete DB: fetches all board paths again; second sweep completes with kind `full`; no duplicate `runs` rows.
- Concurrency: mock delays board responses 50ms; run with `--concurrency 2`; `maxInFlight <= 2` and `>= 1`.
- Malformed board JSON (200 HTML for one board): exit 1, that task pending, no partial snapshot/entries for it.

- [ ] **Step 3: Run tests to verify they fail**

Run: `node --test tools/leaderboard/test/sweep.test.mjs`
Expected: FAIL, `snapshot.mjs` not found.

- [ ] **Step 4: Implement `tools/leaderboard/snapshot.mjs` sweep**

Implement arg parsing (strict: unknown option or missing value → stderr usage, exit 2), kind selection, fetch-tiers-before-sweep, worker pool with failure stop, task dispatch, logging (per-sweep summary: kind, tasks done, changes, snapshot counts). Ensure `store.close()` in `finally` paths.

- [ ] **Step 5: Run tests to verify they pass**

Run: `node --test tools/leaderboard/test/sweep.test.mjs`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add tools/leaderboard/snapshot.mjs tools/leaderboard/test/sweep.test.mjs tools/leaderboard/test/fixtures.mjs tools/leaderboard/test/mock-api.mjs
git commit -m "feat(leaderboard): resumable sweep CLI with incremental planning"
```

---

### Task 6: `status` command, README, and full verification

**Files:**
- Modify: `tools/leaderboard/snapshot.mjs`
- Create: `tools/leaderboard/README.md`
- Test: `tools/leaderboard/test/status.test.mjs`

**Interfaces:**
- Consumes: `store.status()`, `openStore`, `DEFAULT_BASE_URL`.
- Produces: `status [--db <path>]` CLI subcommand printing:
  ```
  last complete sweep: #<id> <kind> finished <iso>
  open sweep: #<id> <kind> <done>/<total> tasks, <pending> pending
  runs: <n>
  board snapshots: <n>
  board changes: <n> (last sweep: <n>)
  ladder snapshots: <n>
  top snapshots: <n>
  database: <path> (<bytes> bytes)
  ```
  (`open sweep: none` and `last complete sweep: none` when absent).

- [ ] **Step 1: Write failing tests in `tools/leaderboard/test/status.test.mjs`**

- Empty DB: `status` prints `last complete sweep: none`, `open sweep: none`, zeros, database path/bytes.
- After a baseline against the mock API: shows `last complete sweep: #1 baseline`, counts matching DB, last sweep changes 0.
- During an open sweep (create via store API in the test): shows `open sweep: #<id> <kind> <done>/<total> tasks, <pending> pending`.
- `status --bogus` and `sweep --bogus` exit 2 with usage on stderr; `--db` missing value exits 2.

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test tools/leaderboard/test/status.test.mjs`
Expected: FAIL, status subcommand not implemented.

- [ ] **Step 3: Implement `status` and write `tools/leaderboard/README.md`**

README covers: what it captures (tiers, top-100 boards all-class + per-class for tiers > 100 runs, HC ladder all/class, `/top` both modes), commands with flags, default DB path, schema summary, incremental semantics (tiers counter diff, vanished tier rule, class-gate rule, baseline no deltas), documented limit (same-count/same-best swap only caught by `--full`; run `--full` weekly), resume behavior, exit codes, politeness (default concurrency 4, retry/backoff), size expectations (~17.3k board requests for baseline; SC 14,873 / HC 2,405), non-goals (`/runs/<id>`, `/players`), env override for tests.

- [ ] **Step 4: Run the full suite and verify live smoke against a temp DB**

Run: `node --test tools/leaderboard/test/`
Expected: all tests PASS.

Then manual live smoke (network required, temporary DB):
`node tools/leaderboard/snapshot.mjs sweep --db /tmp/lb-smoke.sqlite --concurrency 4` — expected exit 0, prints summary; run `node tools/leaderboard/snapshot.mjs status --db /tmp/lb-smoke.sqlite` and confirm non-zero counts; run second `sweep` and confirm it finishes in seconds with zero new board snapshots when nothing changed. Delete `/tmp/lb-smoke.sqlite*` afterwards.

- [ ] **Step 5: Commit**

```bash
git add tools/leaderboard/snapshot.mjs tools/leaderboard/README.md tools/leaderboard/test/status.test.mjs
git commit -m "feat(leaderboard): status command and README"
```
