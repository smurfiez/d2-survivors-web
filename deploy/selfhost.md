# The online server on your own box (HOR-8536)

> **Fork note (unused upstream doc):** This fork does not use upstream's VPS/Electron scripts, `.env.deploy`, or `api.d2s.smurfiez.com`. For live fork deploys (Cloudflare Pages + `https://d2s-api.smurfiez.com`), use [tools/browser/README.md](../tools/browser/README.md), [.opencode/skills/game-update/SKILL.md](../.opencode/skills/game-update/SKILL.md), and `../d2-private-server/AGENTS.md`.

How the online server (`online/`, [docs/reference/online.md](../docs/reference/online.md)) runs on one Linux box, how to update it, and how to go back. To install it from nothing, follow [Set up a server](../docs/runbooks/set-up-a-server.md).

The server was written for Cloudflare's Workers, Durable Objects and D1, and still runs the same code. The original project moved it to its own box in November 2026 to stop paying by the request ([what it cost](../docs/history/online-costs.md)). Nothing deploys to Workers any more (HOR-9552), and `online/wrangler.toml` has no live environment.

The measurements come from two Hetzner machines, given as examples of size: the CCX33 (8 vCPUs, 32 GB, until 3 December 2026), then the AX42 (8 cores, 16 threads, 61 GB): [why it changed](../docs/architecture/server.md#why-the-machine-changed).

The scripts reach the box as `.env.deploy`'s `D2_SERVER_HOST`, else `D2_REPLAY_HOST`.

> Everything here matters only while you run a public online server. Offline play needs none of it.

<!-- covers:
  online/selfhost.wrangler.toml
  online/selfhost/serve.mjs
  online/selfhost/stalls.mjs
  online/selfhost/settle.mjs
  deploy/raid.sh
  online/src/selfhostMove.ts
  online/src/shards.ts
  tools/selfhost/**
  deploy/selfhost/**
-->

## What runs where

The bundle that wrangler builds (`online/dist/worker.js`) runs under **Miniflare**, Cloudflare's local runtime, with workerd inside. `online/selfhost/serve.mjs` starts it, in the image `deploy/selfhost/Dockerfile`, under the unit `deploy/selfhost/d2s-online.service`. Each Cloudflare binding has a stand-in:

| Binding on Cloudflare | On the box |
|---|---|
| The Worker (`fetch`, `scheduled`, `queue`) | The same bundle under workerd: eleven processes (`--shards 11`) on `127.0.0.1:8799`-`8809`, or one on `8799` ([Several cores](#several-cores)) |
| `ACCOUNTS`, `GATE`: Durable Objects with SQLite | workerd's own objects, one SQLite file each under `/var/lib/d2s-online/v3/do/`. See "Objects" below |
| Alarms (a run's silence, the settles) | workerd's alarms, on the same files |
| Cron triggers `17 * * * *`, `*/5 * * * *` | `serve.mjs` fires each on its minute (UTC). A process that's down at :17 skips that hour's sweep. The hourly one waits while the RAID resyncs ([After a reboot](#after-a-reboot)) |
| `DB`: D1 | Miniflare's D1: one SQLite file (`v3/d1/`) with one writer. A statement takes microseconds, but 3,000 runs ending in one minute queued up to 20 s |
| `TABLES`, `RUNS`: R2 | **They stay on Cloudflare's R2,** reached over its S3 API ([The buckets stay on R2](#the-buckets-stay-on-r2)) |
| `REPLAYS`: Queues | Miniflare's queue, in memory. See "The queue" below |
| `REPLAYER`: Containers | None. The replay service on the box (`127.0.0.1:8791`) plays every replay, and a second computer too if you have one (`REPLAY_PLACE`) |
| `LB_LIMIT`, `PLACE_LIMIT`: rate limiters | Miniflare's limiters: one machine, one count |
| `EMAIL`: Email Service | Nothing: Miniflare only logs the mail. Resend sends it (`mail.ts`, `RESEND_API_KEY`) |
| `caches.default` (`tables.ts`) | Miniflare's cache, or none: a process reads each table once |
| Turnstile | Unchanged: a call to Cloudflare's free API |
| Workers Logs, `wrangler tail` | `journalctl -u d2s-online` |
| `cf-connecting-ip` | Still Cloudflare's: the API's name stays behind its proxy, and the box accepts only Cloudflare (Authenticated Origin Pulls) |

**Objects.** `AccountObject` runs its calls one at a time, so a call out that never came back would hold its account until a restart. R2 calls are given up on after 30 s and calls between shards after 60 s (`online/src/deadline.ts`, logged as `[deadline]`). A turn past 20 s is logged as `slowTurn` ([online.md](../docs/reference/online.md#the-pieces)). The gate is never evicted (`preventEviction`), because it keeps its places in memory and writes them once a minute.

**The queue.** Miniflare hands the Worker one batch at a time, and a batch ends with its slowest message. So:

- Batches hold up to 20 messages, gathered for a second. Where `SELFHOST` is 1, `consume` (`replayer.ts`) handles a batch's messages at once.
- Where `SELFHOST` is 1, every job goes to the replay box by collect (`onBoxByCollect`): handed over at once, its verdict asked every minute. A verdict comes up to a minute after its replay.
- Messages live in memory, so a restart loses those in flight. The first five-minute cron after a start parks each lost job for its pull (`shelveLostAtBoot`).

## The buckets stay on R2

Run logs are too big for the box. In its first weeks the original server got about 68,000 logs and 37 GB a day. So `RUNS` and `TABLES` stay on R2:

- Where the env file has `R2_S3_KEY_ID`, the server reads both as `S3Bucket` (`online/src/s3Bucket.ts`): get, head, put, delete and list over R2's S3 API, signed with AWS Signature V4, with 5xx and 429 tried again.
- Each release's simulations, kits and tables go in by wrangler, from your computer.

**What you create:** an R2 API token with Object Read & Write on your live buckets, and on the beta's if you run one. Its two halves go in `.env.deploy` as `R2_S3_ACCESS_KEY_ID` and `R2_S3_SECRET_ACCESS_KEY`, and in the box's env file ([below](#the-boxs-env-file)). Nowhere else.

**Pruning** (`online/src/replays.ts` `sweepLogs`, as an account's runs end and by the hourly cron):

- A proven run's log goes once every act of it is proven. A refused run's goes 90 days after it ended. An unproven run that never placed loses its log after 30 days. A place, a replay or a cheat sign can hold a log longer ([online.md](../docs/reference/online.md#proof-by-replay)).
- Logs are gzipped (`online/src/logStore.ts`), about 2.7 times smaller. Every reader still takes the older plain ones.
- **Never delete run logs from the bucket by hand.** The account's object must mark the run as it goes. Without the mark, a replay is asked for that fails, and a place on the board waits behind it.
- Keep an eye on the bucket. Before unproven logs expired, it grew to 1.06 TB in four weeks. At 30 days it should hold about 0.5 TB for a game that size.

**What it cost** at that size (list prices, December 2026; check today's):

| Line | Volume | Cost |
|---|---|---|
| Writes (Class A) | about 70k a day | about $5 a month |
| Reads (Class B) | 1 to 2 million a month | inside the free 10 million |
| Storage | $0.015 a GB a month | about $16 at 1.06 TB, $8 at 0.5 TB |
| Egress | none charged | $0 |

`tools/selfhost/s3check.ts` measures each call from where it runs.

## Capacity

Measured on a Mac with the load tool (`tools/online-load.ts`): one process, Softcore batches of 60 s, 30% Hardcore, an empty state.

| Load | Requests a second | CPU | Memory | Batch p50 / p95 / p99 | Errors |
|---|---|---|---|---|---|
| 750 players | 69 at the ramp, 37 held | 0.14 core | 0.7-0.85 GB | 5 / 11 / 19 ms | 0 of 24.5k |
| 3000 players | 275 at the ramp, 148 held | 0.48 core, 0.76 at the peak | 1.6 GB | 9 / 76 / 187 ms | 0 of 80k |

**Real players weigh much more than this.** On the CCX33, about 410 real players held the one process at 91% of a core, and `/health` took 0.6 to 3 s. One process runs its JavaScript on one thread and can't use more than one core. Hence [Several cores](#several-cores).

**Disk:** each object's file holds about 0.4 MB before any play, and about 1.6 MB for an active account. The server writes about 95 KB to disk for each request. After three weeks with about 18,000 objects the state was 63 GB.

## Sharing the box

The server and the replays share one box, on different cores. A replay on a shard's core slows every player on that shard. On the AX42 (a core's two threads are Linux's CPUs n and n+8):

| Service | Cores | Memory | Set in |
|---|---|---|---|
| `d2s-online` | 0-4 (`--cpuset-cpus 0-4,8-12`), `--cpu-shares 8192` | 12 GB at most | `deploy/selfhost/d2s-online.service` |
| `d2s-replay` | 5-7 (`REPLAY_CPUS=5-7,13-15`), 8 at once | 40 GB at most | `deploy/d2s-replay-ax42.service` |
| The nightly backup | CPUs 6-7 | | `deploy/selfhost/d2s-online-backup.service` |
| The beta's server and replays | any, at Docker's lowest weight (`--cpu-shares 2`) | 3 GB each | `deploy/selfhost/d2s-online-beta.service`, `deploy/d2s-replay-beta.service` |

- **To move the split with no restart:** `docker update --cpuset-cpus <cpus> <container>`, the replays' first. Then change the units to match, so a restart keeps it.
- The memory figures are caps, not reservations. Watch `docker stats` before you raise one.
- The beta runs on what live leaves idle ([beta-app.md](beta-app.md#the-beta-server-on-the-box)).

## The box's env file

`/etc/d2s-online.env` holds the server's secrets and settings (mode 600, owned by user id 1000, which the image runs as). [Set up a server](../docs/runbooks/set-up-a-server.md#4-the-online-server) writes it, and [the settings page](../docs/setup/README.md) explains every value. Four things to know:

- **`SESSION_KEY` and `ADDRESS_KEY` must never change by accident.** A new session key signs everyone out. A new address key orphans every email account.
- **`HOLD_BATCHES=0`:** each batch goes into the run's tables as it comes. With batches held, each one read its run's held rows back, up to 157,000 rows on the shard's one thread. Either way a batch is on disk once it's answered, so a restart loses none.
- **`SWEEP_CHECKING=off`:** the hourly cron skips `sweepChecking` (`index.ts`). It took 6 minutes of shard 0's thread an hour and proved nothing.
- **`LINEAR_API_KEY`** (optional, HOR-9453) files players' appeals in Linear. Put it in this file by hand. Without it, appeals wait for `npm run online:mod -- appeals --unfiled`.

A change takes a restart: `systemctl restart d2s-online`, or the next update.

## Several cores

One workerd process runs everything on one thread. Four clients at once on a CPU-bound request, on a Mac:

| Setup | Requests a second | CPU |
|---|---|---|
| 1 Worker, 1 process | 8.5 | 100% of one core |
| 4 Workers (4 isolates), 1 process | 8.5 | 99% of one core |
| 4 Durable Objects, 1 process | 8.3 | 100% of one core |
| 4 Miniflare instances (4 workerd processes) | 26.2 | spread over 4 processes |

Two processes can't share a state folder: each fires the alarms of every object in it, and two processes on one SQLite file corrupt it.

**So `serve.mjs --shards N`** (`online/src/shards.ts`) starts N workerd processes, each with its own port and state folder:

- **Shard 0** (`127.0.0.1:8799`, the state folder itself) alone has D1, the gate, the replays' queue and the two limits, and fires the crons. It holds no account, and Caddy sends it no player.
- **Shards 1 to N-1** (`8800` up; `<state>/shard-<k>`) hold the accounts, each on the shard its id hashes to (`shardOf`). Caddy spreads players over them (`least_conn`).
- **Any shard answers any call.** A call for another shard's object, and every D1 statement outside shard 0, goes over 127.0.0.1 to that shard's `/__shard/`, with a secret made at each start. Caddy refuses `/__shard/` from outside, and an owner refuses an object that isn't its own.
- **N > 1 needs the buckets on R2** (`R2_S3_KEY_ID`). `--local-r2` runs without, for a test.
- **Each shard is probed every second** (`online/selfhost/stalls.mjs`, HOR-9299), when there is more than one. A shard that took over 1 s to answer is logged once as it comes back: `{"stall": <shard>, "s": <seconds>, "at": <when>}`, 10 lines a minute at most. What shard 0 was doing then is in its `slowD1` and `slowEntry` lines ([online.md](../docs/reference/online.md)).

**One process against four shards** (2,000 Hardcore players, the same 4,000 objects, on a Mac):

| Route | 1 process p50 / p95 | 4 shards p50 / p95 |
|---|---|---|
| run batch | 1,688 / 11,813 ms | 29 / 2,252 ms |
| run start | 524 / 2,902 ms | 56 / 3,518 ms |
| save load | 19 / 1,695 ms | 4 / 120 ms |
| save actions | 16 / 1,737 ms | 5 / 114 ms |
| place (the door) | 14 / 1,778 ms | 2 / 147 ms |
| me | 23 / 1,741 ms | 11 / 541 ms |

One process was slow at half a core, because its thread also waits on every object's disk reads and writes.

**With real players:**

| Shards | Players at once | How it went |
|---|---|---|
| 1 | 410 | Full: `/health` 0.6-3 s |
| 4 (3 with players) | 900 | Each player shard full |
| 6 (5) | 600-850 | 20-85% of a core each |
| 6 (5) | 800, on a busy Sunday | 55-75% plus disk waits: saves took seconds, sign-ins timed out |
| 9 (8) | 856 | 57-82%, some saves 10-50 s |
| 11 (10) | 856 | `/health` under 300 ms, no save over 10 s |

11 is the most while a beta server holds port 8810.

**To change the count:** `sh tools/selfhost/update-live.sh --reshard N` ([Deploys after the switch](#deploys-after-the-switch)). Online is held for about a minute: 18,000 objects took 3.5 s to move. With the server stopped, it:

1. runs `docker run --rm --network host -v /var/lib/d2s-online:/data --user 1000 --entrypoint node d2s-online:current tools/selfhost/reshard.ts --state /data --shards N`, which moves each object's file and its alarm to its new owner, prints each shard's count and fails if one is out of place;
2. sets the unit to `--shards N` and the `reverse_proxy` line of `/etc/caddy/d2s-online.caddy` to the player shards' ports (`127.0.0.1:8799` alone for N = 1);
3. validates and reloads Caddy, and starts the server. A failure puts the old count, unit and Caddy file back.

Then commit the same change to the repo's unit and `Caddyfile.online`. Watch `top -H`: the workerd threads should be busy, and none at 100%.

## Installing it on the box

Follow [Set up a server](../docs/runbooks/set-up-a-server.md). Two things about the image:

- **Three scripts copy the server's files into an image:** `tools/selfhost/box-image.sh`, `tools/selfhost/box-beta.sh` and `deploy/selfhost/image.sh`. A new file that `online/selfhost/serve.mjs` imports must go in all three, or the image stops at start with `ERR_MODULE_NOT_FOUND`. `tests/selfhostImageFiles.test.ts` checks it.
- **Old images go as each new one is built** (HOR-9281, `deploy/selfhost/prune-images.sh`). It keeps `:current`, `:rollback`, the 3 newest and any a container uses. Each image holds about 90 MB of its own.

## The switch

The move from Cloudflare's Workers was one pause of online play on 25 November 2026: D1 exported and loaded, every account's object moved and checked, then the `api` record pointed at the box. Its scripts and the Workers are gone (HOR-9552). To move between two boxes, see [Moving to another box](../docs/runbooks/set-up-a-server.md#moving-to-another-box).

## Rollback

- **During an update,** `update-live.sh` rolls back by itself if the new server fails, with online still held: the image before, the env file before, and the shard count, unit and Caddy as they were. It starts and checks that server, then opens online and prints a message saying so. If `--installers` had already put new installers up, the old ones go back first.
- **After the open,** by hand, with online held behind an update's notice:
  ```bash
  docker tag d2s-online:rollback d2s-online:current
  cp -p /etc/d2s-online.env.before-update /etc/d2s-online.env   # only if this update changed MIN_BUILD
  systemctl restart d2s-online
  curl -s 127.0.0.1:8799/health
  ```
  The database's migrations stay, as they only add. A reshard isn't undone this way. The installers go back with `deploy/rollback.sh`. Most often a fix and another update is the better way.
- **Lost data, or a dead box:** [Back up and restore](../docs/runbooks/back-up-and-restore.md). What's lost is the play since the last backup.

## The power-on watchdog

For a Hetzner dedicated server: a small service on the VPS presses the power button if the box stays silent for 5 minutes, never during a planned update ([watchdog.md](watchdog.md)). Before other work that keeps the box quiet, run `deploy/watchdog.sh pause`.

## After a reboot

After a power loss, the box starts with nothing cached while its RAID 1 resyncs. On 13 December 2026 that slowed shard 0's reads so much that other shards gave up on it after 60 s, and up to 14% of answers failed for 13 minutes. Since then (HOR-9386):

- **Shard 0's files are read into memory before any shard listens** (`online/selfhost/settle.mjs`, `warmState`): the database, then the gate's file, for 60 s and 8 GB at most. It logs `{"warm":"shard 0",...}`. After an ordinary restart it takes a second or two. `--no-warm` skips it.
- **The hourly sweep waits out a resync** (`hourlyHold`, `mdBusy`), for 90 minutes at most. It logs `"held":"md busy"`, then `"released":true`. The monthly check of the disks doesn't hold it. The five-minute cron, which carries the alerts, is never held.
- **`deploy/raid.sh`:** `check` reads each array's state. `install` gives each redundant array a write-intent bitmap, so an unclean stop resyncs only what changed, and caps a resync at 50 MB/s a disk. It refuses while an array syncs.

Don't add a retry to the 60 s deadline. It would pile more calls on a shard that is already behind.

## Backups

`deploy/selfhost/backup.sh` runs every night at 04:40 UTC while the server runs. It copies the whole state but the buckets, one file at a time, into one `tar.zst`. It keeps one night on the box and, with `RCLONE_DEST` set, seven in a bucket. How it works, how to look at it and every way to restore: [Back up and restore](../docs/runbooks/back-up-and-restore.md).

Two lessons are built into the script:

- **It never makes a second copy of the state on the disk** (HOR-8913). The first version did, filled the disk, and the server failed for about an hour. Now it starts only with room for the largest file, one archive and 10 GB more. Else it logs `"backup":"skipped"`.
- **It copies each database in one step** with python3's `backup(pages=-1)`. The sqlite3 shell's `.backup` starts over whenever the file changes, and never finished on a 5.7 GB live database.

## Deploys after the switch

```bash
sh tools/selfhost/update-live.sh [--in 2] [--for 5] [--reshard N] [--board-reset-above N] [--keep-held] [--min-build <build|none>] [--installers <build>] [--replaces <commit>]...
```

Run it from a terminal, in a clean checkout of the commit to ship, with `.env.deploy` loaded. It asks you to type `live`. Without a terminal it refuses, unless `D2S_OWNER_WORD` holds the operator's written approval for this run ([live-release.md](live-release.md#running-it)).

A release passes `--min-build <build> --installers <build>`, so the server and the apps change in one hold ([The short hold](live-release.md#the-short-hold)).

1. **Checks.** Nothing changes yet.
   - The checkout is committed, and the unit on the box says how many shards there are.
   - **What went live is in this build** (HOR-9400). The running image's commit, and every commit in the box's ledger `/root/d2s-online.went-live`, must be ancestors of this one. An update once took another fix off live unnoticed. If one is missing it's named: merge it first. `--replaces <commit>` leaves one out on purpose, and the ledger records it. A new box needs its ledger started by hand ([Set up a server](../docs/runbooks/set-up-a-server.md#8-the-first-sign-in-and-the-first-update)).
   - `--min-build` is refused above the installers that will be live: every app would be told to update with nothing to update to.
   - The running image is tagged `d2s-online:rollback`, and live answers through Cloudflare.
2. **The image** is built on the box at the lowest priority and tagged `d2s-online:<commit>`. Players play on.
3. **Warned and held** (`online/maintenance.ts live`): `baseline`, `warn`, `wait`, `hold`. It prints the message to post on Discord. If online is already held for an update, nobody is warned again. If you shut online yourself, it stays shut. If another update changed the image meanwhile, this one stops and opens online again as it was.
4. **Restarted.** The server stops. The new image becomes `:current`, `MIN_BUILD` goes in `/etc/d2s-online.env` (the file before is kept as `/etc/d2s-online.env.before-update`), the objects are resharded (`--reshard`), and the new database migrations run. Then it starts.
5. **Checked.** Every shard's `/health` on the box, for 90 s at most, then live's through Cloudflare. Then, still held:
   - `--installers <build>`: the staged installers are swapped in (`deploy/downloads.sh --swap`). If the swap fails, everything rolls back. If it worked and a later check found a problem, online stays held and both ways on are printed.
   - `--board-reset-above N`: the Terror boards start over past tier N ([beta-update.md](beta-update.md#5d-the-boards-started-over-past-a-tier)).
6. **Open,** and one look at the first minutes (`watch`). With `--keep-held` it stays held and prints the commands to open or to go back. That can't be combined with `--reshard`.
7. **Later, by hand:** retire the older builds' replay jobs that no longer matter, `npm run online:mod -- retire-old-jobs --builds <...> --env live`, first as a dry run, then with `--apply` ([online.md](online.md#old-builds-jobs-retired-at-a-release)).

A failure in 4 or 5 rolls back by itself ([Rollback](#rollback)). The server is slow for a minute or two after a restart while every account loads again. No run is lost.

The state of the hold is in `$WORK` (`/tmp/d2s/d2s-update-live/` by default). It's a temporary folder that a restart of your computer empties.

**`--env staging`** does the same to the beta server on the box, never to live, and asks for `staging`. Use it to rehearse a release:

- `--rehearsal-site <folder>` swaps installers on a scratch site, staged by `deploy/downloads.sh --stage --rehearsal-site`.
- `--rehearsal-from <checkout>` takes the installers and the build tag of another checkout.
- `--rehearse-rollback` makes the swap fail on purpose, so you see the rollback work.

**The bucket puts** (each release's simulation, kits and tables) go in by wrangler as before the switch, and the server reads them over S3.

## Risks

- **One machine.** If the box is down, online play and the replays are down. Offline play goes on. A dead disk loses the play since the last backup.
- **Miniflare is a local runtime.** workerd is production code, but Miniflare's D1, queue and limiters are simulators. The versions are pinned (`deploy/selfhost/package.json`). Upgrade them only after a rehearsal. They were last raised on 28 December 2026: the server started on a Mac with two shards and answered, but no rehearsal with a copy of real accounts has been run on them yet.
- **An object's file must only ever be opened by its owner.** Run `reshard.ts` only with the server stopped, and never two servers on one state.
- **D1 has one writer on one thread.** A heavy query, the hourly sweep or a burst of ending runs holds everyone. On live, read by primary key or an indexed range only.
- **The box must accept only Cloudflare.** Without Authenticated Origin Pulls, anyone who calls it directly can forge `CF-Connecting-IP`, past the limits and the bans.

## What it costs

The box, R2 ([above](#the-buckets-stay-on-r2)) and email. DNS, the proxy and Turnstile were on Cloudflare's free plans. The off-box backups are seven nightly archives in R2, and count as storage.
