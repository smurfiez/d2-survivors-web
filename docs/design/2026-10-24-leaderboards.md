# Leaderboards: runs sent to the VPS, a board in the camp, and the API the website reads

2026-10-24, on batch/next `023447e5`. HOR-2716. Built overnight on `claude/hor-2716-leaderboards` for the owner's review;
nothing deployed. The website's page (boards and statistics) is a second agent's, on the API below.

The owner's ask (24 Oct): "lb should be pushed and stores to vps. runs should contain: run difficulty, time. hero info:
gear, build/skills, stats, if hero has more stats that it should (pre-chest nerf, or altered hero, cheats). in game, can
we add something asset in town that when player interacts, opens the leaderboard? show different boards for normal, nm,
hell and a way to browse different TZ levels. each row a run and on click inspect run gear, skills, stats, etc. perhaps
top 100 per tier or something like that."

D2 1.14 has no leaderboard of its own; Battle.net's ladder ranked characters by experience, per realm and season. The
genre (Vampire Survivors, Halls of Torment, Path of Exile's race events) ranks runs by time or by how far they got. So:
a run here is a clear, ranked by its time, on a board of its difficulty or Terror tier, each row a hero you can inspect,
as a ladder's character can be.

## What a run is, and when it's sent

- **A run is a clear**, as the save already counts one (`win.ts` `winAtFall`):
  - **Baal on Normal, Nightmare or Hell**: its time is the run's time on that difficulty (`Game.ts` `difficultyTime`,
    `meta.ts` `timeOnDifficulty`), from the difficulty's start (a fresh run's first second, or the moment it went on
    past Baal or started from her bank) to his fall. The board is the difficulty's.
  - **A Terror tier's boss**, the Cow King's too: its time is the tier run's, from its first second to his fall (the
    tier run's `continuedAt` is its start, `terror.ts` `tierStart`). The board is the tier's, one board per tier. A
    replay's clear (HOR-1333) is a clear of that tier and counts the same, marked as a replay.
  - A death, Save and Exit or a closed tab sends nothing: only a clear is a run.
- **Sent as he falls** (`Game.ts` `bossFell`), once. The record is made then, with a random run id, queued in
  `localStorage` first and posted at once. A run that can't go (offline, the server down or busy) waits and goes the
  next time the game opens, when the browser comes back online and after the next run's end; each one at most 20
  tries over 30 days. The server takes each run id once, so a retry never makes a second row.
- **Never sent**:
  - a run that doesn't count for the save (`WinRun.counts`: a `?t=` start, a `?terror=` test tier);
  - a run started on a page where Cain's quests don't count (`quests.ts` `cleanPage`: any play-changing parameter,
    `?god`, `?t=`, `?power`, `?speed` and the rest of `PLAY_PARAMS`; a browser under automation, the harness; a dev
    build), or carried on from one (`tainted`);
  - from a dev build, unless `localStorage['d2s:leaderboard-dev']` is `1` on that machine, and then only to the dev
    server's own proxy (below);
  - when the player turns SEND MY RUNS off in the board's panel (it's on at first).

## What a run carries

One JSON record (`src/leaderboard/record.ts` `RunRecord`, version 1), about 8-15 KB:

