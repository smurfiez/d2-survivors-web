# The leaderboard on a database: the study

2026-10-28, HOR-4117, after HOR-4106. The owner asked for "a long term and permanent solution": the service on a proper
database, SQLite, Postgres "or whatever", and whether Redis makes sense. This note is the study: one recommendation, with
the numbers measured on this Mac, a prototype that answers every board, ladder, player page and statistic the same as
today's index, and the way there. Nothing here is live; what is true now stays in
[deploy/leaderboard.md](../../deploy/leaderboard.md) and [leaderboard.md](../reference/leaderboard.md).

## The recommendation

**SQLite, through Node's own `node:sqlite`, one database file in WAL mode, after the VPS's Node goes to the current LTS.**
No Postgres, no Redis.

- **It's a file, like today's.** No daemon to run, upgrade, secure or back up apart; the service opens it as it starts.
  Backups are `VACUUM INTO` a copy (whole and consistent while the service runs), gzipped, as today's daily copy.
  Never a `cp` of the file alone: its WAL holds the latest writes (a copy made so here, beside an old WAL, read as
  malformed).
- **Its calls are synchronous** (`DatabaseSync`), as the index's are. The handler, the chains' walk and Hardcore's lives
  keep their flow: a request still runs start to end without an `await` in the middle, so two calls for one hero never
  interleave. Postgres's client is async, and every walk would need its own locking.
- **Nothing grows in memory with the runs.** The service holds the dictionary (a few thousand ids) and SQLite's page cache
  (16 MB here); boards and pages are index reads of a few hundred rows; the statistics read counters kept as runs come.
