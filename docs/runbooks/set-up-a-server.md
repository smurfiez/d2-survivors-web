# Set up a server

From an empty Linux server to a running online server and its replay service. When you're done, a player can sign in, play online, and have their runs checked by replay.

This page puts the steps in order. The reasons, measurements and later updates are in [deploy/selfhost.md](../../deploy/selfhost.md) and [deploy/online.md](../../deploy/online.md). The original project ran on one Hetzner AX42 (8 cores, 16 threads, 61 GB), and that is where the example sizes come from.

> The commands below come from the scripts, the unit files and the original server's own install. Nobody has run this page start to finish on a new account. Read each step's check before you go on.

<!-- covers:
  deploy/d2s-replay-ax42.service
  deploy/Caddyfile.replay
  deploy/selfhost/Caddyfile.online
  deploy/selfhost/d2s-online.service
  tools/selfhost/box-image.sh
  tools/replay/Dockerfile
-->

## What runs where

| Part | Where | Why there |
|---|---|---|
| The website, the app's downloads and update feed, REPORT | A small VPS (`D2_DEPLOY_HOST`) | Files and a small service: [deploy/README.md](../../deploy/README.md) |
| The online server (`d2s-online`) | The server box (`D2_SERVER_HOST`) | Accounts, saves, boards and the queue, all in SQLite files on its disk |
| The replay service (`d2s-replay`) | The same box, or another (`D2_REPLAY_HOST`) | Plays finished runs again to check them; heavy on CPU |
| Two private buckets | Cloudflare R2 | Run logs, each build's simulation, the item tables |
| DNS, the proxy in front of the API, Turnstile | Cloudflare | Shields the box and checks sign-ups |

One machine can do all of it for a small group of players. The scripts read the three hosts apart, so set all three to the same address.

## Before you start

1. **The project's settings.** Set your domain and links with `node tools/project.ts set domain=<your domain>`, which rewrites every tracked file that names them. Commit the result: the server's image is tagged by its commit, and the scripts refuse a checkout with changes. The full table of settings and secrets is in [docs/setup/README.md](../setup/README.md).
2. **The closing dates.** `src/game/online/closing.ts` holds the days the original project's online play ends: 31 December 2026, with save copies until 31 January 2027. An app built with those dates stops offering online play after them. Change the dates, and [every text that names them](shut-down.md#1-the-dates-in-a-release), before you build an app for your players.
3. **The game's data.** The server needs tables extracted from your own Diablo II, in `public/d2` ([README.md](../../README.md)). They go into a private bucket. Never commit them.
4. **`.env.deploy`.** Copy `.env.deploy.example` to `.env.deploy` and fill it in. It is git-ignored. Before you append a line, make sure the file ends with a newline, or the new line glues itself to the last secret:
   ```bash
   [ -n "$(tail -c1 .env.deploy)" ] && echo >> .env.deploy
   ```

## 1. Keys and accounts

**Your own keys.** Make four different random values, one for each of these lines in `.env.deploy`: `ONLINE_LIVE_SESSION_KEY`, `ONLINE_LIVE_ADDRESS_KEY`, `ONLINE_LIVE_ADMIN_KEY` and `ONLINE_LIVE_REPLAY_KEY`. This adds one without showing it:

```bash
echo "ONLINE_LIVE_SESSION_KEY=$(node -e 'console.log(require("node:crypto").randomBytes(32).toString("base64url"))')" >> .env.deploy
```

- **Never lose or change the address key.** The server stores no email address, only its HMAC under this key. With a new key, no email account can be found again. Keep a copy somewhere other than your computer and the box.
- A new session key only signs everyone out.
- The admin key is what `tools/online-mod.ts` and the update scripts use.

**Cloudflare:**
- Two private R2 buckets, `d2s-online-runs-live` and `d2s-online-tables-live`. Give them no public address.
- An R2 API token with Object Read & Write on those buckets alone. Its two halves go in `.env.deploy` as `R2_S3_ACCESS_KEY_ID` and `R2_S3_SECRET_ACCESS_KEY`.
- An API token that may write to R2, for the tools that put files with wrangler: `CLOUDFLARE_API_TOKEN`, with `CLOUDFLARE_ACCOUNT_ID`.
- A Turnstile widget (managed) for your domain. You need its site key and its secret in step 4.

