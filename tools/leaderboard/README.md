# Leaderboard Snapshot

Captures point-in-time snapshots of the D2 Survivors online leaderboard (`https://d2survivors.lol/leaderboards/`) from its public API (`https://api.d2survivors.lol/v1/lb`) into one local SQLite database, and keeps capturing incrementally with per-sweep snapshots and board deltas.

Node 22+ ESM, built-ins only (`node:sqlite`, `node:crypto`, global `fetch`). No dependencies.

## What it captures

- `/tiers` and `/tiers?mode=hc`: tier summaries (runs, players, best run, classes) for every listed tier.
- Top-100 boards for every listed tier, both modes: the all-class board, plus one per-class board (`?class=`) for each class in a tier whose `runs > 100`. A tier with `runs <= 100` fits entirely in the all-class response, so per-class calls are skipped. Board responses include ranked `rows` (1..100, full run fields and `build[]`) and `checking` pending rows (rank 0).
- Hardcore ladder: all-class plus one call per class (9 calls per sweep).
- `/top` and `/top?mode=hc`: both modes' top snapshot. The server `computed` timestamp is ignored for change detection; a row is stored only when content changes.
- `details` command (separate, optional): `/runs/<id>` full detail sheet for every run in `runs`, stored brotli-11-compressed in `run_details`.

## Commands

```sh
node tools/leaderboard/snapshot.mjs sweep [--full] [--db <path>] [--concurrency <n>]
node tools/leaderboard/snapshot.mjs details [--db <path>] [--concurrency <n>] [--limit <n>] [--order newest|oldest] [--shard <index>/<count>]
node tools/leaderboard/snapshot.mjs status [--db <path>]
```

- `sweep`: baseline on an empty database; incremental on later runs; resumes an open sweep.
- `--full`: on a complete database, re-plans all boards (kind `full`) and records deltas against previous snapshots. On an open sweep `--full` is a usage error (exit 2); resume or finish the open sweep instead.
- `--concurrency <n>`: max concurrent fetches for a sweep (default 4; positive integer).
- `--db <path>`: database path. Default `work/leaderboard/leaderboards.sqlite` (created with parent dirs).

Exit codes: `0` sweep complete, `1` failed or incomplete (failed tasks stay pending and resume on the next `sweep`), `2` usage error.

`status` prints the last completed sweep, open sweep progress (`done/total`, pending), row counts (`runs`, `board snapshots`, `board changes` with last-sweep changes, `ladder snapshots`, `top snapshots`, `run details` fetched/gone/pending), and the database file path and size.

## Run details backfill

`details` fetches `/runs/<id>` for runs in the `runs` table that have no `run_details` row yet, in `runs.ended_at` order (`--order newest` default, or `oldest`), bounded by `--limit`. It is independent of sweeps: new runs captured by later sweeps are picked up automatically because they simply lack a row. Each run commits in its own transaction, so stopping or a failure loses at most the in-flight rows; rerun to resume (failed runs remain pending, exit 1).

- `run_details` (`WITHOUT ROWID`): `run_id` PK → `runs.id`, `state` (`fetched` | `gone`), `fetched_at`, `payload` BLOB (brotli quality 11 of the full JSON response; NULL for `gone`). A 404 from `/runs/<id>` is stored as `state = 'gone'` and never retried; a second commit for the same run never overwrites the first.
- Storage measured on a 40-run sample: raw JSON ~13.7 KB/run, brotli-11 ~3.7 KB/run → ~2.5 GB for 670k runs. Compression CPU ~8.5 ms/run (about 1.6 h single-threaded for all runs); network time dominates the backfill.
- Progress is logged every 1000 runs (`details progress: n/total`). Default concurrency 4.
- `--shard <index>/<count>` limits selection to runs where `runs.rowid % count == index`, so separate processes can split the pending work (for example one direct process and one through a proxy) without overlap. SQLite uses WAL with a 10 s busy timeout, so sharded processes can share one database.
- Exit codes match the CLI: `0` complete or nothing pending, `1` failed/incomplete, `2` usage error.

## Schema

One SQLite database (WAL mode, `meta.schema_version = "1"`):

