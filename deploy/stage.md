# The stage: every update played on your computer first (HOR-7871)

One command plays an online update before any player gets it. It runs the old commit's server, replay service and pages with real history. Then it lets the new commit take over **the same storage while a run is under way**, as a real update does. After that come a heavy player, a thousand ordinary ones, and honest and cheating bots. Each check passes or fails with a plain reason.

It costs nothing and touches nothing outside your computer. Every server is a local process on its own storage, under `.stage/` (git-ignored).

<!-- covers:
  tools/stage.ts
  tools/stage/*.ts
  online/src/accountExport.ts
  online/test/accountExport.test.ts
-->

**Why.** Other tests play as a brand-new player: one run, one build. The worst bugs lived in history: hundreds of runs, old builds, pages left open, real items. You need this only if you update a public online server.

## Running it

From the checkout of the commit to ship:

```bash
node tools/stage.ts --from <the commit the server runs now> --to HEAD --smoke
```

- **`--smoke`** plays every scenario once, small. It takes about 5 minutes and says `smoke` in its report. The heavy player is then too light to catch a starved queue, so it isn't enough to pass an update.
- **Without `--smoke`** it's the whole stage: about 13 minutes on a 2026 Mac, with every core busy. Take the heavy lock around it if other jobs share the computer: `sh tools/heavy-lock.sh acquire stage`, then `release stage`.

It exits 0 only if every check passed. The report and every log are in `.stage/runs/<from>-<to>-<time>/`.

| Option | What it does |
|---|---|
| `--fixtures <dir>` | Real accounts' history ([below](#real-history-the-export)). Without it, the history scenario uses the first scenario's own accounts |
| `--only across,history,heavy,load` | Some scenarios. History without fixtures needs across before it |
| `--page-d2 <dir>`, `--server-d2 <dir>` | The game data the page and the server use (this checkout's `public/d2`) |
| `--box from\|to` | Which commit's replay service runs after the update |
| `--heavy-runs 400`, `--load-players 1000`, `--seconds 60` | The sizes |
| `--box-workers 2` | Replays at once. Use 4 or more on a bigger machine |
| `--keep`, `--work <dir>`, `--report <file>` | Keep the storage, choose the folder, write the report elsewhere too |
| `--no-keep-before`, `--no-commit-sims` | Break the update on purpose, for the red cases |

**Pass it before every update of the server** ([beta-update.md](beta-update.md#pass-the-stage-first)). A fail is a fix to make, never a check to skip.

## How it plays an update

- **The server** (`tools/stage/server.ts`) is one commit's own code, whatever the commit: its Worker, objects, rules, migrations and settings (`online/wrangler.toml` `[env.staging]`). Cloudflare's bindings are files (`tools/stage/stores.ts`): a SQLite file for the database and for each object, a folder for each bucket. Its clock only moves forward, and alarms, crons and the queue fire at their time on that clock.
- **The replay service** is the real one (`tools/replay/service.ts`), with its data folder kept across the update as on the real box.
- **The pages** are each commit's own game, played by the test bot (`tools/stage/bot.ts`). A page's clock is virtual, but it waits in real time while a call to the server is in flight (`tools/stage/realWaits.ts`). Without that, a slow computer made honest runs look too slow or too fast.
- **The update** (`tools/stage/across.ts` `update`): the notice and the shut, the old server stopped, the new build's files put, the replay service rebuilt where that commit's update does so, the new server started on the same storage, open again.

Each commit is checked out in a worktree under `D2S_WORKTREES`, or `.stage/worktrees/` if that isn't set, and removed at the end unless `--keep`.

## What it proves

**Across an update, and the bots** (`across.ts`): an old page's run ended before the update with its replay still queued, an old page's honest Terror clear placing on its board, and an old page's run under way across the update (played in real time, as a player's page is). Then the new page's run, and the bots.
- Old pages' runs are proven on their own build after the update (HOR-7841).
- The old page's Terror clear is proven and its place publishes itself.
- The new page's run is proven on the new build (HOR-7718; and a page whose game data has no sim pack can't start one: HOR-7863).
- Every cheating run is refused by its replay: damage ×1.5, speed ×1.1, god mode, a forged item; and a game clock at four times real time is ended by the server's clock check.
- Two hours on (the hourly sweep), no place "being checked" past 30 minutes.

**History replay** (`history.ts`): real accounts' records ([below](#real-history-the-export)), or the across scenario's accounts as they stood at its end (proven runs, refused cheats, a clear on its board), put into a fresh storage under the old commit, the update played, every tester back (each mode's save loaded).
- Every run proven before the update is proven after it, and every proven Terror board row stays proven.
- No tester's place "being checked" past 30 minutes with nothing holding it, once every queued job has been sent: a place whose chain is whole settles by itself (HOR-7858). The queue isn't exported, so the stage moves its clock past the server's 3-hour sweep (`replayer.ts` `STALE_MS`), which sends each such job again as it does on staging after a lost message. A place held by its own replay's error or by unproven runs before it is said, a moderator's (`replay-again`, `settle-run`), never a fail.
- Every item of every save passes the new build's item check (`src/game/saveCheck.ts`), with the page's item tables and with the server's (HOR-7861).
- Every hero starts a run on the page's own game data with no smoke key: the server holds its sim pack (`hasSimulation`, HOR-7863).

**Heavy player** (`heavy.ts`): synthetic players (`synthetic.ts`, the load test's protocol without its X-D2S-Load, so each end asks for its replay) on the new server and the box the update leaves; their replays play on a stand-in simulation (`run.ts` `standInBuild`: a build whose worker answers a scripted verdict after a fixed minute of the stage's clock) on the real box program.
- A chain with dead gaps settles: two runs on a build whose replays err, six places after; a moderator settles the first place past the gaps, and every place is proven (HOR-7858).
- Five fresh clears beside a bulk replay-again (400 runs across 5 builds, 4 of them dead, every replay erred, then asked again) are each proven within the alert's 30 minutes (HOR-7856).
- Two hours on, no place "being checked" past 30 minutes, and the server's own `checking` alert finds none.
- The background on the box the update leaves: a fresh server on the beta's own sample rules (a new account's runs are rarely replayed), a player's 20 runs left for the background's spare-room proving; every one proven within two hours and none waiting an hour (HOR-7845). The longest wait is said, and flagged past `maintenance.ts verify`'s 15 minutes.

**Load** (`load.ts`): the new commit's own load test (`tools/online-load.ts`, its local mode) with 1,000 players for a minute's ramp and three minutes held. No call the server failed (a 5xx other than the door's `full`, or none at all), no run the server ended under its player, and the load test's own watch on the computer never stopped it.

## Red first

Each case is a bug that once reached players, played as it happened (`tools/stage/cases.ts`). `node tools/stage.ts --red` plays them all in about 35 minutes, and passes only if the stage **fails** each one for the right reason. `--case <name>` plays one.

They check out old commits of the original project. A copy of this repo without that history can't play them.

| Case | Transition | What the stage says |
|---|---|---|
| `hor-7841-code` | 2477ad2fc → e03990233 (the server before commit sims) | old pages' runs and the Terror clear held "checking": "the run was played on build 2477ad2fc, and this replay plays e03990233", the clear's board row "checking" |
| `hor-7841-puts` | e03990233 → d786aa809, the build before never kept | the same, from the update's puts alone |
| `hor-7863-page-data` | d786aa809 → 09e581b1a, `/next/` on live's d2 | the new page's ticket refused (426 `build_old`, the game warning "16 runewords not in the tables"), and every hero's start 426 `no_simulation` |
| `hor-7856-7858-heavy` | 90717bb2d | five fresh clears wait 157-160 minutes behind a bulk replay-again of 320 jobs (HOR-7856); five of six places stay "being checked" after the settle past the dead gaps (HOR-7858) |
| `hor-7845-old-box` | 0a640307f → ca3b06612, the box left on the old service | the background parked: 0 of 20 runs proven in two hours, one waiting 139 minutes |


## Real history: the export

`GET /v1/admin/account/export` (`online/src/accountExport.ts`, admin key, read-only) reads one account as its records stand: its database rows, its objects' tables and its run logs. It never gives sessions, sign-in codes, identities or address hashes. The beta server answers it. **Live refuses it** (403 `export_off`) unless you set `ACCOUNT_EXPORT = "on"`.

```bash
node tools/stage/fixtures.ts pull
```

This pulls every beta account that played (`--all` for every account, `--id` for one) into `.stage/fixtures/<date>/`, with the admin key from `.env.deploy`. `node tools/stage/fixtures.ts show <dir>` says what a folder holds.

**These files are players' data.** Never commit or share them, and delete them when you're done. `tests/noGameFiles.test.ts` fails if one is tracked.

The queue isn't exported. The hourly sweep sends each waiting job again, as it does after a lost message.

## On the test runner

The stage can run on another machine, unattended. It needs:

- **Linux,** or WSL2 on Windows with the checkout on WSL's own disk (`~/`, not `/mnt/c`). Native Windows isn't supported.
- **Node 26 and git.** No Docker, no Chrome.
- **The whole git history** (never `--depth`), so it can check out both commits.
- **`npm ci` on that machine:** some packages are built for one platform.
- **Your extracted game files** in `public/d2` (about 1.1 GB). Copy them only to a machine of your own.
- **Memory:** 0.75 to 1.1 GB for each replay at once. `--box-workers 4` wants 16 GB free. A run takes about 1 GB of disk while it plays.

It needs no keys and no network.

```bash
node tools/stage.ts --from <the commit the server runs now> --to <the commit to ship> --box-workers 4 --report stage-result.json
```

```bash
node tools/stage.ts --red --report red-result.json
```

## What it doesn't cover

- **Miniflare and the real box:** the stage has its own stand-ins for Cloudflare's bindings. The server really runs under Miniflare ([selfhost.md](selfhost.md)).
- **The update script itself.** `tools/selfhost/update-live.sh --env staging` rehearses that on the beta server.
- **The replay box's real speed.** The heavy player's replays are stand-ins.
- **A real browser.** The pages are the headless game.
