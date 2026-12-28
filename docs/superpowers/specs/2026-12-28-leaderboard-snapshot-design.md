# Leaderboard Snapshot Tool Design

## Intent

Capture point-in-time snapshots of the D2 Survivors online leaderboard
(`https://d2survivors.lol/leaderboards/`) into a local SQLite database, and
keep capturing them incrementally: a first run takes a baseline, later runs
fetch only what changed since the stored state and record deltas. The tool is
run manually as a CLI; no scheduler or server is part of this work.

Data comes from the public leaderboard API the page itself calls,
`https://api.d2survivors.lol/v1/lb`.

## Goals

- One local SQLite file under `work/leaderboard/leaderboards.sqlite` holding
  the full current leaderboard state plus per-sweep snapshots and board deltas.
- `sweep` command: baseline on an empty database, incremental afterwards.
- Resumable: an interrupted baseline or sweep continues where it stopped
  without refetching completed boards.
- Polite client: bounded concurrency, retries with backoff, timeouts, fails
  closed on bad responses.
- Unit and integration tests that do not touch the live API.

## Non-goals

- No web UI, dashboard, report generator, scheduler, or deploy.
- No `/runs/<id>` detail capture and no `/players/<id>` profile crawl.
- No exported JSON/CSV files in v1; the SQLite database is the snapshot.
- No changes to the game client, browser port, or private server.

## API facts the design relies on

- Base: `https://api.d2survivors.lol/v1/lb`; Node `fetch` (Node 22+, built-in
  `node:sqlite`) reaches it without auth. `cache-control: no-store`, no
  rate-limit headers, Cloudflare-fronted.
- `GET /tiers` and `GET /tiers?mode=hc` →
  `{ highest, tiers: [{ tier, runs, players, best: {time, name, class}, classes: [...] }] }`.
  Softcore lists every tier 1..highest; Hardcore has 59 gaps as of 2026-12-28.
- `GET /boards/tier-<n>` (Softcore) and `GET /boards/hc-tier-<n>` (Hardcore),
  optional `?class=<class>`, optional `&limit=1..100`. `limit` clamps to 100;
  `offset`, `page`, `after` are ignored. Each response is
  `{ board, total, rows: [...], checking: [...] }`; rows carry `rank` 1..100,
  `id` (stable run id), `player` (hashed id), `name`, `class`, `level`,
  `time`, `endedAt`, `flags`, `continued`, `glow`, `replay`, `act`,
  `build[]`. `checking` rows are unranked (`rank: 0`) pending verification.
  Classes: `amazon`, `assassin`, `barbarian`, `druid`, `necromancer`,
  `paladin`, `sorceress`, `warlock`.
- The per-class board is the only way past the all-class top 100: a class's
  top 100 is returned by `?class=`.
- `GET /hc/ladder` and `?class=<class>` → `{ total, rows: [{ rank, player,
  name, class, level, xp, deep, run, dead?: {difficulty, tier, act, at} }] }`,
  capped at 100 rows. Optional `limit`.
- `GET /top` and `GET /top?mode=hc` → `{ mode, computed, most, classes: {
  <class>: { runs: [...], skills: [...], items: [...], passives: [...] } } }`.
  Small; `computed` is a server timestamp.
- Run rows are immutable for the fields stored here; a run's `rank` moves as
  other runs enter and leave. Runs pushed out of a top-100 slice disappear
  from board responses, so they must be stored from the snapshots in which
  they appeared.

Scale measured 2026-12-28: Softcore 2,156 tiers / 15,000 tier-class pairs;
Hardcore 1,245 listed tiers / 4,563 pairs. All-class board calls for every
tier plus per-class calls only for tiers whose `runs > 100` is 17,278 board
requests for a full baseline (SC 14,873; HC 2,405). Tiers with `runs <= 100`
fit entirely in the all-class response, so their per-class boards add
nothing. `run_details` are not captured (non-goal).

## Approaches considered

1. **SQLite event store with `/tiers`-driven incremental sweeps (chosen).**
   Normalized runs plus snapshot membership and rank-change events. Cheap
   `/tiers` call decides which tiers need refetching. Resumable per board.
2. **JSON snapshot files.** Timestamped JSON per sweep plus diff files.
   Simpler writer, but large, slow to query across sweeps, and diffs get
   recomputed or duplicated. Rejected because trend queries are the point.