**Sign-in.** Email codes go through Resend: verify the domain `mail.<your domain>` there and put the key in `.env.deploy` as `RESEND_API_KEY`. Google and Discord are optional. A provider with no pair of keys stays off. For each one you use, make an OAuth app with the redirect address `https://api.<your domain>/auth/google/callback` or `https://api.<your domain>/auth/discord/callback`, and set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, or `DISCORD_CLIENT_ID` and `DISCORD_CLIENT_SECRET`. Google's app asks for `openid` and the email address. Discord's asks for `identify` and `email`.

## 2. The box

Ubuntu 24.04, with root access by SSH key.

```bash
apt-get update && apt-get install -y docker.io caddy ufw rsync sqlite3 zstd rclone python3 curl
ufw allow 22 && ufw allow 80 && ufw allow 443 && ufw enable
```

- **SSH by key alone.** Put `PasswordAuthentication no` in `/etc/ssh/sshd_config.d/10-keys-only.conf` and reload ssh. Keep your session open until a second one gets in.
- **Caddy's version matters.** Ubuntu 24.04 ships 2.6, and `deploy/selfhost/Caddyfile.online` is written for it. From 2.8 the client certificate's setting has another name, given in that file. The website's own file ([deploy/README.md](../../deploy/README.md)) needs 2.8 or later, so if one machine does everything, install Caddy from its own package repository and use the new name here.
- **Swap.** The original box had 8 GB.

On your computer, name the box in `.env.deploy`: `D2_SERVER_HOST=root@<address>`, `D2_REPLAY_HOST=root@<address>` and `D2_DEPLOY_KEY=<path to the ssh key>`. The scripts never answer a prompt, so connect once by hand and compare the fingerprint with the one your host shows:

```bash
set -a; . ./.env.deploy; set +a
ssh -i "$D2_DEPLOY_KEY" "$D2_SERVER_HOST" hostname
```

Every command below that runs on your computer needs that `set -a` line first, in the same terminal, from the repo's root.

### Fit the units to your box

Two unit files hold the original box's numbers. Change them in the repo and commit before you go on.

| Setting | File | On the AX42 |
|---|---|---|
| `--cpuset-cpus` | `deploy/selfhost/d2s-online.service` | `0-4,8-12` (5 whole cores) |
| `--memory` | the same | 12 GB |
| `--shards` | the same | 11 |
| `REPLAY_CPUS` | `deploy/d2s-replay-ax42.service` | `5-7,13-15` (3 whole cores) |
| `REPLAY_WORKERS`, `REPLAY_QUEUE` | the same | 8 and 8 |
| `REPLAY_MEMORY` | the same | 40 GB |
| `CPUAffinity` | `deploy/selfhost/d2s-online-backup.service` | `6-7`, on the replays' side |