- `meta`: schema version.
- `sweeps` (`open`/`complete`) and `sweep_tasks` (`pending`/`done`, `fetched_at`, `last_error`): one sweep and its planned tasks.
- `tier_summary` and `tier_observations`: last completed tier summaries and per-sweep observations.
- `boards`, `board_state`, `board_snapshots`, `board_entries`, `board_pending`: parsed board keys and current snapshot pointers, snapshots (stored only when content hash changes), ranked entries, and pending positions.
- `board_changes`: per-sweep deltas (`entered`, `exited`, `moved`, `pending_entered`, `pending_exited`, `promoted`).
- `runs`: runs keyed by stable run `id`, upserted from ranked and pending rows, with `first_seen_sweep` and `last_seen_sweep`. Runs pushed off a board are retained.
- `hc_ladder_snapshots`: snapshot rows stored when the canonical ladder JSON hash changes (`class` NULL for `all`).
- `top_snapshots`: snapshot rows stored when content (excluding `computed`) changes.
- `run_details`: brotli-compressed `/runs/<id>` payloads, one row per run (`fetched` or `gone`).

Schema version 2 adds `run_details`; opening a version-1 database creates the table and bumps `meta.schema_version` in place.

## Incremental semantics

- A listed tier is changed when it is new, or when `runs`, `players`, `best.time`, `best.name`, `best.class`, or the `classes` set differs from `tier_summary`. Unchanged tiers plan no board tasks; observations are still recorded.
- A tier in `tier_summary` that vanishes from `/tiers` is planned once from its stored summary so exits are captured, emits no observation, and is removed from `tier_summary` when the sweep completes. If it reappears later it plans as changed.
- Class-gate: a changed tier gets the all-class board plus per-class boards when `old runs > 100` OR `new runs > 100`, using the union of old and new classes, so crossing the 100-run boundary either way never drops a captured class rank without recording exits.
- A board's first capture (including every baseline board) writes no `board_changes` rows; the snapshot is the initial state.
- Every sweep also plans the 9 Hardcore ladder tasks and both `/top` tasks.

**Documented limit:** `/tiers`-driven change detection compares counters and best-run fields. A same-sweep removal-plus-addition that keeps `runs` and `best` identical is not detected until a `--full` sweep. Run `--full` periodically (e.g. weekly).

## Resume behavior

Planning (sweep row, observations, all tasks) commits in one transaction before any task fetch. If a sweep fails or is killed mid-task, the open sweep keeps its complete task list; completed tasks stay `done`. Rerunning `sweep` (without `--full`) resumes the open sweep: it fetches only pending tasks, writes no duplicate snapshots or deltas, and completes with the same rows as an uninterrupted run. Tiers fetched in step 2 happen before any sweep row exists, so a `/tiers` failure leaves the database untouched.

## Politeness

- Default concurrency 4, bounded by `--concurrency`.
- 20s timeout per request.
- Retries 3 times (4 attempts total) on network errors, timeouts, and HTTP 408/429/5xx with exponential backoff (1s, 2s, 4s + up to 250ms jitter); honors `Retry-After` on 429/503. Other 4xx, invalid JSON, and wrong response shapes fail immediately.
- Response validation rejects malformed boards, tiers, ladders, and tops; a failed task writes no partial rows.

## Size expectations

Measured 2026-12-28: Softcore 2,156 tiers / 15,000 tier-class pairs; Hardcore 1,245 listed tiers / 4,563 pairs. A full baseline is about 17,278 board requests (SC 14,873; HC 2,405). Later unchanged sweeps make only 13 requests (2 tiers + 9 ladders + 2 tops).

## Non-goals

- No `/players/<id>` profile crawl.
- No web UI, scheduler, server, or exported JSON/CSV; the SQLite database is the snapshot.

## Tests and API override

Tests use a local mock HTTP server and never touch the live API:

```sh
node --test tools/leaderboard/test/
```

Set `LEADERBOARD_API_BASE` to override the API base URL (default `https://api.d2survivors.lol/v1/lb`); tests use it to point the CLI at the mock server.