3. **Summary-only capture (`/tiers`, `/top`, `/hc/ladder`).** A few calls per
   sweep, but no individual runs or builds. Rejected: loses the board data
   that makes a snapshot useful.

## Design

### Layout

```
tools/leaderboard/
  snapshot.mjs   CLI: sweep, status; argument parsing; exit codes
  api.mjs        API base, request wrapper (timeout, retry/backoff, concurrency pool), endpoint functions
  plan.mjs       sweep planning: baseline vs incremental task lists, tier change detection
  diff.mjs       canonical hash, row normalization, board delta (entered/exited/moved/pending)
  store.mjs      node:sqlite DatabaseSync open, schema migration, SQL statements, transactions
  test/          node --test suites with fixtures and a local mock HTTP server
  README.md      usage, schema, cadence notes
```

No new dependencies: Node built-ins only (`node:fs`, `node:path`, `node:http`
for tests, `node:sqlite`, `node:crypto`, global `fetch`). The DB path defaults
to `work/leaderboard/leaderboards.sqlite` (under gitignored `work/`) and
`--db <path>` overrides it.

### Commands

- `node tools/leaderboard/snapshot.mjs sweep [--full] [--db <path>]
  [--concurrency <n>]`
  - If an open sweep exists, resumes it (see Resume) and ignores `--full`.
  - `--full` while an open sweep exists is a usage error (exit 2) telling the
    user to resume or let the open sweep finish; it never silently discards
    the open sweep.
  - New database: kind `baseline`, plans all boards for every tier listed by
    `/tiers` (+ `?mode=hc`), plus Hardcore ladders and `/top`.
  - Existing database, incremental: plans boards only for tiers whose tier
    summary changed since the stored one, plus Hardcore ladders and `/top`.
  - `--full` on an existing database: kind `full`, forces all-boards planning
    (refresh; reuses stored runs and records deltas against previous
    snapshots like any other sweep).
  - Default concurrency 4.
- `node tools/leaderboard/snapshot.mjs status [--db <path>]` — prints last
  completed sweep, open sweep progress (done/pending tasks), row counts per
  table, rows changed in the last sweep, and DB file size.

Exit codes: `0` sweep complete, `1` sweep failed or incomplete (failed tasks
remain pending and resume on the next `sweep`), `2` usage error.

### Schema

```sql
meta(key TEXT PRIMARY KEY, value TEXT NOT NULL);          -- schema_version, etc.
sweeps(id INTEGER PRIMARY KEY,
       kind TEXT NOT NULL,                                -- 'baseline' | 'incremental' | 'full'
       status TEXT NOT NULL,                              -- 'open' | 'complete'
       started_at TEXT NOT NULL, finished_at TEXT);
sweep_tasks(sweep_id INTEGER NOT NULL,
            kind TEXT NOT NULL,                           -- 'board' | 'ladder' | 'top'
            task_key TEXT NOT NULL,                       -- board key, 'hc-ladder:all'/'hc-ladder:<class>', 'top:sc'/'top:hc'
            status TEXT NOT NULL DEFAULT 'pending',       -- 'pending' | 'done'
            fetched_at TEXT, last_error TEXT,
            PRIMARY KEY (sweep_id, task_key));

tier_summary(mode TEXT NOT NULL, tier INTEGER NOT NULL,   -- last completed sweep
             runs INTEGER NOT NULL, players INTEGER NOT NULL,
             best_time REAL, best_name TEXT, best_class TEXT,
             classes TEXT NOT NULL,                       -- JSON array
             PRIMARY KEY (mode, tier));
tier_observations(sweep_id INTEGER NOT NULL, mode TEXT NOT NULL, tier INTEGER NOT NULL,
                  runs INTEGER NOT NULL, players INTEGER NOT NULL,
                  best_time REAL, best_name TEXT, best_class TEXT,
                  classes TEXT NOT NULL,
                  PRIMARY KEY (sweep_id, mode, tier));

boards(board_key TEXT PRIMARY KEY, mode TEXT NOT NULL, tier INTEGER NOT NULL,
       class TEXT);                                       -- class NULL for all-class
board_state(board_key TEXT PRIMARY KEY, snapshot_id INTEGER NOT NULL);
board_snapshots(id INTEGER PRIMARY KEY, sweep_id INTEGER NOT NULL,
                board_key TEXT NOT NULL, fetched_at TEXT NOT NULL,
                total INTEGER NOT NULL, content_hash TEXT NOT NULL);
board_entries(snapshot_id INTEGER NOT NULL, rank INTEGER NOT NULL,
              run_id TEXT NOT NULL, PRIMARY KEY (snapshot_id, rank));
board_pending(snapshot_id INTEGER NOT NULL, pos INTEGER NOT NULL,
              run_id TEXT NOT NULL, PRIMARY KEY (snapshot_id, pos));
board_changes(sweep_id INTEGER NOT NULL, board_key TEXT NOT NULL,
              run_id TEXT NOT NULL, change TEXT NOT NULL,  -- entered|exited|moved|pending_entered|pending_exited|promoted
              old_rank INTEGER, new_rank INTEGER);

runs(id TEXT PRIMARY KEY, player_id TEXT, name TEXT, class TEXT,
     level INTEGER, time REAL, ended_at TEXT, flags TEXT, continued INTEGER,
     glow INTEGER, replay INTEGER, act INTEGER, build TEXT,
     first_seen_sweep INTEGER, last_seen_sweep INTEGER);

hc_ladder_snapshots(id INTEGER PRIMARY KEY, sweep_id INTEGER NOT NULL,
                    class TEXT, fetched_at TEXT NOT NULL,
                    content_hash TEXT NOT NULL, json TEXT NOT NULL);
top_snapshots(id INTEGER PRIMARY KEY, sweep_id INTEGER NOT NULL,
              mode TEXT NOT NULL, computed TEXT, fetched_at TEXT NOT NULL,
              json TEXT NOT NULL);
```