- `runId` (random, 22 characters), `player` (the save's anonymous id, below), `name` (or null), `build` (the game's
  build line), `platform` (`web` or `desktop`), `lang`, `endedAt` (the client's clock; the server keeps its own too);
- `board`: `{ kind: 'difficulty', difficulty }` or `{ kind: 'tier', tier }`; `time` in seconds; `continued` (the run
  went on past Baal or started from her bank, so it began above level 1) and, for a tier, `act` (1-5 or `cows`),
  `replay` and its `affixes` (their names);
- `hero`: the class, level and experience towards the next, the golden glow;
  - **build**: each skill (id, name, level, its tree), each passive (id, name, level), the +1 tree picks, the slots;
  - **stat points**: the attributes as allocated (`Build.attributes`), and where they came from: the five-point cards and
    single points spent from her history, the unspent ones, her levels' and chests' total (`upgrades.ts` `statPoints`),
    Charsi's attribute ranks, Cain's Tomes;
  - **stats**: the character screen's rows as it shows them (`heroStats.ts`), label and value, in English, plus a few
    numbers for the statistics (life, the four attributes with gear, the resistances, Magic Find);
  - **gear**: each worn item by slot, as the save keeps it (`items.ts` `Item`, which the game draws in D2's boxes again
    with `readItem`), and its box's text in English (name, base, quality, lines) for the website, which has no D2 files;
- `flags`: the integrity marks the game found (below). The server adds its own.

## Integrity: who has more than she should

Each check runs in the game as the record is made, and again on the server from the record alone (the shared module,
`src/leaderboard/integrity.ts`). The server keeps the union. A flagged run is kept, shown with D2's red mark on its row,
and its reasons in red where it's inspected. **Boards show flagged runs by default, marked**; a toggle (and the API's
`flagged=hide`) hides them. Hidden by default would empty the Terror boards: every hero kept from before the chest cap
carries points past it.

| Flag | What it means | How it's told |
|---|---|---|
| `points` | More stat points than D2 gives at her level: a hero from before the chest cap (HOR-1487, 20 Oct), or an altered save | Her levels' and chests' points (`statPoints`, from her history: five a card, one a point spent, plus the unspent) over D2's for her level and difficulty (`d2StatPoints`: five a level past the first, Lam Esen's five on each difficulty reached, 505 at 99 in Hell). Charsi's ranks and Cain's Tomes are on top of it, as the game counts them |
| `attributes` | Her attributes don't add up | Each attribute as allocated against Charsi's ranks for it plus the cards and points her history spent on it; and the history's points against her total |
| `level` | Level or experience no hero can have | Level outside 1-99, experience below 0 or past what the level needs (`experience.ts` `xpForLevel`) |
| `time` | Faster than the game allows | A difficulty under 30:00 (five acts of six minutes, each boss coming at 6:00) or a tier under 6:00 |
| `gear` | Gear she can't wear | An item in a slot it can't go in, another class's own base (`items.ts` `canEquip`), an item this build couldn't have made (`readItem` refuses it), more than ten worn |
| `skills` | A build she can't have | A skill or passive not of her class, past its maximum level, or more of them than her slots |

Not flags: an imported save (SAVES → Import moves a save to another browser, the honest way) is carried as a note,
`imported`, shown in the inspect panel in grey. The server can't tell a hand-edited save that keeps every number
consistent; nothing on a client can. What it can tell is above.

## Identity and privacy

- **No accounts.** The save holds an anonymous id (`Save.leaderboard.id`: 16 random bytes, base64url), made the first
  time a run is sent, carried by save codes (a save moved to another device keeps its rows). The server never stores
  it: it stores and shows its SHA-256, cut to 16 hex characters (`publicId`), so a row can't be used to post as its
  player.
- **A name**, optional, set in the board's panel: D2's rule for a character name (2-15 letters, one `-` or `_` not at
  either end), Korean syllables allowed, checked against a short list of slurs (`src/leaderboard/name.ts`), by the game
  and again by the server. No name, or one refused: the row shows her class.
- **Never sent**: the address (the server hashes it with a salt that lives in memory, for the rate limit only, as the
  report service does), the device, the save, anything typed elsewhere. The report service's rules hold: nothing the
  client sent is echoed in errors, and the log has one line per run without the id or the name.
- **SEND MY RUNS** in the board's panel turns sending off (and drops what's queued).

## The API

