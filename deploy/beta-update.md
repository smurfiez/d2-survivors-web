# The beta's online update (HOR-7810)

How the beta's online server gets a new build, and the steps every online update shares, live's too. The beta server runs beside live on the box ([beta-app.md](beta-app.md#the-beta-server-on-the-box)). Players meet one announced interruption ([online.md, An online update](online.md#an-online-update)).

This matters only if you run a beta server, or want to know what live's update does step by step.

<!-- covers:
  tools/replay/updateClear.ts
  tools/replay/net.ts
  online/test/betaUpdate.test.ts
  tests/replayBox.test.ts
  tests/updateClearCleanup.test.ts
-->

**Why the care.** In November 2026 one update reached players with every replay failing (HOR-7804), no clear able to place on the boards (HOR-7806), and a replay box that had played an old simulation for days (HOR-7718). Each check had passed on its own. None had played an honest clear from start to end. [The honest clear](#the-honest-clear) does.

## Pass the stage first

Before the beta gets a commit, play the update on your own computer ([stage.md](stage.md), HOR-7871):

```bash
node tools/stage.ts --from <the beta's commit now> --to <the commit>
```

A fail is a fix to make before anyone is warned. The beta's commit now is its image's tag on the box (`docker images d2s-online-beta`).

## Running it

From a terminal, in a clean checkout of the commit to ship:

```bash
sh tools/selfhost/update-live.sh --env staging
```

It is live's update played on the beta's server ([selfhost.md](selfhost.md#deploys-after-the-switch)): build, warn, hold, restart, check, open. A server that doesn't answer is rolled back by itself. It touches nothing of live's, and takes no `--reshard` or `--board-reset-above`. When nobody plays, `sh tools/selfhost/box-beta.sh update` does it with no warning.

Then, from the same commit:

- **The simulation:** `node tools/replay/bundle.ts put staging`. It's also kept under its commit (HOR-7841), so older runs still prove.
- **The beta app:** [built and uploaded](beta-app.md#building-it).
- **`/next/`,** only if you serve the browser beta: `deploy/deploy.sh --preview`. It plays from the player's own files. If the server holds no sim pack for them, every start is refused (HOR-7863). `node tools/replay/bundle.ts page-data <kept build>` says which data a build plays on.

No prompt should appear once the update has started. One that does is a bug to fix (HOR-7840).

## Nothing stuck before the warning (HOR-8035)

`maintenance.ts watch` counts a clear that has been "being checked" for over 30 minutes as players blocked, even one from before the update. A good update was once rolled back over one such clear. So, before the warning:

1. **See that nothing has been checking for long:** `npm run online:mod -- alerts --env staging` has no `checking` row firing. A few minutes is normal. Over 10 minutes is stuck: settle it first, or don't start.
2. **Settle the waiting clear, never the refused run in front of it.** Do it only when you know why that run was refused, and that the player was honest:
   ```bash
   npm run online:mod -- settle-run <the waiting clear> --past-refused --env staging --reason "past its chain: its gap <refused run> is <ticket>, honest"
   ```
   On the refused run itself the server answers 409 and names the clear that waits behind it. Afterwards `npm run online:mod -- look --id <account> --env staging` shows the clear as `"proof": "proven"`.

## The update's steps

`node online/maintenance.ts <staging|live> <step> <state file>` holds the steps, and `update-live.sh` calls them:

| Step | What it does |
|---|---|
| `ready` | Checks that the server answers every call the update makes. Changes nothing |
| `baseline` | Writes down what is already wrong: alerts firing, replays parked. `verify` and `watch` only warn about those |
| `warn`, `wait` | Sets the notice: players are warned at 10, 5 and 1 minutes, and no run starts in the last 2. Prints the message for Discord, in English and Korean |
| `hold` | Shuts online for the update. Runs under way play on and are kept |
| `extend` | Moves the time players were told, when the update runs long |
| `release` | Opens online, once, and prints the second message |
| `verify`, `watch` | After the open: nothing is newly wrong since the baseline |
| `relapse`, `release --rolled-back` | Holds again to undo an update, then opens on the version before |
| `page-min` | The oldest beta page allowed ([below](#pages-left-on-the-old-build)) |
| `board-reset`, `board-reset-undo` | [5d](#5d-the-boards-started-over-past-a-tier) |

**If you shut online yourself, with no update's notice, it stays yours:** the update warns nobody and opens nothing. If an update already holds it, the next one takes the hold over.

### 4. The simulation, and the replay box takes it

`node tools/replay/bundle.ts box live` compares the replay service's code with this checkout's (`source` in its `/health`) and rebuilds it over SSH where they differ (HOR-7845). Then it hands over the simulation, reads `/health` again and stops if the box doesn't hold it. `--look` only reads.

### 5d. The boards started over past a tier

When a release makes high Terror tiers harder, their old clears shouldn't sit above new ones. This takes every clear past a tier off the boards. The heroes keep their tiers. The operator decides, for that one update: `update-live.sh --board-reset-above <tier>`, on live only.

- **What it does** (`online/src/boardReset.ts`), in one database batch, all or nothing: it copies each board row past the tier to `board_runs_reset` and deletes it. It moves each Hardcore hero past the tier to the deepest clear left. It keeps the reset in `board_resets` and writes a `board-reset` line in the moderation log. A dry run comes first and says how many of each.
- **It runs last before the open, still held.** A run begun before the reset that clears past the tier never places. If it fails, online stays held with the boards as they were, and it says what to run.
- **The undo:** `npm run online:mod -- board-reset --undo <at> --env live --reason "..."`. The `at` is in the moderation log's line and beside the update's state (`<state>.reset`). What it needs stays in the database for good.
- **After the open,** retire the replay jobs of older builds that no longer matter ([online.md](online.md#old-builds-jobs-retired-at-a-release)).

It was used once, past tier 249, when heroes past T250 started again at fixed tiers (HOR-8337, `terror.ts` `TIER_BOXES`, [saves.md](../docs/reference/saves.md#one-hero-a-class)).

## The honest clear

`tools/replay/updateClear.ts` (HOR-7810, HOR-7841), played locally by `node tools/replay/check.ts --only updateclear` (the server's code in Node and this checkout's replay service, held as an update holds it), and by hand against staging while an update holds it (`D2_BUILD_ID="preview <branch>" node tools/replay/updateClear.ts staging`). The release's modes gate (`tools/replay/modesGate.ts`) uses its hero puts.

1. **Its own account,** `smoke+load999999@d2survivors.example`, named UpdateCheck, whose code staging answers to the smoke key ([online.md, The smoke key](../docs/reference/online.md#the-smoke-key)). **Fresh** (HOR-7849): found with a save already, it's deleted and signed into again first.
2. **Its hero:** the harness's Sorceress who beat Hell's Baal (`tools/harness/heroes/sorceress-terror.json`), put whole by `POST /v1/save/softcore/smoke-save`, which only staging's smoke key opens (`online/test/smokeSave.test.ts`).
3. **A short run first, left** (20 seconds): the clear's place then waits on its proof, as a player's next run of the day does (HOR-7772's chains).
4. **A tier played** by the harness's bot through the game's own online page and run client, the start judged as a player's. Its calls carry the smoke key as `X-D2S-Past-Shut`, which the server honours only while an update holds online shut. Up to three offers till one is cleared.
5. **Proven** by its replay (up to 15 minutes), its chain too.
6. **On the board** for anyone: `GET /v1/lb/boards/tier-<n>` read signed out lists the run, written only for a run whose record was read against the save and kept (`boardRows.ts` `publishRun`).
7. **Its traces removed:** the account deleted (`DELETE /v1/me`), on every way out past the sign-in (`tests/updateClearCleanup.test.ts`).

`--deep N --class <cls> --slot <1-4>` plays one replay of Terror N instead, however it ends, on its own account (`deepAccount`), and waits for its verdict (HOR-8136 part 3); `check.ts --updateclear-deep 150,400` plays them locally. `--root <checkout>` plays another checkout's page (the build before an update, HOR-7841). Every call has a timeout (`tools/replay/net.ts`), and the calls safe to make twice are tried again on no answer, a 5xx or a 429, up to four times. It changes none of the server's checks and gives a player nothing.

## Rollback first

Roll back only if the update breaks the game or new runs. What was already wrong is a warning, never a reason. `update-live.sh --env staging` rolls back by itself when the new server doesn't answer: it puts `d2s-online-beta:rollback` back, starts it and opens with a message that says so.

## Rollback by hand, while held

- **Open online** when a held update won't be finished: `node online/maintenance.ts staging release <state>`. Or `npm run online:mod -- update clear --env staging --reason "..."`, then `npm run online:mod -- open --env staging --reason "..."`.
- **The server,** on the box: `docker tag d2s-online-beta:rollback d2s-online-beta:current`, then `systemctl restart d2s-online-beta`. The database's migrations stay, as they only add.
- **The simulation:** from a checkout of the commit before, `node tools/replay/bundle.ts put staging`.
- **`/next/`:** from the commit before, `deploy/deploy.sh --preview`, or a kept build with `--preview --publish <dir>`. `deploy/rollback.sh` is for the live site, not the preview.

## Pages left on the old build

This is only about the browser beta. A page left open would go on playing the build before (HOR-8106):

- **It reloads by itself.** The page asks `/next/build.json` every 3 minutes and as it comes back to a menu or the camp, and reloads there when the build changed. Never in a run ([release.md](../docs/release.md#the-sites-pages), `webBuild.ts` `onNewBuild`).
- **The server can refuse old pages.** `node online/maintenance.ts staging page-min <state> <commit>` sets the oldest commit allowed (`online/src/shut.ts` `PageMin`), and `page-min <state> clear` removes it. A page from before it gets 426 `build_old`, and its run under way may end ([online.md](../docs/reference/online.md#a-release-mid-run)).
- **That check is off for now.** No page sends its commit (`X-D2S-Page`) while `SEND_PAGE_HEADER` is `false`, and a page that sends none is never refused.