Board keys are stable and mirror the API: `sc:tier-100`, `sc:tier-100:amazon`,
`hc:tier-100`, `hc:tier-100:amazon`. `boards` holds the parsed key; the API
path is derived (`hc-` prefix for Hardcore, `?class=` suffix).

Snapshot policy: a board response is stored as a new `board_snapshots` row
plus entries only when its canonical hash (full response including `total`,
`rows`, `checking`) differs from the board's current snapshot; unchanged
boards keep the previous snapshot id. `board_changes` is computed per
fetched board against the previous snapshot: new ranked run ids in
`entered`, disappeared ranked run ids in `exited`, same run id at a different
rank in `moved`, and pending-list additions/removals/promotions. When a board
has no previous snapshot (its first capture, including every board in a
baseline), no `board_changes` rows are written: the snapshot itself is the
initial state. Runs upsert by `id`, updating mutable fields (`name`,
`class`, `level`, `time`, `flags`, `build`, etc.) and bumping
`last_seen_sweep`. A run keeps its first-seen sweep even after it leaves
every board.

`hc_ladder_snapshots`: each sweep fetches the all-class ladder and one per
class (9 calls) and inserts a row when its canonical JSON hash changes.
`top_snapshots`: each sweep fetches `/top` and `/top?mode=hc` (2 calls) and
inserts when the content hash differs. The hash and comparison exclude the
server `computed` timestamp; each inserted row stores the `computed` value
and raw JSON from that fetch. A server-published refresh with identical
content does not create a row.

### Sweep flow

1. Ensure schema; find an `open` sweep. If present, skip to step 4 (resume).
   If `--full` was passed with an open sweep, exit 2.
2. Fetch `/tiers` and `/tiers?mode=hc` and validate both responses. This
   happens before any sweep row exists; a failure here leaves the database
   untouched (no open sweep).
3. In one SQLite transaction: insert the `sweeps` row, insert
   `tier_observations` for every listed tier, and insert all planned
   `sweep_tasks`. Planning:
   - baseline (empty database): kind `baseline`. For every listed tier,
     all-class board; plus one per class in `tier.classes` when
     `runs > 100`.
   - `--full` on an existing database: kind `full`, same all-board plan as
     baseline for every listed tier.
   - incremental: kind `incremental`. Iterate the union of listed tiers and
     `tier_summary` keys. A tier missing from `/tiers` ("vanished") is
     planned from its stored summary so exits are captured, then deleted from
     `tier_summary` when the sweep completes. A listed tier is changed when
     new or any of `runs`, `players`, `best.{time,name,class}`, `classes`
     differs. For a changed tier plan the all-class board plus per-class
     boards when old `runs > 100` OR new `runs > 100`, using the union of
     old and new `classes` (so crossing the 100 boundary in either direction
     never drops a captured class rank without recording exits). A vanished
     tier uses its stored summary for the same gate and class list.
   - always add the 9 Hardcore ladder tasks (`hc-ladder:all` and one per
     class) and the 2 `/top` tasks (`top:sc`, `top:hc`).