The service is `server/leaderboard*.ts`, a Node process of its own beside the report service (the report service's
unit can't write to disk, and this one must): `127.0.0.1:8788`, behind Caddy's `handle /api/leaderboard*`. Every answer
is JSON (`application/json; charset=utf-8`, `nosniff`, `default-src 'none'`). The shapes are `src/leaderboard/api.ts`'s
types; the website imports them.

| Call | What it returns |
|---|---|
| `POST /api/leaderboard/runs` | A run record. `201 {"ok":true,"id":"<runId>","flags":[...]}`; the same run again `200` with the same body. Refusals are fixed codes: `400 {"error":"<field>"}`, `403 origin`, `413 too_large`, `415 content_type`, `429 rate_limited` / `busy` |
| `GET /api/leaderboard/boards/<board>` | `<board>` is `normal`, `nightmare`, `hell` or `tier-<N>`. Query: `flagged=show` (default) / `hide` / `only`, `class=<class>`, `limit` (1-100, default 100). `{ board, total, rows: [{ rank, id, name, class, level, time, endedAt, flags, continued, glow, replay?, act? }] }`, best run of each player's each class, fastest first (ties: lower level, then earlier) |
| `GET /api/leaderboard/tiers` | The tier picker's data: `{ highest, tiers: [{ tier, runs, players, best: { time, name, class } }] }`, tiers with runs, ascending |
| `GET /api/leaderboard/runs/<id>` | The whole record as stored, with `player` as its `publicId`, the server's `receivedAt` and the union of `flags` |
| `GET /api/leaderboard/players/<publicId>` | One player's runs, newest first, as rows: each hero's progress |
| `GET /api/leaderboard/stats` | The statistics: `classes` (runs, players, the furthest tier, the median time on each board), `builds` (each class's most held skill sets), `skills` and `passives` (each class's share of runs holding each), `items` (the most worn uniques and their share, by class and overall), `daily` (runs a day and the furthest tier a day, by class), `boards` (runs on each board). Query: `board=` to narrow to one board, `flagged=hide` to leave flagged runs out |

GET answers carry `Cache-Control: public, max-age=30` and are cached in memory as long; a new run clears the cache.
POST takes the website's origin (`LB_ORIGINS`, as the report service's `REPORT_ORIGINS`) or none (the desktop app's
main process), `Sec-Fetch-Site` `same-origin` or `none`, and `application/json`. No CORS is answered.

## Storage

