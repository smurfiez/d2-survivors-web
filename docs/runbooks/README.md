# Runbooks

What to do, step by step, when you run the game for other people. Find the moment you're in, open the page, and follow it in order.

If you've never touched a live server of this game, read [the rules](#before-you-touch-a-live-server) first.

## First setup

| Runbook | What it's for |
|---|---|
| [Settings and secrets](../setup/README.md) | Every setting and key, what it does and where it goes |
| [The VPS](../../deploy/README.md) | The website's server: Caddy, the downloads, the scripts that put a build there |
| [Set up a server](set-up-a-server.md) | From an empty Linux server to a running online server and replay service |
| [The report service](../../deploy/report.md) | The in-game REPORT form, filed as GitHub Issues by a Pages Function or the Node service |
| [The plain website](../../deploy/site.md) | The wiki, the leaderboard and the download page |
| [The beta app and the beta server](../../deploy/beta-app.md) | A second app and server where an update is tried first |
| [A second replay computer](../../deploy/pc-replay/README.md) | A spare PC that helps check runs |
| [The watchdog](../../deploy/watchdog.md) | Turns a dead Hetzner dedicated server back on |

## A release

| Runbook | What it's for |
|---|---|
| [Releasing](../release.md) | The whole path from a change to the players: gates, changelog, builds |
| [The live release](../../deploy/live-release.md) | The one command that builds, checks and ships the desktop apps |
| [The stage](../../deploy/stage.md) | An update played on your own computer before any player gets it |

## An update of the server

| Runbook | What it's for |
|---|---|
| [The online server on your own box](../../deploy/selfhost.md) | How it runs there, the update script, the rollback, the shards, the disk |
| [The beta's update](../../deploy/beta-update.md) | The same update on the beta server first, and its steps by hand |
| [The online server](../../deploy/online.md) | Its settings, the shut switch, replays, alerts |

## Something is wrong

To watch a server closely, on a release day or while something is wrong: `bash tools/watch-live.sh`.

| Runbook | What it's for |
|---|---|
| [The online server's runbooks](../../deploy/online.md#runbooks) | One for each alert: replays piling up, the replay service down, runs refused, a save missing |
| [Moderation](moderation.md) | A suspicious run, a cheater, an appeal, a bad name |
| [Back up and restore](back-up-and-restore.md) | A damaged save, a lost account, a dead box |
| [Rolling back the server](../../deploy/selfhost.md#rollback) | The server before the last update, put back |

## Closing

| Runbook | What it's for |
|---|---|
| [Close online play](shut-down.md) | A planned end: announce, let players copy their saves, close, delete the data |
| [Take the site down](../takedown.md) | A rights holder asks: everything down within the hour |
| [The old leaderboard service](../../deploy/leaderboard.md) | Retired: what is left of it in the repo |

## Before you touch a live server

Each of these cost the original project an outage or a lost evening.

**Before the update**

1. **One person drives.** One person runs every command of an update. Everyone else keeps their hands off the server until online is open again.
2. **Do the slow work first.** Builds, uploads, smoke tests and simulations all go before the players are locked out. What's left inside is the restart and the swap of the installers. Aim for under ten minutes.
3. **The server and the apps go out together.** An app that is newer or older than its server gets refused. `--min-build` and `--installers` do both in one restart ([the short hold](../../deploy/live-release.md#the-short-hold)).
4. **Keep each released build's replay kit.** A run can only be checked on the build that played it. Without the kit, the runs of everyone who hasn't updated wait for ever ([replay kits](../../deploy/online.md#players-apps-on-other-builds-replay-kits)).
5. **Know the way back before you start,** and have its command ready.

**During it**

6. **Watch every step's output to its end.** Most scripts stop and say why. A window that nobody reads just stays closed.
7. **Fix a mistake in every copy.** The same lines often live in several scripts: `tools/selfhost/box-image.sh` and `tools/selfhost/box-beta.sh`, for one. Search for all of them, test, then run again.

**After it**

8. **After an update that stopped, look for a stale notice.** `npm run online:mod -- update --env live` shows it. While an old one is set, the server refuses every new run, even with online open. Clear it with `update clear --reason "..."`.
9. **Play each mode once** before you walk away, and watch the log for half an hour.

**Every day**

10. **Heavy database queries stall the players.** The database is one file read by one thread, and everyone waits for it. On live, look things up by id or by an indexed range. Run anything bigger on an unpacked backup on another machine.
11. **Watch the disk grow.** The state, the backups, the images and the logs all grow, and a full disk stops the server. Check it weekly.
12. **Test a restore before you need one** ([how](back-up-and-restore.md#testing-a-restore)). Then unpack backups on any machine except the live box.