- **It starts in a fifth of a second** whatever the count (today's store: 2 s at 267k and 5.4 s at 1M here, 9-19 s
  live), so an update is a restart that Caddy covers by holding the requests that arrive meanwhile
  ([below](#updates-with-no-gap)).
- **No dependency.** `node:sqlite` is in Node 22.13+ without a flag (Node 24, the LTS, is the one to pick); the service
  stays dependency-free. On Node 20 it would take `better-sqlite3`, a native module built or downloaded at install, the
  service's first `node_modules`.

## The workload, from the code

| Call | What the index does today | As SQL |
|---|---|---|
| `GET /boards/<b>` (the API asks `hide`; the store's retention all four filters) | each player's best run with each class on the board, sorted, the first 100, and how many | `best` holds each player's best per board, filter and class, kept as runs come: an index range, `LIMIT 100`, and a `count(*)` of the range |
| its `unverified` list (tier and Hardcore boards) | the same, filter `unverified` | the same, filter 3 |
| `GET /tiers` | every tier board walked: runs, players, the best | `days` summed by board; the best's first row; players a count over `best` |
| `GET /players/<id>` | her runs, newest first, 500 | `runs` by `(player, received)` |
| `GET /hc/ladder` | every life sorted by level, experience, tier | `lives` by `(ranked, level, xp, deep, seq)`, `LIMIT 100`, and a count |
| `GET /runs/<id>` | the record's line read from the file by its offset | `records` by rowid: the deflated record |
| `GET /stats` (mode, a board or all) | every summary of the mode walked: counts, players, medians, shares, builds, modifiers, days | `stat` (histograms by value, so medians stay exact) and `days`, read as rows; no walk |
| `POST /runs`, `/hc/runs` | the day's count, a tier's band, dedupe by id, the summary in, its board's retention, a line appended | one transaction: `runs` (id unique), `best`, `days`, `stat`, and the record while the run is in a first 100 |
| a tier's band (`band`) | the class's damage and kills on the tiers around it | `runs` by `(board, class)`, the runs that count |
| `POST /deaths`, `/hc/checkin`, `/hc/act`, `/hc/checkout` | a hero's chain or life read, walked, set; a line appended | a row by key read and written |
| retention | on each run, its board's kept runs ranked again | a sweep, per board: the union of each filter's first 100, overall and by class; the rest's records go |
| the 90-day roll-up | daily: old summaries into their day's totals | `days` already holds every run; daily, the old summaries' counters taken off and their rows deleted |
| the admin tools (clean, remove, re-verify, wipe) | the service stopped, the file rewritten | transactions, with the service running |

## The numbers

Measured on this Mac (Node 26.10, SQLite 3.53) on runs copied from the seed's (`tools/leaderboard/db/fill.ts`): each its
own id, player (one per 30 runs) and day from 1 to 28 Oct, through the service's own `FileStore`, with a Hardcore life for
one run in 50 and a chain for one in 30. The VPS is slower: live, the store took 9-19 s to start at 267k runs where this
Mac takes 2-3 s, so read the times as five times faster than the VPS's. The runs share the seed's 1,442 builds, so
today's index pools their strings more than real runs allow: live, its heap is about 250 MB at 267k, twice what it is here.
SQLite's figures don't depend on that.

| | JSONL + index, 267k | SQLite, 267k | JSONL + index, 1M | SQLite, 1M |
|---|---|---|---|---|
| Start: spawn to the first answer (the real service; SQLite's least service) | 1.8-2.1 s | 0.19 s | 5.4 s | 0.22 s |
| Memory (RSS) as it starts | 380 MB (service and statistics' worker) | 115 MB | 727 MB | 119 MB |
| The index's heap, read whole | 118 MB (live: about 250 MB) | none | 373 MB | none |
| RSS after every query, the statistics too | the index's, and the worker's as much | 190 MB (78 MB before the statistics: V8's slack after them) | the same, twice | 176 MB (85 MB before) |
| Runs taken a second (POST's store work: day count, band, store) | 512 (p99 5 ms) | 527 (p99 15 ms) | 200 (p99 9 ms) | 159 (p99 24 ms) |
| Hardcore check-ins a second (a life read and written) | 273,000 (memory, a line appended) | 31,000 (a transaction each) | 211,000 | 14,000 |
| Board `hell`, top 100 (warm; cold) | 3-4 ms | 0.8 ms; 3.4 ms | 13 ms | 1.0 ms; 3.5 ms |
| `/tiers` | 16-18 ms | 8 ms | 64 ms | 36 ms |
| A player's page | 0.05 ms | 0.2 ms | 0.05 ms | 0.2 ms |
| Ladder (all; a class, living) | 1.5 ms | 0.5 ms; 1.7 ms | 3.4 ms | 0.7 ms; 7.6 ms |
| Statistics, all of Softcore | 1.4-1.5 s | 37 ms | **stack overflow** (5.2 s with a bigger stack) | 44-51 ms |
| Statistics, one board | 48-70 ms | 3 ms | 204 ms | 5.6 ms |
| Retention sweep, every board at once | (on each run) | 2.1 s | (on each run) | 7.0 s: per board, in steps |
| On disk | 261 MB compacted, 376 MB before | 457 MB | 569 MB compacted, 684 MB before | 1.17 GB |
| Migration from the file | | 30-53 s | | 149 s |

**Today's statistics break near 120k runs of one class.** `board.ts` `statsNow` spreads a class's runs into `Math.max`
(`highestTier`), and V8 takes about 124,000 arguments: at 1M runs (248k Barbarian runs here) `/stats` throws `RangeError:
Maximum call stack size exceeded`. Live, that's one class's runs within the 90 days passing ~120k: at the growth of 27-28
Oct, days or weeks away, whatever the store. A loop instead of the spread fixes it today, apart from this study.

**Where SQLite is slower:** a run taken (a transaction with its counters, 2-6 ms, still fifty times the live rate) and a
check-in (a row read and written in a transaction, against a map in memory). Its file is twice the JSONL's: `best` and its
two orders are a third of it (the synthetic players each play every board), and the players' counters per board most of
`stat`, which `best` can answer instead. Neither matters at this traffic or this disk; both can be cut.

**The same answers.** `bench.ts` migrates the file and asks both: every board, with each class and each filter; the tiers
of both modes; 40 players' pages in both modes; the ladder with each class, living or not; the statistics of both modes
and of four boards. 1,378 answers, 0 different, at 20k, 140k, 250k (the HOR-4106 load test's file), 267k and 1M runs (at 1M,
Softcore's whole statistics compared with a bigger stack: today's overflow it, above). Two things differ by design: a build set's ties (same runs, same tier) come by name in SQLite, in the order the index
read them today; and a tier whose runs are all flagged has no `boards.tiers` count of 0.

**Live traffic** is 130-190 log lines a minute, about 3 writes a second: SQLite takes fifty to a hundred and fifty times
that.

## The schema

The prototype's (`tools/leaderboard/db/lbdb.ts`):

- `runs`: the summary's columns (the build as the dictionary's numbers, a blob), `id` unique (the dedupe), `kept`;
  indexed by `(player, received)`, `(board, class, dp, kp)` for the runs that count (the band), `received` for the roll-up.
- `records`: a kept run's whole record, deflated (about 3 KB).
- `best`: each player's best run per board, filter (show, hide, only, unverified) and class, upserted with a row-value
  compare (`(time10, level, received, id) <`), indexed by the boards' order overall and by class. The boards' and the
  retention's rankings are ranges of it.
- `days`: `DayTotal` for every run as it comes, not only past 90 days: the counts, furthest tiers and days of the
  statistics and the tiers.
- `stat`: the statistics' counters for the runs that count, `(board, kind, class, key, val) → n`, on the run's board and
  its mode's (`*sc`, `*hc`): runs, players, levels, times by difficulty, skills, passives, uniques, mercenaries, build
  sets with their tiers, each skill's modifier with its board and time or tier. Histograms by value keep every median
  exact; the modifier's option is read as it is when asked, so an option the game takes away still counts as none.
- `chains`, `known`, `lives`: by key, as JSON, the ladder's columns beside a life's.

What it leaves to the build: the roll-up job (old summaries' counters off, `best` worked out again for those players),
the admin tools in SQL, and a tool that works out `stat` and `best` again from `runs` (after a change to what they count).

## Updates with no gap

**The simplest safe way: one service, a restart under a second, and Caddy holding requests meanwhile.**

- The service stops on `SIGTERM` (systemd's `restart`) by closing its server: it takes no new connection, answers what it
  has, closes the database and exits. Each write is one transaction, so a kill at any moment loses nothing committed.
- The new one opens the file and listens: 0.19 s from spawn to its first answer here, whatever the count.
- Caddy's block gets `lb_try_duration 5s` and `lb_try_interval 100ms`: a request that can't connect is retried until the
  service listens, for every method (Caddy retries a failed dial always; `lb_retry_match` is only for one that got
  through). The game's queue (runs) and HOR-4117's retried Hardcore calls are the backstop, and the downtime record stays.

**Two copies behind Caddy** would work too: SQLite lets two processes on one host open the same WAL file, any number of
readers and one writer at a time (`BEGIN IMMEDIATE`, `busy_timeout`), so a handover can overlap. But each copy must then
treat the database as the only truth: the dictionary read again when it grows, every hero's walk in one transaction,
the caches and rate limits each copy's own. That's work and risk for a gap the single restart already closes; keep it
for later if a restart ever isn't enough.

The admin tools (clean, remove, re-verify, wipe) run beside the service as transactions of their own: no stop for them.

## The migration, and the way back

1. The new service's first start finds no database and a `runs.jsonl`: it reads the file with today's `FileStore` (the
   same reading, the same skipped lines) and writes every table in one transaction (`migrate`), then renames the
   database into place. The file stays as it is.
2. **Verified** before it serves: `bench.ts`'s checks as a tool, every board with each class and filter, the tiers, every
   player's page, the ladder, the statistics of both modes and of each board, answered by the index read from the file
   and by the database, all the same, or it refuses to start and says what differs.
3. **No lost runs, and a gap of seconds:** the migration takes 30-50 s here at 267k, so minutes on the VPS: too long to
   stop for. So it migrates a copy of the file while the old service runs, then the old one stops, the lines appended
   since the copy (the file only grows between compactions; a compaction meanwhile means starting again) are read into
   the database (runs by id, a hero's chain or life its last line), and the new one starts. The downtime record forgives
   the check-ins of those seconds.
4. **The way back:** an export writes the database as a `runs.jsonl` (compaction's lines), so rolling back to the JSONL
   service keeps every run taken since. The day's backup of the file is there too.

## Redis: no

What it would bring: sorted sets for the boards (`ZADD` with the time as the score, `LT` to keep each player's best), and
a cache. SQLite's `best` answers a board in under a millisecond, and the service already caches its answers 30 s. Redis
holds everything in memory, the very thing to end here, with its own persistence to set (RDB or AOF), another daemon on a
shared VPS, and the statistics' medians and shares still to work out elsewhere. With SQLite it solves nothing.

## Postgres: no

It would answer every query here (the SQL is the same), and it's the right tool for many writers or many machines. This
service has one writer at three requests a second, on one VPS shared with other sites. It would add a server process to
run, configure, secure, back up (`pg_dump`) and upgrade (a major version a year, `pg_upgrade` or a dump and restore), a
few hundred MB of memory of its own, a client library (`pg`, the service's first dependency) and connections to pool.
And its client is async: every walk would need a transaction with its rows locked, or two calls for one hero could
interleave, where today's code relies on running each request start to end.

## The phases

| Phase | What | Rough effort |
|---|---|---|
| 0 | Node on the VPS to the current LTS (the report service runs on it too); the service can then run its TypeScript as it is | the owner, an hour |
| 1 | The store on SQLite under `RunStore`: `runs`, `records`, `best`, `days`, chains, lives; boards, tiers, players, ladder, band and the day's count as queries; the migration with its check, the export | 2-3 days |
| 2 | The statistics from `stat`, the worker reading its own connection; the counters' rebuild tool; the players' counters per board from `best` | 1 day |
| 3 | The roll-up and retention sweeps, a board at a time; the admin tools in SQL; the backup timer on `VACUUM INTO` | 1 day |
| 4 | No gap: `SIGTERM` closing cleanly, Caddy's `lb_try_duration`, an update measured end to end | half a day |
| 5 | The load test in the repo at 1M runs, with budgets the tests hold (start, memory, each answer) | half a day |

## What needs the owner

- **The Node upgrade on the VPS** (phase 0). Nothing else: no new daemon, no new package.
- The cutover's minute of downtime, or the copy-then-tail way, when phase 1 goes live.
- Caddy's block (two lines) goes live through `update-site.sh`, as every change to it.

## How it was measured

`tools/leaderboard/db/`: `fill.ts` (the runs files), `bench.ts` (today's store timed, the migration, the checks),
`start.ts` (SQLite opened and every query timed, cold and warm), `insert.ts` (runs and check-ins a second, both stores),
`serve.ts` and `gap.ts` (spawn to the first answer). No Postgres or Redis is on this Mac, and none was installed: their
parts are from what each is.