- **The VPS runs Node 20**, which has no `node:sqlite` (22.5 has). So: one append-only JSON-lines file,
  `runs.jsonl` in `LB_DATA_DIR` (`/var/lib/d2s-leaderboard`, the unit's `StateDirectory`), a line per run as the
  server stored it, and an index in memory built from it as the service starts: each run's row and the few fields the
  statistics read, and where its line is in the file. `GET /runs/<id>` reads that one line. A half-written last line
  (a crash mid-write) is skipped.
- **Size:** 10,000 runs are about 120 MB on disk and 5 MB in memory. Past a few hundred thousand runs the index wants a
  database; the owner's call then (SQLite once the VPS has Node 22).
- Never in git. Backups are copies of the one file.

## Storage, revised 24 Oct

The owner's ask, the same day: "optimize run saving data". A stored run was about 11 KB (15.6 KB with a mercenary), most
of it the gear's written-out English lines, and the index held about 2.5 KB a run; the owner agreed the server needn't
keep every run's detail.

- **Compact records (version 2):** gear is the game's own item data packed (`src/leaderboard/pack.ts`), no English.
  The game draws a box from it as it draws its own (`describeItem`); the website loads the same code as a chunk of its
  own only when a run opens (217 KB gzipped, and the hosted itemstats.json), its page staying 30 KB gzipped (29.2 before).
  A record is about 6.5 KB as sent, 3.5 KB deflated at rest. Version 1 records still read.
- **Retention:** a run keeps its whole record only while it's in the first 100 of its board, overall or for its class
  (flagged runs under the same rules: shown, hidden or alone). Out of them, a summary of about 250 bytes stays, which
  the statistics and a player's page read. Summaries older than 90 days roll into daily totals per board and class.
- **A slim index:** the summary's strings shared, its build one shared string of dictionary numbers, its times small
  integers: 0.27 KB a run of heap.
- **Compaction** rewrites the file atomically (a new file, synced, renamed) as the service starts and once a day.
- Measured on 100,000 runs (deploy/leaderboard.md has the table): 1,598 MB on disk to 180 MB, 272 MB of heap to 27 MB,
  4.5 s to start to 0.5 s.

## Limits

- Body 64 KB (Caddy caps it first). A record: 10 skills and 10 passives at most, 10 items, 40 lines an item of 160
  characters, 60 stat rows, 12 affixes.
- POST: 20 an hour from one address, 1,000 an hour from everyone; 200 runs a day from one player id (a tier takes at least 6:00). GET: 240 a minute
  from one address.
- Builds whose line starts `dev` or `seed` are refused unless the service runs with `LB_ACCEPT_DEV=1` (only the local
  setup does).

## In the game

- **In the camp, a book on its stand:** D2's Moldy Tome, objects.txt's TowerTome (Act I, the Forgotten Tower's book the
  Countess's tale is read from), in its neutral mode, from the Town part (`tools/extract-town.ts`), standing by the
  stash. A book of the deeds of the camp's heroes reads as a board without a word of ours. Hover names it
  "Leaderboard"; a click or tap walks the hero up, and it opens within talk reach, as the stash does. An extraction
  from before it has no book: the Town part is extracted again, as a changed part always is.
- **Its panel** is D2's own, in the waypoint panel's art and place (the Town part's waygate background, its tabs):
  - four tabs, Normal | Nightmare | Hell | Terror;
  - Terror opens on the highest tier with runs, and a tier picker in the replay panel's style (HOR-1333's option A):
    the tiers ten at a time on five tabs, the arrows paging further, the tier picked lit;
  - its rows: rank, name, class, level, time, date, and D2's red mark on a flagged run; 100 rows, scrolled; the
    player's own rows in gold;
  - a row opens the run's hero: her gear in D2's item boxes on a paper doll, her skills and passives with their levels,
    her stats as the character screen shows them, the flags' reasons in red;
  - at its foot: the player's name and SEND MY RUNS.
- Desktop, English and Korean. The desktop app reaches the API through its main process,
  as REPORT does (`desktop/leaderboard.ts`), to `https://d2survivors.example/api/leaderboard/...` only.

## The local setup

- `node server/leaderboardMain.ts` with `LB_DATA_DIR=<dir> LB_ACCEPT_DEV=1` serves on `127.0.0.1:8788`;
  `D2S_LEADERBOARD_PROXY=http://127.0.0.1:8788 npx vite` passes `/api/leaderboard` to it, as `D2S_REPORT_PROXY` does.
- `node tools/leaderboard-seed.ts --out <dir>` writes example runs straight into a local data dir: every class, the
  three difficulties, Terror tiers 1-50, a few flagged. They're made from the game's own data (the harness's career
  checkpoints: real gear, real skills, real builds), their build line `seed`, their names "Seed…", and the tool writes
  only to a local folder or a local `http://127.0.0.1` service, never anywhere else. The production service refuses a
  `seed` build.

## Calls made (veto any)

1. A run is a clear: a difficulty's Baal, or a Terror tier's boss; deaths send nothing.
2. Times are from the difficulty's (or tier's) start, so a run continued past Baal counts its own difficulty only.
3. A replay's clear counts on its tier's board, marked.
4. Boards show each player's best run per class, so one player holds at most seven rows a board.
5. Ties: the lower level first, then the earlier run.
6. Flagged runs are shown, marked, by default; boards can hide them.
7. Heroes from before the chest cap are flagged `points`, as asked.
8. An import is a note, not a flag.
9. No accounts: an anonymous id in the save, shown only as its hash; an optional D2-style name.
10. SEND MY RUNS is on at first, and can be turned off in the board's panel.
11. The board's art is D2's Moldy Tome by the stash.
12. Storage is a JSON-lines file and an in-memory index (Node 20 on the VPS has no SQLite), in a service of its own.
13. Dev and seed builds are refused by the production service.