- **Docker refuses a CPU the box doesn't have,** so the container won't start with these numbers on a smaller one.
- **Keep the server and the replays on different cores.** `lscpu -e` shows which CPUs share a core. A replay on a shard's core slows every player on that shard.
- **Shards.** Each shard is one process that runs on one thread. Shard 0 has the database, and the others hold the players. One process was full at about 410 players, and ten player shards carried about 860. Start with `--shards 1` or `--shards 4` for a small group: [Several cores](../../deploy/selfhost.md#several-cores) has the measurements and how to change it later.
- **Caddy has to match.** The `reverse_proxy` line of `deploy/selfhost/Caddyfile.online` names one address per player shard: `127.0.0.1:8800` up to 8799 + N − 1 for `--shards N`, or `127.0.0.1:8799` alone for `--shards 1`.
- **Replay memory.** An ordinary replay process holds 0.55 to 1.6 GB, a very long run up to 7.5 GB. On 10 threads the AX42 played about 1,390 of the test runs an hour.

## 3. The replay service

It needs one key, the same as the server's. The first install is by hand: `tools/replay/bundle.ts box live` only rebuilds a service that is already there.

```bash
ssh -i "$D2_DEPLOY_KEY" "$D2_REPLAY_HOST" 'mkdir -p /root/d2s-replay'
scp -i "$D2_DEPLOY_KEY" tools/replay/Dockerfile tools/replay/service.ts tools/replay/format.ts "$D2_REPLAY_HOST:/root/d2s-replay/"
printf 'REPLAY_KEY=%s\n' "$ONLINE_LIVE_REPLAY_KEY" | ssh -i "$D2_DEPLOY_KEY" "$D2_REPLAY_HOST" 'umask 077 && cat > /etc/d2s-replay.env'
scp -i "$D2_DEPLOY_KEY" deploy/d2s-replay-ax42.service "$D2_REPLAY_HOST:/etc/systemd/system/d2s-replay.service"
ssh -i "$D2_DEPLOY_KEY" "$D2_REPLAY_HOST" 'docker build -t d2s-replay:current /root/d2s-replay && systemctl daemon-reload && systemctl enable --now d2s-replay'
```

**Check,** on the box: `curl -s 127.0.0.1:8791/health` says `workers`, `source` and `"spareJobs":true`, and `curl -s -o /dev/null -w '%{http_code}\n' -X POST 127.0.0.1:8791/replay` says 401.

It holds no game file yet. The server hands it each build's simulation and tables as a job needs them.

## 4. The online server

**The image.** From a clean checkout of the commit you want to run:

```bash
sh tools/selfhost/box-image.sh /tmp/d2s-stage
```

It builds the server here, sends it to `/root/d2s-online` on the box, builds the image there and prints its tag, `d2s-online:<commit>`. On the box, make that image the current one:

```bash
docker tag d2s-online:<commit> d2s-online:current
```

**The env file, `/etc/d2s-online.env`.** No script writes live's, so do it once by hand. The names on the box differ from those in `.env.deploy`. Type the Turnstile pair in the terminal (its site key, then its secret), then send everything over ssh, so no value shows on the screen:

```bash
read -r TS_SITE
read -rs TS_SECRET
{
  printf 'SESSION_KEY=%s\nADDRESS_KEY=%s\nADMIN_KEY=%s\n' "$ONLINE_LIVE_SESSION_KEY" "$ONLINE_LIVE_ADDRESS_KEY" "$ONLINE_LIVE_ADMIN_KEY"
  printf 'TURNSTILE_SITE_KEY=%s\nTURNSTILE_SECRET=%s\n' "$TS_SITE" "$TS_SECRET"
  printf 'REPLAY_PLACE=url\nREPLAY_URL=http://127.0.0.1:8791\nREPLAY_KEY=%s\n' "$ONLINE_LIVE_REPLAY_KEY"
  printf 'R2_S3_ACCOUNT=%s\nR2_S3_KEY_ID=%s\nR2_S3_SECRET=%s\n' "$CLOUDFLARE_ACCOUNT_ID" "$R2_S3_ACCESS_KEY_ID" "$R2_S3_SECRET_ACCESS_KEY"
  printf 'R2_RUNS_BUCKET=d2s-online-runs-live\nR2_TABLES_BUCKET=d2s-online-tables-live\n'
  printf 'RESEND_API_KEY=%s\nHOLD_BATCHES=0\nSWEEP_CHECKING=off\n' "$RESEND_API_KEY"
  printf 'GOOGLE_CLIENT_ID=%s\nGOOGLE_CLIENT_SECRET=%s\n' "${GOOGLE_CLIENT_ID:-}" "${GOOGLE_CLIENT_SECRET:-}"
  printf 'DISCORD_CLIENT_ID=%s\nDISCORD_CLIENT_SECRET=%s\n' "${DISCORD_CLIENT_ID:-}" "${DISCORD_CLIENT_SECRET:-}"
} | ssh -i "$D2_DEPLOY_KEY" "$D2_SERVER_HOST" 'umask 077 && cat > /etc/d2s-online.env && chown 1000:1000 /etc/d2s-online.env && chmod 600 /etc/d2s-online.env'
```

- The image's user has id 1000 and reads this file itself, hence the owner.
- **Set `TURNSTILE_SITE_KEY`.** The one in `online/selfhost.wrangler.toml` is Cloudflare's test key.
- With more than one shard the server refuses to start without the R2 key.
- What the settings mean: [The box's env file](../../deploy/selfhost.md#the-boxs-env-file). A change takes `systemctl restart d2s-online`.

**The state, the database and the unit,** on the box. The migrations make the database's tables, so they come before the first start:

```bash
mkdir -p /var/lib/d2s-online && chown 1000:1000 /var/lib/d2s-online
docker run --rm -v /var/lib/d2s-online:/data --entrypoint npx d2s-online:current wrangler d1 migrations apply DB --local -c online/selfhost.wrangler.toml --persist-to /data
chown -R 1000:1000 /var/lib/d2s-online
cp /root/d2s-online/d2s-online.service /etc/systemd/system/
systemctl daemon-reload && systemctl enable --now d2s-online
```

The image runs as user 1000, so the folder has to be that user's before anything writes in it.

**Check,** on the box: `curl -s 127.0.0.1:8799/health` says `"ok":true` and `"environment":"live"`. Ask each shard's port the same, 8799 up to 8799 + N − 1. The log is `journalctl -u d2s-online -f`.

## 5. DNS, certificates and Caddy

| Record | Points to | Proxied? |
|---|---|---|
| `api` | The server box | **Yes** (orange cloud) |
| `replay` | The replay box | **No,** DNS only: Cloudflare cuts a request at 100 s and a replay can take longer |

1. **An Origin CA certificate** for `api.<your domain>` (Cloudflare's dashboard, SSL/TLS, Origin Server). Save it on the box as `/etc/caddy/origin.pem` and its key as `/etc/caddy/origin-key.pem`. Caddy's user must be able to read the key, and nobody else.
2. **Cloudflare's Authenticated Origin Pulls certificate,** from Cloudflare's documentation, as `/etc/caddy/cloudflare-aop.pem`.
3. **In the dashboard:** SSL/TLS mode Full (strict), and Authenticated Origin Pulls on for the zone. Don't skip this. Without it, anyone who finds the box's address can call it directly and pretend to be any network address, past the limits and the bans.
4. **Caddy's files.** The replay site is the main file, and it imports the API's:
   ```bash
   scp -i "$D2_DEPLOY_KEY" deploy/Caddyfile.replay "$D2_SERVER_HOST:/etc/caddy/Caddyfile"
   scp -i "$D2_DEPLOY_KEY" deploy/selfhost/Caddyfile.online "$D2_SERVER_HOST:/etc/caddy/d2s-online.caddy"
   ssh -i "$D2_DEPLOY_KEY" "$D2_SERVER_HOST" 'printf "\nimport /etc/caddy/d2s-online.caddy\n" >> /etc/caddy/Caddyfile && caddy validate --adapter caddyfile --config /etc/caddy/Caddyfile && systemctl reload caddy'
   ```
   The first line replaces the whole file. If the box serves other sites, add to its file instead. Keep the API's site in `/etc/caddy/d2s-online.caddy`: `update-live.sh --reshard` rewrites it there. If the replays have a box of their own, `deploy/Caddyfile.replay` goes there.

**Check,** from your computer:

```bash
curl -s https://api.<your domain>/health
curl -s https://replay.<your domain>/health
```

The first says `"environment":"live"`. Then call the box directly, `curl -sk --resolve api.<your domain>:443:<the box's address> https://api.<your domain>/health`: it must fail, because only Cloudflare gets in.

## 6. The tables and the simulation

Until these are in the buckets, no run can start. The server answers `tables_missing` or `no_simulation`.

Run them from a checkout that carries your release's build tag, `build/<build>` ([docs/release.md](../release.md)). A checkout with no tag calls itself `dev`, and live refuses a dev build (`ALLOW_DEV_BUILD`). A new clone has no tags. This gives the current commit its number, and needs a checkout with no changes:

```bash
node tools/build-id.ts --tag
```

```bash
node online/tables.ts live --dry-run
node online/tables.ts live
node tools/replay/bundle.ts put live
node tools/replay/bundle.ts box live
```

- `tables.ts` puts D2's item tables. The server reads new ones within 10 minutes.
- `bundle.ts put live` puts this build's simulation and the tables the replays play on, then asks the server whether it serves them.
- `bundle.ts box live` hands both to the replay service and proves that it runs this commit's code.
- **Every released build needs its own simulation and replay kit.** The release scripts put them ([docs/release.md](../release.md)). A run can only be checked on the build that played it.

## 7. The backups

On the box:

```bash
cp /root/d2s-online/d2s-online-backup.service /root/d2s-online/d2s-online-backup.timer /etc/systemd/system/
systemctl daemon-reload && systemctl enable --now d2s-online-backup.timer
systemctl start d2s-online-backup && journalctl -u d2s-online-backup -n 5
```

The last line of the log names the archive. Then send the archives off the box, and test a restore before you have players: [Back up and restore](back-up-and-restore.md).

## 8. The first sign-in, and the first update

1. **Play one run.** Build the app for your domain ([docs/reference/desktop.md](../reference/desktop.md)), sign in with your own email, play a short run and see it checked. When its replay is done, the server's log has a line with `"replay"` and `"passed":true`. `npm run online:mod -- look --name <your name> --env live` shows the account and its runs on the boards.
2. **Start the ledger, before your first update.** `tools/selfhost/update-live.sh` keeps a list of the commits that went live and refuses a build that lacks one of them. With no list on the box it starts from the running image's commit. To have the first install on record too, write it yourself, on the box:
   ```bash
   echo "<commit> $(date -u +%Y-%m-%dT%H:%M:%SZ)" > /root/d2s-online.went-live
   ```
3. **From then on, update with the script:** [Deploys after the switch](../../deploy/selfhost.md#deploys-after-the-switch). It builds first, warns the players, holds online while it restarts the server, checks, and puts the old server back if the new one fails.

Before you invite anyone, decide what the server may do to an account on its own ([Set the server to hold](moderation.md#set-the-server-to-hold)), and read the rules for a live server in [the runbooks' index](README.md#before-you-touch-a-live-server).

## Optional parts

- **A beta server** beside live, with its own accounts, for trying an update first: [deploy/beta-app.md](../../deploy/beta-app.md#the-beta-server-on-the-box). `tools/selfhost/box-beta.sh` installs it. It takes port 8810, so live can then have 11 shards at most.
- **RAID.** `deploy/raid.sh check` reads the state of the arrays. `deploy/raid.sh install` caps a resync's speed, so it can't take the disks from the server ([After a reboot](../../deploy/selfhost.md#after-a-reboot)).
- **A power-on watchdog,** for a Hetzner dedicated server only: [deploy/watchdog.md](../../deploy/watchdog.md).
- **A second replay computer:** [deploy/pc-replay/README.md](../../deploy/pc-replay/README.md).
- **Alerts** by email or webhook: [Alerts](../../deploy/online.md#alerts).

## Moving to another box

The original project moved its server between boxes in December 2026. Its state was 63 GB, and online was held for 45 minutes, a release included.

1. **Install the new box** with steps 2 to 4, but don't start `d2s-online`. Give the old box a key that opens the new one, for the copy.
2. **Rehearse.** Copy the state while the old server runs, into a scratch folder on the new box. Start it there sealed, so it reaches no player, no bucket and no mail: [Testing a restore](back-up-and-restore.md#testing-a-restore) has the way.
3. **Copy warm,** an hour before, from the old box:
   ```bash
   nice -n 19 ionice -c3 rsync -a --delete --relative --bwlimit=60000 -e 'ssh -i <key>' /var/lib/d2s-online root@<new box>:/
   ```
   Exit code 24 is normal here: SQLite's side files come and go. The first copy took 17 minutes, a second one right after it 1.5.
4. **Warn and hold,** from your computer. `S` is a new file that keeps the state of the hold:
   ```bash
   S=/tmp/d2s-move.json
   node online/maintenance.ts live baseline $S
   node online/maintenance.ts live warn $S --in 10 --for 60
   node online/maintenance.ts live wait $S
   node online/maintenance.ts live hold $S
   ```
5. **Stop the old server** and its backup timer: `systemctl disable --now d2s-online-backup.timer; systemctl stop d2s-online`. Never let both servers run on the same players.
6. **Copy again,** without the speed limit, then `/etc/d2s-online.env`, `/etc/d2s-online-backup.env`, the three `.pem` files and `d2s-online.caddy` from `/etc/caddy/`. The certificate names your domain, not the address, so it works on the new box.
7. **Start the new one:** `chown -R 1000:1000 /var/lib/d2s-online`, the import line in Caddy's file, `systemctl enable --now d2s-online`, then every port's `/health`.
8. **Point the `api` record** at the new box. A proxied record changes at once.
9. **Check:** `/health` through Cloudflare, and `https://api.<your domain>/v1/notice` still says `"shut":true`. The hold is part of the state, so it moved with it.
10. **Open:** `node online/maintenance.ts live release $S`. Set `D2_SERVER_HOST` to the new box, and turn on the backup timer there.

**The way back,** while online is still held: point the record at the old box and start its server. Once players have played on the new box, going back means moving again the other way. Keep the old box for a few days and a few good backups, then delete it.