4. Drain pending `sweep_tasks` through the concurrency pool, dispatched by
   `kind`. Each task: fetch, validate response shape, then in one SQLite
   transaction store snapshot/rows/deltas/upserts and mark the task `done`.
   On failure (after retries) record `last_error`, leave task `pending`, stop
   scheduling new tasks, exit 1.
5. When all tasks are done: in one transaction upsert `tier_summary` from this
   sweep's observations, delete `tier_summary` rows for tiers in
   `tier_summary` that were absent from this sweep's `/tiers` response, mark
   the sweep `complete`, print summary.

Resume: an open sweep only exists once step 3's transaction committed, so it
always has a complete task list and observations; its pending tasks are
exactly the boards/ladders/top not yet committed. Step 4 runs them and
finishes at step 5. No re-planning occurs mid-sweep, so a resumed sweep
produces the same result as an uninterrupted one. Tiers that change during a
long baseline are picked up by the next sweep.

Incremental trade-off (documented in README): `/tiers` detects change by
counters and best run. A same-sweep removal-plus-addition that keeps `runs`
and `best` identical is not seen until a `--full` sweep; README recommends a
periodic `--full` (e.g. weekly) and the command exists for that reason.

### Client

`api.mjs` exports `createClient({ baseUrl, timeoutMs, retries })`
returning typed endpoint functions: `tiers(mode)`, `board(boardKey, limit)`,
`hcLadder(class)`, `top(mode)`. The sweep owns the concurrency pool
(`--concurrency`, default 4). Request wrapper:

- `AbortSignal.timeout(20000)`.
- Retry 3 times on network error, timeout, HTTP 408/429/5xx with exponential
  backoff (1s, 2s, 4s + up to 250ms jitter). Honor `Retry-After` when present.
- Any other non-2xx or invalid JSON throws a `RequestError` with status and
  body excerpt; no silent nulls.
- Validate minimal response shape at the boundary (rows array, numeric total,
  known class list); malformed response fails the task.
- The sweep's worker pool keeps at most `concurrency` fetches in flight.

### Tests

`node --test tools/leaderboard/test/` (no live network):

- `plan.test.mjs`: baseline task count from fixture `/tiers` (all-class for
  every tier; per-class only for `runs > 100`; HC gaps); incremental plans no
  boards when tier summaries are identical; one changed tier plans its class
  boards; crossing the 100-run gate either way plans class boards; vanished
  tier plans its stored boards; `--full` plans all; `--full` with an open
  sweep is a usage error.
- `diff.test.mjs`: canonical hash stable across key order; entered/exited/
  moved/pending/promoted deltas against previous entries; no deltas for a
  board's first snapshot; `/top` hash ignores `computed`.
- `api.test.mjs`: mock HTTP server tests retry on 503, Retry-After handling,
  fail on 400, timeout, concurrency cap.
- `sweep.test.mjs`: mock server with fixture API: baseline populates schema;
  `/tiers` failure before planning leaves no sweep row; second sweep with
  unchanged data makes only tiers/ladder/top requests and adds no board or
  top snapshots; changed tier fetches only its boards and records deltas;
  vanished tier records exits and is removed from `tier_summary`; kill after
  some tasks, rerun resumes without refetching done boards and completes with
  identical rows; `status` output.

## Verification

- `node --test tools/leaderboard/test/` green.
- Manual live smoke: `node tools/leaderboard/snapshot.mjs sweep` on a fresh
  temp DB with `--concurrency 4` completes; second `sweep` runs fast, makes no
  new board snapshots when nothing changed; `status` reports counts.
- Live run on the default DB produces the baseline; a forced change
  (`--full`) re-plans all boards and leaves `runs` count stable.

## Trade-offs and open points for the builder

- No rate limit is advertised by the API; default concurrency 4 and retries
  are the politeness policy. If live runs see 429s, concurrency is a CLI flag.
- Detail sheet capture (`/runs/<id>`) and player profiles are deliberately out
  of scope; `runs` and `run_details` facts in `/runs` are not required for the
  boards and can be added later as a separate queue without schema changes to
  the snapshot tables.
