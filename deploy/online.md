# The online server (HOR-7087)

The online server (`online/`, [docs/reference/online.md](../docs/reference/online.md)) runs on our own box, a Hetzner AX42, under Miniflare: **live** at `https://api.d2survivors.example` since 25 Nov, and **the beta's server** (staging, `ENVIRONMENT=staging`) at `https://api-staging.d2survivors.example`. How it runs there, its updates and its rollback: [selfhost.md](selfhost.md) (live's by `tools/selfhost/update-live.sh`, the beta's by `tools/selfhost/box-beta.sh`, [beta-app.md](beta-app.md#the-beta-server-on-the-box)). It ships apart from the website: `deploy/deploy.sh` doesn't touch it.

**The original server has closed.** The project's own public server stopped online play on 31 December 2026, and its players could copy their saves until 31 January 2027. The code still runs for whoever hosts their own server. The dated notes below, and the machines they name (live's box, the beta, the owner's PC), describe that original server; on your own, what is said to be the owner's is yours, as its operator.

**What stays on Cloudflare:** the R2 buckets `TABLES` and `RUNS` of live and staging, which the box reaches by R2's S3 API (`online/src/s3Bucket.ts`), while our tools still put into them with `wrangler r2 object put`; the DNS and the proxy in front of both hosts; Turnstile; and the tunnel to the owner's PC. `wrangler dev` runs the server locally. Until 19 Dec 2026 the server was also deployed as Cloudflare Workers (staging's, the candidate's and, before 25 Nov, live's), with D1, Queues, Containers and a watcher Worker beside them; the owner had all of it deleted that day (HOR-9552). This page keeps what is still true of the server: its tables and replays, the moderator's tools, the shut switch and updates, the alerts and the runbooks.

<!-- covers:
  tools/replay/bundle.ts
  tools/replay/Dockerfile
  deploy/d2s-replay.service
  deploy/pc-replay/**
  online/smoke.ts
  online/maintenance.ts
  online/tables.ts
  online/build.ts
  online/wrangler.toml
  tools/online-mod.ts
  tools/online-load.ts
-->

## What it needs

- **The keys, in `.env.deploy`** (git-ignored, never printed): `ONLINE_<ENV>_SESSION_KEY`, `ONLINE_<ENV>_ADDRESS_KEY`, `ONLINE_<ENV>_ADMIN_KEY` (the moderator's, [Moderation](#moderation), HOR-7091) and `ONLINE_STAGING_SMOKE_KEY`. On the box they are in each server's env file: `/etc/d2s-online.env` for live, `/etc/d2s-online-beta.env` for the beta (written by `box-beta.sh`), as [selfhost.md](selfhost.md#the-boxs-env-file) says. A change to an env file takes a restart. **The address key is the one never to lose or change:** every email account is found by its HMAC, so a new key orphans them all. A new session key only signs everyone out.
- **The owner's Google and Discord OAuth apps** (made 8 Nov, HOR-7092), in `.env.deploy` as `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `DISCORD_CLIENT_ID` and `DISCORD_CLIENT_SECRET`, the same for staging and live, and in both env files; a provider without its pair stays off, its start 404. Google's app is published, asks for `openid` and the email address, and its authorized domain is `d2survivors.example`; Discord's asks for `identify` and `email`. Each accepts the redirect URIs `https://api.d2survivors.example/auth/<provider>/callback`, `https://api-staging.d2survivors.example/auth/<provider>/callback` and `http://localhost:8787/auth/<provider>/callback`: a new host needs its own there first, in Google Cloud's console and Discord's developer portal.
- **The sign-in emails** go by Resend (`RESEND_API_KEY`, the owner's account, `mail.d2survivors.example` verified there); on the box Cloudflare's Email Service binding only writes the mail to the log ([selfhost.md](selfhost.md#what-runs-where)).
- **Turnstile:** live's widget and staging's ("D2 Survivors online (staging)"), managed, for `d2survivors.example`; each site key is in its server's config, each secret in its env file.
- **R2:** the bucket-scoped S3 key (`R2_S3_ACCESS_KEY_ID`, `R2_S3_SECRET_ACCESS_KEY`) in both env files, and `CLOUDFLARE_API_TOKEN` with `CLOUDFLARE_ACCOUNT_ID` in `.env.deploy` for the puts our tools make.

## D2's tables

The save actions roll items from D2's item tables (`itemstats.json`) and read a hireling's Strength and Dexterity for his doll from the hirelings' (`hirelings.json`, HOR-7594), and the replays play on a sim pack of D2's tables and timings, both read from R2 ([online.md](../docs/reference/online.md#d2s-tables-on-the-server)). **The owner's decision 1 (7 Nov): yes**, the server may keep them: what the headless simulation needs, never the art, never in the repo, never in a public bucket.

- **Staging:** the private bucket `d2s-online-tables-staging` (Western Europe, no public access, no r2.dev URL), the beta server's `TABLES`. After an extraction changes the tables, put them again: `node online/tables.ts staging` (the main checkout's `public/d2/itemstats.json` and `hirelings.json`) and `node tools/replay/bundle.ts put staging --pack-only` (the sim pack, `sim/<data hash>.pack.gz`: every JSON table and each picture's size, 2.3 MB).
- **Live:** its private bucket `d2s-online-tables-live`. `node online/tables.ts live` and `node tools/replay/bundle.ts put live` put there from a person's terminal alone; `--dry-run` says what they'd put, putting nothing. Since HOR-4429 the release runs both for every release that plays online (`deploy/downloads.sh`, and `deploy/deploy.sh`), after the tag and before the site goes live: before it, no release put the tables, so a unique whose row live's lacked (HOR-9458's, the Warlock's) would have been rolled by a gamble or Charsi's stock with no stats.
- **wrangler dev:** `node online/tables.ts dev` puts `itemstats.json` and `hirelings.json` in the local bucket.
- **A put reaches the server within 10 minutes:** the server keeps the tables it read that long (`online/src/tables.ts`).

## Replays

Proof by replay (HOR-7090, [online.md](../docs/reference/online.md#proof-by-replay)). Each server's runs bucket (`d2s-online-runs-staging`, `d2s-online-runs-live`, private, Western Europe), bound as `RUNS`, holds runs' input logs until they're proven and each build's simulation (`builds/<build>.sim.gz`). The jobs wait in the server's own queue and D1 on the box. **Where they play** (`REPLAY_PLACE`): live's is `url,pc`, its replay box first and the owner's PC after it ([Replays on their own box](#replays-on-their-own-box), [Replays on the owner's PC](#replays-on-the-owners-pc)); the beta's is `url`, its own replay service on the box (`127.0.0.1:8793`). Players' apps prove runs too ([Players' apps on other builds](#players-apps-on-other-builds-replay-kits)).

**A build's simulation** goes in as the build ships: `node tools/replay/bundle.ts put staging --build-only` puts this checkout's as `dev` (the beta's pages all call as `dev`, whatever tag the commit has), the latest, **and under its commit**, `builds/dev-<its commit's first 7 hex>.sim.gz` (HOR-7841), which nothing replaces or deletes. A put of `dev` reaches the replay service at its next job, under a name of its own (`dev.<its etag>`, HOR-7718), and **every put is checked**: `bundle.ts` asks the server how it replays that build now (`GET /v1/admin/simulation`, read-only) and fails, non-zero with a line saying why, unless R2 holds exactly what was put and the server hands the box exactly that; `node tools/replay/bundle.ts check staging` asks again without putting. **A simulation carries its commit** (its `sim.json` beside play.ts, HOR-7802), and a run whose page played another build isn't judged by it: it's held "being checked", never refused, and listed by `online:mod -- other-build`. **Runs are proven on their own build** (HOR-7841): the server hands a run the simulation kept under its header's commit (`replayer.ts` `servedBuild`), so a run played before an update, or on a page left open after it, proves and places by itself. Only a commit never put stays held: a modified page's, or a build put before HOR-7841, kept afterwards from its checkout (`git worktree add --detach <dir> <commit>`, then `node tools/replay/bundle.ts put staging --root <dir> --commit-only`) and its runs then proven by `replay-again <account>`. Settling by hand (`settle-run --unplayable`, once its claimed gold, experience and items in the `other-build` list are looked at) is for a run nothing can replay. **A run ticket on a build with none in the bucket, or on game data with no sim pack, is refused** (426 `build_old`, `why: 'no_simulation'`, HOR-7464), so put both before a build or an extraction plays there ([A release, and runs under way](#a-release-and-runs-under-way)). The smoke's runs pass with the smoke key (its made-up data has no pack).

To try the image on its own: `docker build --platform linux/amd64 -t d2s-replay tools/replay`, `docker run -p 8080:8080 d2s-replay`, then `node tools/replay/check.ts --service http://127.0.0.1:8080` plays the check's runs against it.

**Checking it end to end:** `node tools/replay/onlinePlay.ts --base https://api-staging.d2survivors.example --token-file <file> --afk` plays a Softcore run headlessly in real time through the game's own online client until the hero dies (a ranked run, so it would place), and prints its id; `GET /v1/run/softcore/<run>` with the smoke key then shows its replay's job and verdict. The token file keeps the smoke address's session, so a second try asks no code.

## Replays on the VPS

**Never installed.** The owner's decision 3 (8 Nov) put replays on a server of ours first; the VPS, the website's box, was prepared for it (`deploy/d2s-replay.service`, the unit, kept) but was too full, so since HOR-7462 (9-10 Nov) they run on a box of their own: [Replays on their own box](#replays-on-their-own-box). Cloudflare Containers, the overflow until 21 Nov, were deleted on 19 Dec 2026 (HOR-9552).

## Replays on their own box

**The box: the Hetzner AX42**, live's replays since 2 Dec and live's server since 3 Dec ([set-up-a-server.md](../docs/runbooks/set-up-a-server.md)). Live's replay service is the unit `deploy/d2s-replay-ax42.service`, installed as `d2s-replay`: 8 replays at once on cores 3-7, 40 GB, the online server on 0-2 ([selfhost.md](selfhost.md#sharing-the-box)); 4 jobs a process, each process's heap 7 GB (`REPLAY_HEAP_MB=7168`, HOR-8330: a 17-act run's replay of 180,297 ticks ran out of 3 GB and played whole at 4.9 GB); as many waiting for a caller with somewhere else to go, and at most 20,000 waiting for any caller but a locked Hardcore hero's tail (`REPLAY_WAITING_MOST` unset, HOR-8946: about 3 GB of gzipped jobs in `/data/waiting/`; past it a job is answered 503 `full` and stays in the server's D1 queue, [replay.md](../docs/reference/replay.md#the-replay-service)). A process past its heap dies alone, its job answered `crashed`, and the account object holds a job whose process died twice in a row for a moderator (`replay-again` once it fits). Live's server reaches it at `http://127.0.0.1:8791`, no TLS hop. The beta's replays are their own unit beside it (`deploy/d2s-replay-beta.service`, `127.0.0.1:8793`, [beta-app.md](beta-app.md#the-beta-server-on-the-box)). Its address is `D2_REPLAY_HOST` in `.env.deploy` (root, the deploy key), never in the repo. Before the AX42, a Hetzner Cloud CCX33 played them from 10 Nov; stopped 3 Dec, deleted 6 Dec.

**What's on it:** Docker and Caddy from Ubuntu's packages; ufw letting in 22, 80 and 443 alone; SSH by key alone (`/etc/ssh/sshd_config.d/10-keys-only.conf`); the replay unit as `/etc/systemd/system/d2s-replay.service`; Caddy's `deploy/Caddyfile.replay` site for `replay.d2survivors.example` (HTTPS by Let's Encrypt, bodies to 64 MB, the answer flushed, 15 minutes for an answer), which the owner's tools reach; the key in `/etc/d2s-replay.env`. **The DNS record** `replay` is an A record to the box, **DNS only** (Cloudflare's proxy cuts a request at 100 s, and a replay runs longer). Installing a new box: [set-up-a-server.md](../docs/runbooks/set-up-a-server.md), with the unit's CPUs and memory fitted to it first.

**The key:** one per replay service, the server's `REPLAY_KEY` in its env file and the service's in its own (`/etc/d2s-replay.env`; `.env.deploy`'s `ONLINE_<ENV>_REPLAY_KEY` for our tools). Write a line to `.env.deploy` only after checking it ends with a newline (`[ -n "$(tail -c1 .env.deploy)" ] && echo >> .env.deploy`): a line appended to one without glues itself to the last secret.

**The background's spare room (HOR-7772's red team, round 3):** the server sends a background job (an account's unproven run, and a proven chain's rest past the account's day share) with `x-d2s-spare: 1` to a box whose `/health` says `spareJobs`: `service.ts` takes it only where a slot is idle and nothing waits (503 `busy` otherwise), never counts it against `full`, and stops it for any other job that would wait.

**By collect (HOR-8168):** on the box (`SELFHOST`) every job goes with `x-d2s-async: 1`: the service answers 202 at once and plays it in a slot as any job, and the server asks `GET /replay/<id>` every minute till its verdict is in ([selfhost.md](selfhost.md#what-runs-where)). Nothing waits on the box for a long replay (4 hours of replay at most, `REPLAY_LONG_MOST_MS`). A restart of `d2s-replay` forgets the jobs it holds: each is asked again within the minute (an outage's error, no try spent).

**The service is the commit's (HOR-7845):** its `/health` says `source`, a hash of the files its image is built from (`tools/replay/Dockerfile`, `service.ts`, `format.ts`; `format.ts` `serviceSource`). `node tools/replay/bundle.ts box live` compares it with this checkout's and, where they differ, rebuilds the box's image over ssh (`D2_REPLAY_HOST`, `D2_DEPLOY_KEY`), `docker build -t d2s-replay:<commit> -t d2s-replay:current`, `systemctl restart d2s-replay`, then waits up to 2 minutes for `/health` to say this commit's source; `--look` says whether it would, read-only. A restart cuts a replay under way: its job's error verdict, the place's (no try spent), tried again. `curl -s https://replay.d2survivors.example/health` shows `source` and `"spareJobs":true`, and a `POST /replay` without the key answers 401. **Looking, restarting and a bad image** are [The replay server down](#the-replay-server-down)'s.

## Replays on the owner's PC

**The place `pc` (HOR-8299; the owner, 19 Nov; on live since 21 Nov):** the owner's Windows PC plays replays while it's on, after the box, at no cost: live's `REPLAY_PLACE = "url,pc"`. It runs the box's image under Docker Desktop (`deploy/pc-replay/docker-compose.yml`: half the PC's logical CPUs, a quarter of the CPU weight, 3 GB a slot, its slots and queue from its `.env`, `restart: unless-stopped`), reached through a Cloudflare Tunnel at `https://replay-pc.d2survivors.example` (outbound only), at `REPLAY_URL_PC` with its own key `REPLAY_KEY_PC` (in live's env file; `.env.deploy`'s `ONLINE_<ENV>_REPLAY_KEY_PC`; the same in the PC's `deploy/pc-replay/.env`). The owner's side, pausing it and checking it: [pc-replay/README.md](pc-replay/README.md).

**How the server uses it** (`replayer.ts`, [replay.md](../docs/reference/replay.md#the-replay-service)):

- **Off is ordinary.** Its `/health` is waited for 3 s (`PC_HEALTH_TIMEOUT_MS`); unanswered, a tunnel's error page (530), full, or a service from before `asyncOverflow`, it's passed (`pc down`, `pc full` in a verdict's `passed`), never an error verdict, and never an alert: `opsCheck.ts` watches the box alone.
- **Never the last place.** A job the PC passes with nothing after it (`url,pc`) goes back to the box, asked as the last place, which queues it as with `url` alone. So the box asked with `x-d2s-overflow` and full sends a job to the PC while it's on, and keeps it when it isn't.
- **By collect, always.** Cloudflare's proxy ends a request whose answer takes 100 s, so the PC is handed every job by collect (`x-d2s-async` with `x-d2s-overflow`: 202 at once, or 503 `full` past its slots and `REPLAY_QUEUE`), and the server asks `GET /replay/<id>` every minute. Every call to it is cut at 90 s (`PC_WAIT_MOST_MS`).
- **Lost mid-job:** a PC turned off while it holds a job goes unanswered; after 10 minutes (`PC_COLLECT_LOST_MS`), or at once where it answers without the job (its service restarted), the job's error is an outage's (`infra`): tried again by the account object without spending a try, handed to the places anew. Its old verdict is never asked for again, so a job is judged once.

Before `pc` went in, `tools/replay/compare.ts` proved the PC gives kept jobs the same verdicts as the box ([pc-replay/README.md](pc-replay/README.md#the-check-before-it-counts)). If Cloudflare's bot protection ever challenges the server's calls to `replay-pc`, a WAF skip rule for that hostname lets them through (the key guards it). `bundle.ts put`'s check says whether the PC answers and holds the build, and never fails a put for the PC being off. **Its service** is rebuilt by the owner (`git pull`, `docker compose up -d --build`): a PC on an older service plays as before, and one from before HOR-8299 (no `asyncOverflow`) is passed as down.

## Moderation

The online boards' moderation (HOR-7091, [online.md](../docs/reference/online.md#moderation)) is the owner's, from a terminal: `npm run online:mod -- <command>` (`tools/online-mod.ts`), staging by default, `--env live` asking you to type `live` before any change. It reads `ONLINE_<ENV>_ADMIN_KEY` from `.env.deploy` and never prints it; the server holds the same key as `ADMIN_KEY` in its env file. Answers carry players' text (a save's item names and ids), so every one prints with each escape code, C1 control and bidirectional mark shown as its `\uXXXX`, and a player's line feed never starts a line (`tools/printable.ts`, HOR-9113): what looks odd there is a player's, never a line of the tool's. Every change takes `--reason "..."`, which the server's log keeps:

```bash
npm run online:mod -- look --name Akara
```

```bash
npm run online:mod -- hide-run <run> --reason "gold dupe report"
```

```bash
npm run online:mod -- waves --apply --reason "weekly wave"
```

`log`, `look`, `run <run>` (a run as its account object holds it, `why` among it: a refusal by the server at a batch, HOR-8460; its account and mode from its facts, else `--account <id> --mode <mode>`: [online.md](../docs/reference/online.md#moderation)), `hide-run`, `unhide-run`, `hide-account`, `unhide-account` (which also gives back what the account's refused runs faulted and took, HOR-8171: [online.md](../docs/reference/online.md#proof-by-replay)), `ban`, `unban`, `junk-loot` and `junk-loot-off` (a proven cheater's runs keep nothing better than magic nor their gold, a person's call alone, HOR-8420: [online.md](../docs/reference/online.md#junk-loot)), `appeals` (players' appeals of their standing, HOR-9453, the latest first with what they wrote and the server's facts; `--unfiled` those not filed in Linear, the server lacking `LINEAR_API_KEY` or Linear failing) and `appeal-filed <#> <HOR-123> --reason "..."` (one noted as filed by hand: [online.md](../docs/reference/online.md#your-standing-and-appeals)), `reset-name` (an insulting, hateful or impersonating name made generic, HOR-7092: [online.md](../docs/reference/online.md#a-name-reset)), `invites` (the beta's invite codes, HOR-7814: [below](#beta-invite-codes)), `waves` (with `--apply`), `republish` (an account's rows written again from its objects), `board-reset --above <tier>` (the Terror boards started over past a tier, heroes keeping their tiers: a dry run unless `--apply`, one batch, one log line; the owner's 17 Nov, run by an update's `--board-reset-above`: [selfhost.md](selfhost.md#deploys-after-the-switch)), `board-reset --undo <at>` (that reset undone: its clears and heroes back, the reset gone) and `board-reset --siege [--above <tier>]` (The Siege's board started over on its own, past a tier or all of it, the saves keeping each class's best: HOR-8155, [online.md](../docs/reference/online.md#the-boards)), online play shut and its line ([below](#shutting-online-play)): `shut`, `open` and `shut-line`, an online update's notice ([below](#an-online-update)): `update` (shown), `update --in 10 --for 15 --reason "..."` and `update clear --reason "..."`, the cap on players online at once ([below](#the-cap-on-players-online)): `players` and `players-most`, runs proven and refused a day by the page's engine family (HOR-8091, [online.md](../docs/reference/online.md#moderation)): `engines [--days 7]` (`blink/desktop`, `gecko/desktop`...: each run's first verdict of each kind; "unknown" where its page named none), and the replays' day and dials (HOR-7090, [online.md](../docs/reference/online.md#what-replays-cost)): `replays` shows the jobs waiting and each dial (and Containers' day, 0 since Containers went off on 21 Nov); `replays <dial> <n|default> --reason "..."` turns one at once, logged (`container-seconds`, `sample-new`, `sample-least`, `sample-flagged`, `hero-acts`, `backlog-runs`, `silent-ends`, `flag-days`, `ladder-places`, `chain-runs`, `player-replays`, HOR-8447: the share of accounts whose desktop app replays other players' runs, 0 by default, `player-audit`, the share of what two apps agree on still left for the box, 0.03, `player-pool`, the fewest apps asking lately a job's second lease is drawn among, 4, `player-audit-async`, HOR-9052: 1, an audited agreement counts at once and the box audits it after, 0 by default, `player-canary-made`, HOR-9052: 1, canaries made from jobs waiting where no refused run is one, 0 by default, `player-reputation`, HOR-9052: 1, two apps not yet established are never paired, 0 by default, `player-top-apps`, HOR-9052: 3, top 10 places to three established apps, 0 by default, `top-audit`, the share of those the box audits after, 1, `refused-escalate`, HOR-9052: refusals in a day past which an account's jobs need three apps and an audit, 0 off, `player-refuse`, HOR-9052: 2 or 3 apps parting alike send a run to the box first as its audit, nothing refused, hidden or counted till its word, 0 by default, `player-refuse-audit`, the share of those sent first, 1, and `player-retries`, HOR-9430: the times a job goes back to players' apps after a lease lost for nothing the run did, 8, [online.md](../docs/reference/online.md#players-replays); `replays` shows them as `players`), as `npm run online:mod -- replays container-seconds 200000 --reason "launch week"`. **The background** (HOR-7772, the owner's 12 Nov: a run's logs go only once it's proven) is on by default: each account's unproven runs after its proven point are replayed, oldest first, one at a time, with the replay box's spare room alone: a slot idle and nothing waiting, stopped for any other job, only on a box that says it takes them ([above](#replays-on-their-own-box)); `replays background 0 --reason "..."` stops it at once, `default` starts it again. `replays` shows it as `waiting.background` (accounts proving a backlog) and `waiting.backlog` (their unproven runs). **What it keeps in R2:** an unproven run's archive stays till it's proven, however old: staging's measured 60-210 KB a run (12 Nov, four runs: the start save 6-206 KB, as a hero's save grows, and about 10 KB of turns a minute of play). So R2 holds about `waiting.backlog` × 200 KB, plus the backlogs of accounts with no job sent yet: 1,000 accounts 100 runs behind each, about 20 GB, $0.30 a month. The bound is the box: an account starts at most a run a minute (short ones 60 an hour), and an account whose save is padded to its 4 MB most could leave 4 MB a run behind while the box is full; `replays` shows a backlog growing day after day before it costs much. **The proven chain** (HOR-7772, [online.md](../docs/reference/online.md#proof-by-replay)) is on by default: a board place counts only once each of the account's runs in that mode since its last proven point is proven (every class and life), `chain-runs` (10) of them replayed at once, the first round with the place, the later ones below a flagged run and 40 jobs an account a day, then in the box's spare room as the background; `replays chain-runs 0 --reason "..."` turns it off at once, with no deploy (today's backlog before a first place alone), `replays chain-runs default` back on; `replays` shows the chains' runs waiting (`waiting.chain`) and the accounts whose place waits on them (`waiting.chainHeroes`). `settle-run` vouches for every run before the run it settles, so it's refused (`chain`) while one of them is refused, swept or unproven; `settle-run <run> --past-refused --reason "..."` settles past them on purpose, after `replay-again`, `replay-run` or a look at each. Its cost was measured from the old leaderboard's runs (HOR-7772). **Flagged accounts** (HOR-7464, HOR-7465, HOR-7468, [online.md](../docs/reference/online.md#flagged-accounts)): `flagged` (`--days 7`, `--limit 50`) lists the accounts the replays flagged, the latest first: tier 2's flags, replays that errored on every try, silent Hardcore ends, refusals, and apps leased no more of other players' runs (HOR-8447: `canary`, `player-apart`, `player-audit`; nothing else done to them), and runs two players' apps agreed against at a held-back checksum (`apps-against`, HOR-8533, on the run's owner: nothing done, a run to look at), with whether a moderator acted since; `replay-again <account> --reason "..."` asks for its errored replays again once the cause is fixed, and `settle-run <run> --reason "..."` lets a run held "being checked" by a replay that can't run rank, looked at and found honest; `backups <account>` and `restore-save <account> <mode> --from <day> [--apply]` put a save back from its daily backup ([Restoring an account's save](#restoring-an-accounts-save)); `other-build` lists the runs whose page played another build than the replays' simulation (HOR-7802), and those whose start no replay plays (`unplayable`, a re-draft's): held "being checked" with every later place of the account's (HOR-7772), never refused, no flag, each line with the gold, experience and items it claims and the commit its page named; `replay-again <account>` once their build's simulation is served, or `settle-run <run> --unplayable`, which accepts those claims unchecked); `held` lists the refusals held for review while many players were refused at once (HOR-7725), each settled by `apply-held-run <run> --reason "..."` or `drop-held-run <run> --reason "..."` ([Many runs refused at once](#many-runs-refused-at-once)); `replay-run <run> --reason "..."` replays again a run a replay refused that erred (HOR-7725: a stale simulation, HOR-7718, or a bug since fixed): its refusal taken back while it's checked, proven it ranks, refused again as any refusal; the hourly cron does it by itself, once a version, for every run refused on a simulation put again since (HOR-7979, `system`'s `replay-run` in the log: [online.md](../docs/reference/online.md#proof-by-replay)) (`--account <id> --mode <mode>` for a run with no board row; the account's own hiding and wave are `unhide-account`'s). `free-locked <run> --account <id> --mode hardcore --reason "..."` frees a Hardcore hero locked for a tail known lost (a crash, a PC shut off, HOR-8446) without LAY TO REST's burial: her run's tail job asked for with no tail, whose replay of the batches the server holds unlocks her as her last batch left her (or buries her where they show her death). `locked [--days 7]` lists live's Hardcore heroes locked by the tail rule now, changing nothing (HOR-9443, [online.md](../docs/reference/online.md#moderation)): each one's account, class, run, how it ended, whether her tail came (`no tail yet`, or `tail replaying` at the queue's head) and how long she has waited, from the moderation log's `locked` lines of the last days (a lock from before the update that brought them isn't seen). **Repairs with no deploy** (the owner's 28 Nov, [online.md](../docs/reference/online.md#repairs-with-no-deploy)): `run-state <run> [--account <id> --mode <mode>]` shows a run's server-side state whole first (lock, replay, proof, jobs, tail, batches, what it waits on, and the `--set`s `repair-run` would take now); `repair-run <run> --account <id> --mode hardcore --set locked=0,replay=alive --reason "..." [--apply]` lifts a tail lock as she stood, for a run whose replay never can (prefer `free-locked`), and `--set locked=1,replay=waiting` undoes it: a dry run printing each field before -> after unless `--apply`, logged as `repair-run` with the old values, any other field refused naming the command that changes it; `restore-hero <account> <mode> --hero <class> --from <day> --reason "..." [--apply] [--leave-elsewhere]` puts one hero back from a backup, the rest of the save as it stands ([Restoring an account's save](#restoring-an-accounts-save)); `restore-records <account> <mode> --reason "..." [--apply] [--take-back]` gives back the board places HOR-8921 lost (HOR-8934, [online.md](../docs/reference/online.md#repairs-with-no-deploy)): a dry run listing each lost win it would give a record (tier, time, act, proof, the sheet it borrows) and those it leaves with why, unless `--apply`; `--take-back` lists, and with `--apply` takes away, exactly what it gave. **Integrity notes** ([online.md](../docs/reference/online.md#integrity-notes)): `integrity` (`--since 24h` or a date, `--days 7` unset, `--limit`) lists the accounts whose runs' starts said a patched app.asar or a page script, the latest first, from their run facts: a signal to read, never acted on by itself. `unpressed` (`--since 30m` or a date, the last day unset) lists the accounts whose runs showed an outside script (the game driven by something other than its own page), each run's id, sign and the server's reason, and `unpressed-scan` (`--days 7` unset, `--limit 25`, `--gap 2000` ms) scans the runs' R2 archives for it, read-only, a page a call ([online.md](../docs/reference/online.md#saves-from-an-outside-script), HOR-8849): notes, never acted on by themselves. **Ban waves** apply only by this tool unless `BAN_WAVES = "auto"` is set in an environment's vars, when the hourly cron applies them; it's off by default, the server's operator's call.

`rechain <account> --mode softcore|hardcore [--apply --reason "..."]` reads a refused run in an account's chains hard or soft (HOR-9072, [online.md](../docs/reference/online.md#proof-by-replay)): a dry run that lists what it would release, each pass logged once applied; `rechain-all [--hours 24] [--gap 3000] [--apply --reason "..."]` does it for every account and mode with a place being checked over a day (Terror's boards, The Siege's and the ladder's heroes), one call every 3 s, "live" typed once on live (the one-off pass over the places held before the split, on the owner's word). An account-mode whose answer isn't 200 (or whose call fails) is printed on stderr and skipped, the pass goes on, and the last line lists them to ask again with `rechain`; the exit code is then 1. A line ending "N refused runs not read this call (ask again)" is an account too large for one call: ask it again. Applied, "to release (settling now)" is a forecast: the places settle a few a call and the alarm does the rest, so `look` a place a minute later to see it proven. "the account is hidden or banned" settles nothing until it's shown again. `stuck [--minutes 30]` is the watch's read: the last half-hour's refusals by account and mode and the places behind each, its first line the alert's.

`redraft-release <account> --mode softcore|hardcore [--apply --reason "..."]` is the re-draft pass (HOR-9399, [online.md](../docs/reference/online.md#proof-by-replay)): the account-mode's jobs left as an error for a start's re-draft that places still hold, and those places (being checked, or on the board before their replay), as one line of counts; with `--apply`, each job released again so every place holding it reads its run as HOR-9367 does (read hard, a shown row comes off; clean, its items count). No replay is asked and it is safe to run again. `redraft-release-all [--gap 3000] [--apply --reason "..."]` does it for every account and mode the replays ever flagged `unplayable`, one call every 3 s, "live" typed once on live; one whose answer isn't 200 is printed on stderr and skipped, and the exit code is then 1. A kept read on a run with a job done since (a server without HOR-9367 never forgot one) is forgotten on `--apply` before the release, so the run is decided by that verdict. A hidden or banned account releases nothing: run it again once it is shown.

At a release, `retire-old-jobs --builds <b1,...> --reason "..." [--apply] [--limit N] [--keep <file>]` takes the builds before's replay jobs that no longer matter off the queue, a dry run first, then one account object at a time, and `unretire` asks them back ([Old builds' jobs retired at a release](#old-builds-jobs-retired-at-a-release)).

Once, after HOR-9127's update: `players-back --reason "..." [--apply]` hands the jobs the replay box holds for a lost lease or a missing partner, and the top 10 places' it took with no player asked, back to players' apps (HOR-9128, [online.md](../docs/reference/online.md#players-replays)). Without `--apply` it prints the counts by group and changes nothing; with it, one batch and one `players-back` line in the log, and a second run changes nothing. It needs no restart and no hold. Run it only once HOR-9127 has been live about an hour and leases come back as before, or the jobs are lost again. On live both ask you to type `live`, the dry run too (it's a POST).

```bash
npm run online:mod -- players-back --env live --reason "HOR-9128"
```

```bash
npm run online:mod -- players-back --env live --reason "HOR-9128" --apply
```

## Shutting online play

The owner's switch and line (the online screens' decision 3, 8 Nov, HOR-7092; [online.md](../docs/reference/online.md#online-play-shut)), at once and with no release or deploy, each logged:

```bash
npm run online:mod -- shut-line --en "Back by 18:00 UTC: a new build is going up." --ko "UTC 18:00까지 돌아옵니다. 새 빌드를 올리는 중입니다."
```

```bash
npm run online:mod -- shut --reason "a new build is going up"
```

```bash
npm run online:mod -- open --reason "back"
```

`shut` refuses what starts or changes play (503 `closed`): the door, the camp, a run's start, a name, a claim, LAY TO REST. A run under way sends its batches, tail and end to its finish, so no run is lost and no Hardcore hero locked by it; sign-in, the account and the boards stay open. `shut-line` sets the line players read meanwhile, both languages required, one line of 200 characters at most each; `shut-line clear` takes it away, and `shut-line` alone says whether online is shut and its line. The line also goes with live's `tables_missing` while live has no tables, so it can say when online opens. A change reaches every player within 30 s (each isolate reads it at most that often). Live's ask you to type `live` first, at a terminal.

**Around a server update** (HOR-7639; the owner, 10 Nov: "block playing during deployment"), the update throws the switch itself, through the admin key (`online/maintenance.ts`, each change logged): `tools/selfhost/update-live.sh` warns, holds online play shut while the server's image changes, and opens it at its end ([An online update](#an-online-update), [selfhost.md](selfhost.md#deploys-after-the-switch)). A step that fails leaves online held and says what to run. Until 19 Dec 2026 the Cloudflare deploy script threw the same switch around each Worker deploy (HOR-9552).

## An online update

One update = one warned, announced interruption, and no run lost to it (HOR-7716; the owner, 11 Nov, after a beta update interrupted testers twice with no warning and a run open over it ended: "we need good communication. clear messages."). And the game proven to work before any player gets it (HOR-7810; the owner, 12 Nov: players were used as testers).

**Live's server** is updated by `tools/selfhost/update-live.sh`, on the owner's word, from a person's terminal ([selfhost.md](selfhost.md#deploys-after-the-switch)); a release runs it as its short hold ([live-release.md](live-release.md#the-short-hold)). **The beta's** by `tools/selfhost/box-beta.sh update`, or `update-live.sh --env staging` for the short hold's rehearsal ([beta-app.md](beta-app.md#updating-it)). The steps `update-live.sh` runs through `online/maintenance.ts` are what players meet:

1. **The warning** (`maintenance.ts warn`): at `--in` minutes from now (2 by default), online back `--for` minutes after (5). A notice the server never set stops the update, nobody warned (HOR-7849). Every online player hears it within a minute (the camp and the menus ask `GET /v1/notice`; a run, its batches): a banner, "Finish your run or SAVE AND EXIT: your hero is kept.", and no new run in the last 2 minutes, said so ([online.md, An online update](../docs/reference/online.md#an-online-update)). The owner posts the Discord message it prints (English and Korean).
2. **The hold** (`hold`): online play shut, once, the owner's line as it is. Runs under way play on and end kept (their silence never ends or locks them while shut, their own moves go through); the camp and the menus say "ONLINE IS UPDATING" and when it's back, in each player's own clock. Meanwhile the server's image is swapped and checked. Where it overruns the time players were told, `extend` moves it on and prints the owner's Discord message saying so (`discordLater`, HOR-7849).
3. **Open** (`release`), once the new server answers: "Online is back, with a new version." The owner posts the second Discord message. `verify` then checks players see it open. A failure before the open rolls the server back on its own (the image before, `d2s-online:rollback`) and opens on it (`release --rolled-back`).

**Online play shut by the owner** is left as it is: no notice, nothing shut or opened. To update while players stay out and have the update open it at its end, make the shut the update's by hand (`npm run online:mod -- update --in 0 --for 45 --reason "..."`). Every admin call `maintenance.ts` makes waits 30 seconds at most. On live the owner's messages speak of the desktop app (`APP_UPDATE`): RESTART TO UPDATE puts the new version in, never RELOAD. **The beta's pages all play as build `dev`**, so a run open across a beta update is proven on the simulation kept under its page's commit ([Replays](#replays)). Its tests: `online/test/maintenance.test.ts`, `online/test/update.test.ts` and `online/test/betaUpdate.test.ts`; `tools/replay/check.ts update` plays a run through the warning, the shut, a restart and the open. Until 19 Dec 2026 the beta's update was a script of gates that deployed staging's Worker ([beta-update.md](beta-update.md)); it went with the Workers (HOR-9552).

## A release, and runs under way

**A build's simulation and its game data's sim pack go in R2 before players get the build** (HOR-7464): a run ticket on a build or game data the server holds none for is refused (426 `build_old`, `why: 'no_simulation'`), since each of its runs would replay to an error. So, with every release that reaches the online server, before the site's deploy and before `MIN_BUILD` moves: `node tools/replay/bundle.ts put <env> --build-only` from the release's checkout (its build tag), and, where the extraction changed, `node tools/replay/bundle.ts put <env> --pack-only` (the sim pack of the main checkout's `public/d2`). On live, `deploy/deploy.sh` does it for every release that plays online (`src/game/online/opening.ts` `ONLINE_OPEN`, HOR-7540): after the build's tag and before the site goes live, `node tools/replay/bundle.ts put live --id <build>` puts both, and a failure stops the deploy with the site untouched ([release.md, Opening day](../docs/release.md#opening-day)). The refusal reads R2 itself, and keeps what it found 10 minutes an isolate, so a simulation put lets the build's tickets through at once ([release.md](../docs/release.md#the-online-servers-simulations)).

Raising `MIN_BUILD` (the server's env file, by `update-live.sh --min-build`) refuses every older build's calls with 426 `build_old`, but for an open run's batches, tail, end and own save actions (a craft's picks, HOR-9153) on the build it started on (the online screens' decision 10, 8 Nov, HOR-7092; [online.md](../docs/reference/online.md#a-release-mid-run)): a run under way plays to its end, and its replay runs on its own build, so that build's simulation stays in the runs bucket (`builds/<build>.sim.gz`) for as long as its runs wait for a replay.

**A server change to what calls must carry raises `MIN_BUILD` in the same update** (HOR-7639): a new field the camp's actions or a run's ticket must send, a rule the server now holds every call to. Builds from before the change would otherwise go on calling without it, and the server would refuse or misread them. With `MIN_BUILD` raised to the first build that sends it, their pages are told a new build is out and to reload (426 `build_old`, the game's RELOAD; the desktop app's RESTART TO UPDATE), and an open run's batches, tail, end and own save actions on its old build stay exempt as above. Online play is shut while the update goes ([Shutting online play](#shutting-online-play)), so nobody plays against a server half changed. On staging every preview calls as `dev` (`ALLOW_DEV_BUILD`), which `MIN_BUILD` never counts as old: there the beta update raises the **page minimum** instead, to the commit it publishes, and the beta's page says its commit's time with every call once `SEND_PAGE_HEADER` is on, its second step (HOR-8106, [beta-update.md](beta-update.md#pages-left-on-the-old-build)); a dev build's page is only stopped by its next reload.

**A change to what a save holds raises `MIN_BUILD` in the same update** (HOR-7765): a `SAVE_VERSION` bump, or a new field in a saved run, a bank (a hero's `run` and `kept`) or an item. A page on the build before reads her saved run and bank strictly (`resume.ts` `readSavedRun`: nothing it doesn't know survives) and its runs write them anew, so its next batch would take the new fields out of the server's save ([online.md](../docs/reference/online.md#a-release-mid-run), `online/test/saveShapes.test.ts`). With `MIN_BUILD` raised to the first build that writes them, those pages are told a new build is out and to reload; an open run on the old build still plays to its end, and nothing newer writes her save meanwhile (the camp's actions are refused while a run is open). A page that meets a save newer than its build stops online play by itself (HOR-7766).

**A `SAVE_VERSION` bump's release** (HOR-7765): the online saves are brought up by the server itself, each as its account next loads or plays, with the game's own migration (`meta.ts` `upgradeSave`, [online.md](../docs/reference/online.md#a-release-mid-run)). One online update:
1. The site's deploy with the new build (`deploy/deploy.sh`).
2. `tools/selfhost/update-live.sh --min-build <build>` with the server built from the same commit (its rules are that build's `SAVE_VERSION`). Online is held while it goes; every account object starts again on the new code.
3. Nothing else: no sweep. Each save is migrated on its account's next call that plays or loads, the save before kept in the object (`before-v<version>`); one with a run open on the old build plays it out first, and the call after its end migrates it.
4. **Watch the log** for `[migrate]` (on the box, `journalctl -u d2s-online -f | grep -F '[migrate]'`): a line each save brought up, and an error, `[migrate] ... failed`, for one the migration threw on. That save stays as it was and plays on in its old shape; fix the migration forward, and the update's restart brings it up on its next call. A save the migration damaged goes back with `restore-save --from before-v<version>` once the fix is out ([Restoring an account's save](#restoring-an-accounts-save)).

Never roll the server back past a bump once saves have migrated: the old rules would act on saves newer than they know. Fix forward.

## Unique names

Names are unique in any case from migration `0007_names_notices.sql` on (the online screens' decision 11, 8 Nov, HOR-7092; [online.md](../docs/reference/online.md#unique-names)). Live started clean, with every migration applied to an empty database, so every live name is unique from the first sign-in. Nothing to do by hand.

## The cap on players online

The owner's decision 4 (8 Nov): 5,000 players online at once, a queue past it ([online.md](../docs/reference/online.md#the-cap-on-players-online), HOR-7092). The gate is one Durable Object (`Gate`, `online/src/gate.ts`), its class made by the config's migration `v3` and bound as `GATE` on every server: nothing to create by hand.

```bash
npm run online:mod -- players
```

```bash
npm run online:mod -- players-most 200 --reason "the first month's bill"
```

`players` says how many are online, how many wait, and the cap. `players-most <n>` sets the cap at once, with no release or deploy (kept in the gate, logged), and `players-most default --reason "..."` goes back to `PLAYERS_MOST` (5000 on both servers: `online/selfhost.wrangler.toml` for live, the beta's env file). Live's asks you to type `live` first, as its other changes do.

**Checked (8 Nov, on Cloudflare's staging):** staging deployed with the gate (`GATE` bound, the migration made it); with the admin key, `players` answered `{ online: 0, waiting: 0, most: 5000 }`, `players-most 0` took at once and was logged, the door refused a call without a session, and the cap went back to 5000. The account side ran under `wrangler dev` (`--var PLAYERS_MOST:1`), since the smoke address had used its 10 codes of the day on staging: three accounts at a cap of 1, the first let in, the second waiting at place 1, the third's camp refused 503 `full` at place 2; the cap raised to 2 let the second in, not the third; lowered to 0, the two let in played on.

## Beta invite codes

Online play on the beta was invite-only (HOR-7814, the owner's decision of 12 Nov; [online.md](../docs/reference/online.md#beta-invite-codes)): `INVITES = "on"` turns the gate on, read where `ENVIRONMENT` is "staging" alone (`invites.ts` `invitesOn`), so live ignores it and every live account plays. **The beta's server on the box runs with `INVITES=off`** (its env file, `tools/selfhost/box-beta.sh`): it began from a fresh state that holds no codes. The game shows BETA CODE only when the server answers `invite_needed` (or a sign-in says `inviteNeeded`), which live never does. To turn it on, set `INVITES=on` in the beta's env file and restart its server; accounts made while it was off are admitted as they're made, so it shuts out no one who played. The commands below still make, list and revoke codes.

**The beta's COPY MY LIVE SAVE** (HOR-8709, [beta-app.md](beta-app.md)): `BETA_COPY = "on"` in `wrangler.toml`'s dev vars and the beta's env file lets the beta server take a player's live save as their beta save (`POST /v1/save/<mode>/beta-copy`, [online.md](../docs/reference/online.md#copy-my-live-save-the-betas)). The server reads it where `ENVIRONMENT` is staging or dev alone (`env.ts` `betaCopyEnv`): live answers 404 whatever its vars say, and live needs no change for the copy, whose read of live is COPY TO OFFLINE's. The same switch opens the beta's one sign-in (`POST /v1/auth/live`, `liveSignIn.ts`), which asks live's `GET /v1/me` at `LIVE_API` (`https://api.d2survivors.example` where unset).

```bash
npm run online:mod -- invites new --count 5 --reason "five testers from Discord"
```

```bash
npm run online:mod -- invites new --count 100 --out ~/Desktop/beta-codes.txt --reason "the beta's first hundred"
```

```bash
npm run online:mod -- invites
```

```bash
npm run online:mod -- invites revoke ABCD-EFGH-JKMN --reason "left the beta"
```

`invites new` makes codes (1 by default, 100 at most, all in one call: one D1 batch of a few statements) and prints them once, one a line, numbered: give one to each tester. With `--out <file>` it writes them there instead, one code a line and nothing else, a list to hand out: a new file only, readable by you alone (it refuses a file that's there, before making any code, so an earlier list is never lost), and prints how many and their numbers. They type it at their first online sign-in, in BETA CODE, and play on for good. `invites` lists every code, newest first: unused, used (by which account and its name, and when) or revoked, with how many of each, and notes when the server's gate is off. `invites revoke` takes a code back, by the code or its number (`invites revoke 12`): the account that used it is refused online at its next call and asked for another code. Each is logged in the moderation log (`invites-new`, `invite-used`, `invite-revoke`) by the code's number, never the code; the codes show in these commands' output alone. A tester who deletes their account needs a new code to come back.

**The smoke with the gate on:** the smoke's accounts (the smoke address and its `+load<n>` addresses, the load test's) are admitted as they sign in with the smoke key, which they send in `X-D2S-Smoke` or `X-D2S-Past-Shut`, so the smoke and the load test play as before; the same address signed in without the key (a code from its mailbox) waits for a code like any account. The smoke lists the codes with the admin key (`invites: the list`), making none.

## The boards' rate limit

The boards' reads (`/v1/lb`) are held to 600 a minute from one network address (HOR-7469, [online.md](../docs/reference/online.md#the-boards)), and the door (`/v1/place`) to 20 a minute an account (HOR-7484): the config's `[[ratelimits]]`, bound as `LB_LIMIT` and `PLACE_LIMIT`. On the box they are Miniflare's limiters, one count for the one machine ([selfhost.md](selfhost.md#what-runs-where)). The numbers change with an update.

## The smoke

`node online/smoke.ts` plays staging end to end and says each step: health and the desktop app's Turnstile page; Google's and Discord's starts, each sent on to its provider with PKCE, a state, its scopes and this host's callback (a whole sign-in needs a person at the provider: [online.md](../docs/reference/online.md#google-and-discord) says how to try one); a code for the smoke address and the website's way in (the cookie, `me` with both modes' empty saves, an account the address had with saves left in it deleted first and signed in again fresh, one code more, HOR-7457, a name picked, the cap's door letting it in); the online save (a hero made: Softcore's and Hardcore's saves, empty; Charsi's window rolled for a Sorceress by the server's seed, the smoke's gold, a ware bought, it moved to a shared stash tab and found there alone, a Rogue hired and a helm or body armor from her stock bought, put on him and taken off (never the ware already bought: HOR-7849, 13 Nov's run 6 tried Ring Mail twice and failed its smoke, `mercArmor`), a copy that fell behind refused and handed the save, Tyrael's wings and the glow claimed for a made-up clean save and found in it); online runs (HOR-7089: no run open and no hero locked in either mode; a Softcore run's ticket, two batches of turns and the hero's gains, a boss's fall with the next act's seed only then, the win ended ranked and queued for its replay, the hero keeping it all and Charsi's wares rolled anew; a run sped up past real time ended `speed` and its batch not kept; a Hardcore run's batch and a boss's fall with the next act's seed, the tail a reloaded page sends stored, her hero locked, alive with what the server confirmed, and refused a new run); the boards (HOR-7091: before any sign-in, the tiers, a board, Hardcore's ladder and a run that isn't there read by anyone, and with the admin key the moderation log, without it no such call; after it, Terror's tiers opened by the smoke key, a tier 2 win sent with its record, its page with the server's time, being checked for anyone, then its replay's verdict within 3 minutes: refused, as the smoke's still turns are expected to be, it shows to its player alone, ranked; with the admin key, once the replays it set going have settled (up to 5 minutes: the win's sample of her other runs and each refusal's full replays, all fakes, re-hid the account as they landed, HOR-7457), the account and run shown again, the run hidden and shown, the account banned, refused play and unbanned, each in its log; a late refusal that hides the account meanwhile is said, and it's shown again); another site's sign-out refused, sign-out, `me` refused; a second code and the desktop app's way (a bearer token to the same account, `me`, delete my account, `me` refused); and a call without the build refused. It leaves nothing behind but the limits' counters and the drills' lines in the moderation log. The codes go to `smoke@d2survivors.example`, which staging answers rather than emails, with the smoke key ([the smoke key](../docs/reference/online.md#the-smoke-key)), so the smoke sends no email. It asks 2 or 3 codes a run, and the address's limits don't hold the smoke's addresses asked with the key (HOR-7840: on 13 Nov a beta update run again within the hour failed its smoke's sign-in, 429), so it runs as often as an update needs.

- **The drills** (HOR-7538), with the admin key (staging's `ONLINE_STAGING_ADMIN_KEY`; wrangler dev's `ADMIN_KEY` from `online/.dev.vars`): **the shut switch** (a Softcore run under way; online play shut with a line in English and Korean; a new run, the door and a name refused 503 `closed` with that line, asked again for up to 45 s since each isolate reads the switch within 30 s; the run under way sending its batch and ending; the account and the boards answering; then open again with the line as it was, and the door letting in; online play found shut already is the owner's, and the drill leaves it), and **the alerts** (the eight thresholds set to 0, the check run at once, the six alerts they force firing in the log, `checking` among them in the log too and never the owner's email, a dial at 0 being the drill's (HOR-7874); the dials put back as the drill found them, the check again, only what truly fires left firing; the other five are forced in the online tests alone). Each change is in the moderation log by `smoke`. Staging's players are shut out for the drill's half minute or so. Online play shut already (the owner's, or an update's: [An online update](#an-online-update)) leaves the shut drill out, said so; every call of the smoke's carries the smoke key as `X-D2S-Past-Shut`, which the server takes past the shut only while an update holds it (HOR-7716). `tools/selfhost/box-beta.sh start` runs it against the beta's server through a tunnel; by hand, `node online/smoke.ts` plays `https://api-staging.d2survivors.example`.
- **A run's silence:** `node online/smoke.ts --silence` also leaves a Softcore run without a batch for 80 s and checks the server's alarm ended it (`silence`, unranked).
- **A real email:** `node online/smoke.ts --send-to hello@d2survivors.example` asks for one code to that address, sent for real, and from a terminal asks for the code, signs in and deletes the account. `hello@` forwards to the owner's inbox: use it rarely, never in a loop.
- **Against wrangler dev:** `cd online && npx wrangler dev --port 8787 > <log>`, then `node online/smoke.ts --base http://127.0.0.1:8787 --dev-log <log>` reads the codes from the emails wrangler dev logs. `npx wrangler d1 migrations apply DB --local` first, and secrets in `online/.dev.vars` (`SESSION_KEY`, `ADDRESS_KEY`, and Turnstile's test secret `TURNSTILE_SECRET=1x0000000000000000000000000000000AA`; Google's and Discord's four keys too to sign in with them, at `http://localhost:8787`).

## The load test

`tools/online-load.ts` (HOR-7539) plays thousands of players against staging from the Mac, each a few timers and promises over one keep-alive pool of connections, no browser. It refuses anything that isn't staging, the beta's server (or the Worker in Node, `tools/replay/localServer.ts`, to try the tool itself). The beta's server shares the AX42 with live's ([selfhost.md](selfhost.md#sharing-the-box)). Each player is its own account, `smoke+load<n>@d2survivors.example`, whose code staging answers to the smoke key ([the smoke key](../docs/reference/online.md#the-smoke-key)); its session is kept in the git-ignored `.load/online-accounts.json`, so the accounts sign in once (their codes asked with the smoke key are held by no address limit, HOR-7840). A player knocks at the door and waits in the queue as the waiting page does, loads its save, rolls Charsi's window, reads the boards now and then, and plays runs at the ticket's rhythm (a batch every 5 minutes since 24 Nov, 60 s that morning, 30 s before; 30 s in Hardcore, 10 s before; the hero's gains, now and then a boss's fall and the next act), short or long, ended by Save and Exit. Its runs carry `X-D2S-Load: 1`, so their ends ask for no replay.

```bash
sh tools/heavy-lock.sh acquire load-test
```

```bash
node tools/online-load.ts prepare --accounts 5000
```

```bash
node tools/online-load.ts step --players 1000 --ramp 120 --hold 480
```

```bash
node tools/online-load.ts rush --players 3000 --over 60 --hold 300 --signin
```

```bash
node tools/online-load.ts cleanup
```

```bash
sh tools/heavy-lock.sh release load-test
```

Every 10 s it prints the players, requests a second, errors, the batch's latency, the gate's count (with the admin key) and the Mac's load and swap; a 1-minute load past 10 or 2 GB more swap stops the step. At the end, each route's p50, p95, p99 and errors, the door's answers, the runs the server ended and the alerts' check, into `.load/online-load-<step>-<time>.json`. `--hardcore` (0.3) and `--short` (0.6) set the mix, `--from` which accounts play. `cleanup` deletes every load account through `DELETE /v1/me` (saves, runs' logs, board rows, sessions), leaving the limits' counters. The cap is untouched unless you set it (`npm run online:mod -- players-most`); put it back with `players-most default`.

`stats --report <file>` read what Cloudflare saw in a step's window (its GraphQL analytics) while staging was a Worker; the box's server has no such numbers: watch `docker stats` and `top -H` on the box ([selfhost.md](selfhost.md#capacity)).

**Measured on Cloudflare's staging (10 Nov, HOR-7539),** 30% Hardcore, 60% short runs, before the move to the box:

| Step | Calls a second | Errors | Batch p50 / p99 | Real cost |
|---|---|---|---|---|
| 100 players | 6 | 0 | 101 / 247 ms | $0.02 |
| 500 | 30 | 0 | 101 / 276 ms | $0.10 |
| 1,000 | 57 | 0 | 104 / 284 ms | $0.22 |
| 2,500 | 145 | 0 | 92 / 268 ms | $0.62 |
| 5,000 | 295 | 265 in 200,000 (D1, at the peaks) | 105 ms / 1.6 s | $1.35 |
| 3,000 signing in within a minute | 200-320 | about 800 (D1, for 2 minutes) | 5-15 s in the rush, 101 ms after | $0.38 |

On Cloudflare, D1 was the limit: one database refused past about 350-450 statements a second, and every call read its session there. On the box D1 is one SQLite file in the same process and never answers "overloaded" ([selfhost.md](selfhost.md#what-runs-where)); its limit is its one writer. `SESSIONS_IN_OBJECTS` (HOR-7592, off by default, [online.md](../docs/reference/online.md#sign-in-by-email-code)) checks a playing call's `s2` session in its account's object instead; it was never measured on Cloudflare.

## Live

**Only on the owner's word, given in their own session** ([CLAUDE.md](../CLAUDE.md), [docs/working.md](../docs/working.md)). Live opened on Cloudflare's Worker and has run on our own box since 25 Nov ([selfhost.md](selfhost.md)): its config is `online/selfhost.wrangler.toml` (the vars: `REPLAY_PLACE` `url,pc`, `PLAYERS_MOST` 5000, `ALLOW_DEV_BUILD` 0, live's `TURNSTILE_SITE_KEY`), overridden by its env file `/etc/d2s-online.env`. Its buckets stay on R2: `d2s-online-tables-live` (`TABLES`) and `d2s-online-runs-live` (`RUNS`). Its server is updated by `tools/selfhost/update-live.sh` alone.

**The secrets live has** (in `/etc/d2s-online.env`; names only, never a value here): `SESSION_KEY`, `ADDRESS_KEY` (never to lose or change), `ADMIN_KEY`, each kept in `.env.deploy` as `ONLINE_LIVE_<NAME>`; `TURNSTILE_SECRET`, live's widget's; `REPLAY_KEY`, the same as the replay service's `/etc/d2s-replay.env`, and `REPLAY_KEY_PC`; `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`, the owner's OAuth apps', the same as staging's; `RESEND_API_KEY` (HOR-7610), through which the sign-in emails go; the R2 S3 key; and `LINEAR_API_KEY`, optional (HOR-9453: players' appeals filed in Linear). No `SMOKE_KEY` on live: a test sign-in is a real email to `hello@d2survivors.example`, then delete the account.

**Each release** that plays online: its simulation goes up with `deploy/deploy.sh` ([A release, and runs under way](#a-release-and-runs-under-way)); a `MIN_BUILD` raised goes up with the server's update (`update-live.sh --min-build`, the release's short hold), so the pages left on the old build are told to update as play opens again.

## Alerts

The server's own check raises them every five minutes (HOR-7538, [online.md](../docs/reference/online.md#alerts)): its cron `*/5 * * * *` beside the hourly sweep (`online/src/opsCheck.ts`), which the box fires on its minute ([selfhost.md](selfhost.md#what-runs-where)). Its findings and the dials are in the server's D1. Until 19 Dec 2026 a watcher Worker on Cloudflare also checked `/health` from outside and whether the check still ran (`health`, `check-late`); it was deleted with the Workers (HOR-9552), and nothing raises those two now. What watches the box from outside is the power-on watchdog on the VPS ([watchdog.md](watchdog.md)), which presses its power button, and sends no alert.

**Players blocked** (HOR-7874, the owner's decision of 13 Nov): the alerts marked below mean players can't play or their clears don't count.

| Alert | Fires when | Its dial, the default | What to do |
|---|---|---|---|
| `health` (**players blocked**) | the watcher's: nothing raises it since 19 Dec 2026 | none | [Rolling back the server](#rolling-back-the-worker) if an update did it |
| `check-late` | the watcher's: nothing raises it since 19 Dec 2026 | `check-late-minutes` 20 | [The check gone quiet](#the-check-gone-quiet) |
| `errors` | server errors (a 5xx but `closed`, `full` and `tables_missing`, the owner's own; a body cut off mid-upload is a 499, not counted, HOR-8536) are this share of the answers over 15 min... | `error-share` 0.02 | [Rolling back the server](#rolling-back-the-worker), or the log's `unhandled` lines |
| | ...once there are at least this many | `error-least` 50 | |
| `queue-jobs` | replays waiting for a verdict | `queue-jobs` 2000 | [Replays backed up](#replays-backed-up) |
| `queue-oldest` | the oldest has waited this many hours | `queue-hours` 24 | [Replays backed up](#replays-backed-up) |
| `checking` (**players blocked**) | this many Terror clears "being checked"... | `checking-runs` 1 | [Replays backed up](#replays-backed-up) |
| | ...each for over this many hours (HOR-7858: any place half an hour; the hourly sweep settles a whole chain's itself, so what fires is a chain still proving, or a bug), in its board's top 10 now; below it, places 11 to 100 waiting in spare room (HOR-8305), past 12 hours (`SPARE_WAIT_MOST_MS`): the replays not keeping up, the time for another box (HOR-8305's option 2) | `checking-hours` 0.5 | |
| `place-waiting` (**players blocked**) | a placing clear's replay (or a locked Hardcore hero's) has waited this many minutes at a place's priority: a fresh top 10 clear stuck, or a place 11 to 100 the sweep lifted after 12 hours in spare room (HOR-8305). A job asked for another reason and lifted to a place's priority later is left to `checking` | `place-minutes` 20 | [Replays backed up](#replays-backed-up) |
| `queue-stuck` (**players blocked**) | replays have waited this many minutes and no verdict came for as long (the background, parked by design, apart): the queue stopped, or every replay erring | `stuck-minutes` 30 | [Replays backed up](#replays-backed-up), [The replay server down](#the-replay-server-down) |
| `box-down` (**players blocked**) | the replay box's `/health`, as the Worker reaches it with its key, has failed (no answer in 10 s, not 200, or not the service's answer) this many minutes; only where `REPLAY_PLACE` has `url` | `box-minutes` 10 | [The replay server down](#the-replay-server-down) |
| `starts-refused` (**players blocked**) | this many run starts refused over 15 min for a build or game data with no simulation (426 `no_simulation`, which a reload can't get past: 13 Nov's "new build" loop); an old build's 426 isn't counted | `starts-refused` 3 | [Run starts refused](#run-starts-refused) |
| `containers` | today's Containers seconds reach this share of the ceiling: never, since Containers went off (21 Nov) | `containers-share` 0.8 | none |
| `door` | this many players wait at the cap's door, or the gate doesn't answer | `door-waiting` 50 | [The cap's queue](#the-caps-queue) |
| `refusals` | the replays refused this many runs in the last hour... | `refused-runs` 5 | [Many runs refused at once](#many-runs-refused-at-once) |
| | ...or refused or hid this many accounts in it | `refused-accounts` 2 | |
| `save-missing` (**players blocked**) | this many accounts' modes found their save missing in the last hour: the account object holds none, though R2 holds its backups (HOR-9413); each player is refused 503, never reset; its line names up to five account ids and modes | `save-missing` 1 | [A save missing](#a-save-missing) |
| `outside-script` | the server noted this many runs with an outside script in the last hour (HOR-8849: the game driven by something other than its own page); its line names up to five account ids | `outside-script` 1 | [Runs from an outside script](#runs-from-an-outside-script) |

An alert is sent as it starts, again every `remind-hours` (6) while it lasts, and once as it clears; where D1 can't be read, what fires is sent every check. A players-blocked one that reached the owner reminds him with every other still firing, in one email, and is sent as cleared only once it has measured fine for `clear-minutes` (15): a clear stuck again meanwhile is the same incident, never a new email. A measure that fails is logged (`[alerts] ... unmeasured`) and its alert left as it was. A dial is the server's var (`ALERT_ERROR_SHARE`, `ALERT_QUEUE_JOBS`...) or the default, and the owner's number wins, at once and with no deploy; 0 fires it always (the smoke's drill), and **an alert fired at a dial of 0 goes to the log alone**, its clear too, so the drill never emails the owner; one still firing once its dial is back is sent to him then as it starts:

```bash
npm run online:mod -- alerts
```

```bash
npm run online:mod -- alerts queue-jobs 5000 --reason "launch week's backlog is expected"
```

```bash
npm run online:mod -- alerts check --reason "after the rollback"
```

`alerts` shows where they go (`to`, `blockedTo`), what the check finds now (nothing sent), the alerts firing and those clearing, when the check last ran, and each dial with where it comes from; `alerts <dial> <n|default>` turns one, logged; `alerts check` runs the check at once and sends what it finds, logged. `--env live` asks you to type `live` before a change.

**Where they go:** every note is a JSON line in the server's log (`{"alert":"errors","state":"firing",...}`, a firing one as an error; a players-blocked one with `"blocked":true`), in journald on the box. `ALERT_TO` says where the rest go besides, and `ALERT_BLOCKED_TO` where the players-blocked ones go (unset, `ALERT_TO`'s). **Both servers on the box have `ALERT_TO=log` and no `ALERT_BLOCKED_TO`** (`online/selfhost.wrangler.toml`, the beta's env file), so today every alert stays in the log. Reading them:

```bash
ssh -i "$D2_DEPLOY_KEY" "$D2_SERVER_HOST" 'journalctl -u d2s-online --since "1 hour ago" --no-pager | grep -F "\"alert\""'
```

**To send them somewhere** (live's place is the owner's call): `email` sends to the secret `ALERT_EMAIL` (the owner's address, never in a config) by Resend, as the sign-in codes go, as "D2 Survivors alerts" from `sign-in@mail.d2survivors.example`; `webhook` POSTs Discord's `{ content }` to the secret `ALERT_WEBHOOK` (a private channel's webhook: anyone holding the URL can post there). Either is a line or two in the server's env file (`ALERT_BLOCKED_TO=email` and `ALERT_EMAIL=...`) and a restart. One email a check, plain, with what players see and nothing secret (no address of the box, no key, no link):

```
Subject: [d2s staging] Players blocked: Run starts refused

Players are blocked on the beta (staging).

Run starts refused
Players see: they can't start an online run: the game tells them to reload, and reloading doesn't help.
The server: run starts refused in the last 15 min: 7, for a build or game data the server holds no simulation for (alert at 3).
Since 2026-11-13 18:40 UTC.

While it lasts you get a reminder every few hours, and an email when it clears.
```

A reminder says `Run starts refused, still (6 h)` with the server's measure now; the clear, `Subject: [d2s staging] Cleared: Run starts refused`, says `Run starts refused: cleared after 50 min.` and what the server measures now.

**Proving it reaches the owner, with no incident:**

```bash
npm run online:mod -- alerts test-email --reason "after the env file changed"
```

sends one `[d2s staging] Test: alerts reach you` through the server's players-blocked path at once; the answer says where it went and by which sender, or why not. `alerts` shows it under `test`. Logged `alerts-test`; staging's alone (live answers `staging_only`).

## Runbooks

Each in a terminal with `.env.deploy` loaded (the main checkout's, from a worktree too); `ssh` lines need `D2_DEPLOY_KEY` and `D2_SERVER_HOST` (the box; `D2_REPLAY_HOST` where unset) from it. **Live's are the owner's word**, as any change there.

```bash
set -a && . "$(git rev-parse --path-format=absolute --git-common-dir)/../.env.deploy" && set +a
```

### Rolling back the Worker

The server on the box, since 25 Nov; the heading keeps its old name for the links to it. When an update broke something: `errors` firing right after it, or the smoke failing. `update-live.sh` rolls back on its own where its own checks fail; afterwards, by hand, the image before is kept as `d2s-online:rollback` ([selfhost.md](selfhost.md#deploys-after-the-switch)):

1. **Back** to it (a minute or two of slowness while every object reloads). Where the update changed the env file (`--min-build`), put its line back as it was before the restart, as `update-live.sh`'s own rollback does:
   ```bash
   ssh -i "$D2_DEPLOY_KEY" "$D2_SERVER_HOST" 'docker tag d2s-online:rollback d2s-online:current && systemctl restart d2s-online'
   ```
2. **Check** it answers and the alerts clear:
   ```bash
   curl -s https://api.d2survivors.example/health
   ```
   ```bash
   npm run online:mod -- alerts check --env live --reason "after the rollback"
   ```
3. **D1's migrations don't roll back:** each is written to be safe under the server before it, so the old server runs on the new tables. Data a bad version wrote wrong is [Restoring D1](#restoring-d1)'s.
   **The boards' running counts (migrations 0049 and 0051) hold under any Worker:** SQLite's triggers keep them as rows change, whoever writes them. One act of a server from before them breaks that: its board reset's undo (`online-mod board-reset --undo`) puts runs back with `INSERT OR REPLACE`, which deletes the row it replaces without firing the delete trigger, so `/v1/lb/stats` counts those runs twice. Under a rolled-back server, undo no reset; if one was, `node tools/board-stats-check.ts <a copy of D1>` names the drifted table, and the counts are refilled by dropping and applying 0049 again in a hold.
   **The saves in pieces are the exception (HOR-7752).** A save past 1.9 MB is kept in pieces (`pieces.ts`), its column holding the marker `#pieces:<n>`, and a Worker from before pieces can't read it: its `loaded()` parses the marker and answers 500 to every call of that account and mode, and its archive writes the marker into R2 as a run's start save. Live opened with pieces, so it has no server before them to roll back to. Every later release keeps the read side (`readText`): a change that drops it can't ship while any save is in pieces.
   **Batches held in memory are the other (HOR-8536).** Since it, a run's batches, items, events and act seeds are written to `run_log`, which a Worker from before can't read: its replays, proofs and exports would find runs with no batches and could refuse honest ones. Never roll back past it straight away:
   1. The switch first: `HOLD_BATCHES=0` in the server's env file ([selfhost.md](selfhost.md#the-boxs-env-file)). Each batch goes to the old tables as it comes again, and every call and alarm of an account object writes what its open run_log row keeps whole, then its run_log back into the old tables, 50 rows at a time (`runs.ts` `unpackLog`), the alarm coming each minute while any is left.
   2. Unpack every object: one is unpacked only as it's called (its player, a replay's job, the hourly sweeps), and **an object never called keeps its run_log, its runs' item claims, events and act seeds among them, which the old Worker can't see** (a later place's gear origins, a refusal's items, a proof). So before rolling back, every object that holds run_log rows must be called: a sweep over the accounts that played since HOR-8536 shipped (D1's `log_sweeps` and `board_runs` name them; `online:mod -- republish` calls an account's objects), until each answers with none left. The replays waiting ask theirs on their own.
   3. Then roll back as above. Rolled forward again, run_log is simply empty.

   **Save actions in the open row (HOR-8536's second update, 15c724cf0).** Since it, a save action during a run is kept in the run's open run_log row (`actions`, `actionItems`). The Worker before it (b83bf3cd6) neither reads nor carries them: its flush and end rewrite the row without them, and its replays play the run without its town visits, so an honest run would be refused. Roll back from it to b83bf3cd6 the same way: the switch off and every object unpacked on 15c724cf0 first (its `unpackLog` copies the actions into `run_actions`), then the rollback.
   **The seeds' mark in the save's row (HOR-8536, 24 Nov).** Since it, a save action keeps the seeds handed out in the save's row (`seed_mark`) and leaves the seeds table's mark behind. A Worker before it reads the table alone, so after a rollback an object could hand out again seeds it gave since (never an item id twice: an id carries its millisecond too). Harmless for proofs (each action's seed is kept with it); to rule it out, `UPDATE seeds SET next = MAX(next, (SELECT seed_mark FROM save))` is what each object would need, which no tool does: roll back only for a fault worse than that.
   **Run_log's claims by item id (HOR-9265) roll back as they are.** Since it, each account object keeps run_log's item claims by id (`log_items`), the runs not indexed yet (`log_items_due`) and two triggers on run_log that keep both (`logItems.ts`), which go with an object's dump (`selfhostMove.ts`). The triggers are the object's database's, so a Worker from before, which reads run_log whole as it did, keeps them right as it writes and deletes rows; rolled forward again, nothing is to do.
4. **Fix forward:** revert the change, then `tools/selfhost/update-live.sh` (the beta's server first, `box-beta.sh update`).

### Restoring D1

When D1's data is wrong: a migration's data step, a moderation action across many accounts, a sweep that took too much. Not for a schema change alone (above). D1 is one SQLite file on the box; its copy is in the nightly backup, one night on the box and seven on R2 ([selfhost.md](selfhost.md#backups)). Restoring it is restoring the server's state from a night's archive, every account object with it: play since that backup is lost. Shut online play first (`shut-line`, then `shut`, [Shutting online play](#shutting-online-play)). Until 19 Dec 2026 Cloudflare's D1 had Time Travel; the box has no such thing.

**What D1 holds:** the directory (accounts, identities, sessions, codes), the boards' rows, the moderation log, the replays waiting, the dials, the shut switch and the alerts. The saves, runs and replays' verdicts are the account objects'; one account's save goes back alone ([below](#restoring-an-accounts-save)).

### Restoring an account's save

When a bug or a bad deploy damaged saves (HOR-7725): each account object keeps a backup of each mode's save as it stood at the first call of each day it played, the last 7 such days ([online.md](../docs/reference/online.md#what-it-keeps)), and the save as it stood before each migration (HOR-7765), listed as `before-v<version>` and put back the same way with `--from before-v<version>` (it migrates again on the next load, so put it back once the migration is fixed). The nightly backup of the box ([above](#restoring-d1)) holds them too, but takes every account back with it.

1. **Which days there are:**
   ```bash
   npm run online:mod -- backups <account> --env live
   ```
2. **What a day's backup would change** (a dry run: nothing changes): gold and items now and in the backup, the heroes, the parts of the save that differ.
   ```bash
   npm run online:mod -- restore-save <account> <softcore|hardcore> --from <YYYY-MM-DD> --env live --reason "<ticket>: <what broke>"
   ```
   Everything the player did since that day's first call goes with it: pick the latest day from before the damage.
3. **Put it back** (refused while a run is open: ask again once it's over). The player's page loads the save again at its next move.
   ```bash
   npm run online:mod -- restore-save <account> <softcore|hardcore> --from <YYYY-MM-DD> --apply --env live --reason "<ticket>: <what broke>"
   ```
   Logged as `restore-save`. The account's runs, proofs and board rows are left as they are; `republish <account>` writes its rows again if they read wrong.

**One hero alone** (the owner's 28 Nov): where a bug damaged one hero, `restore-hero` puts her back from a backup and leaves the rest of the save as it stands: every other hero, the gold, the shared tabs, the essences ([online.md](../docs/reference/online.md#repairs-with-no-deploy)). Its dry run prints her level, tier, gear and items now and in the backup, the items she'd lose (found since) and get back, and what refuses it:

```bash
npm run online:mod -- restore-hero <account> <softcore|hardcore> --hero <class> --from <YYYY-MM-DD> --env live --reason "<ticket>: <what broke>"
```

An item of hers that's elsewhere in the save now (moved to a shared tab, sold to Charsi) is never put back twice: the restore is refused until it's run with `--leave-elsewhere`, which leaves it where it is. Refused while a run is open, for a class the tail rule locks, and for a Hardcore class that died since the backup. With `--apply`, logged as `restore-hero`, and the save as it stood is kept as `before-restore-<ms>` (the answer's `undo`): `restore-hero ... --from before-restore-<ms>` (or `restore-save`) undoes it.

### The old service's 410: never used

The old leaderboard service on the VPS was to answer every run `410 gone` on the day online opened (`LB_GONE=1`, HOR-7540). The switch was never turned on; the owner retired the service on 19 Dec 2026 and its units, data and code are gone ([leaderboard.md](leaderboard.md)).

### Replays backed up

When `queue-jobs`, `queue-oldest`, `checking`, `place-waiting` or `queue-stuck` fire: players' clears stand "being checked" for hours. `queue-stuck` with `box-down` is [The replay server down](#the-replay-server-down).

1. **Look:**
   ```bash
   npm run online:mod -- replays --env live
   ```
   ```bash
   npm run online:mod -- flagged --env live --days 1
   ```
   `replays` has the jobs waiting, how many are placing runs, found lost by the sweep, parked in D1 for a pull (`parked`, HOR-8473), the oldest's minutes, and players' apps' leases (`players`). `flagged` lists `replay-error`: a job that errored on every try; and `speed`, a run the clock ended (HOR-8171), a flag to read, never a hiding.
2. **Which it is:**
   - **The replay box down** (`box-down`, or the log has `"passed":["url down"]`): [The replay server down](#the-replay-server-down).
   - **Jobs erroring** (`replay-error` in `flagged`, `"judged":"error"` in the log): a bug, not a backlog. If it began with an update, [roll back](#rolling-back-the-worker); once fixed, each account's errored jobs asked for again, and a placing run held meanwhile settled once it's looked at:
     ```bash
     npm run online:mod -- replay-again <account> --env live --reason "fixed in <commit>"
     ```
     ```bash
     npm run online:mod -- settle-run <run> --env live --reason "looked at: honest"
     ```
   - **More than the places play** (launch week): placing runs already go first; turn the samples down so the backlog drains, each at once and logged, and back to `default` after:
     ```bash
     npm run online:mod -- replays sample-new 0.003 --env live --reason "backlog"
     ```
     ```bash
     npm run online:mod -- replays hero-acts 5 --env live --reason "backlog"
     ```
   - **The queue stuck** (jobs waiting, none judged, the box idle): a restart of the server loses the queue's messages in flight, and the first five-minute check after it parks those jobs for the box's pull (`shelveLostAtBoot`); the hourly sweep sends a lost job again (`resent` counts them). The server's log says what the consumer did:
     ```bash
     ssh -i "$D2_DEPLOY_KEY" "$D2_SERVER_HOST" 'journalctl -u d2s-online --since "30 min ago" --no-pager | grep -F replay | tail -40'
     ```
3. The alerts clear by themselves at the next check after the backlog drains.

### Old builds' jobs retired at a release

After a release that changes the game data (every one so far), players' apps lease none of the builds before's jobs; the box and the owner's PC alone could play them. Once the release is open and the server is calm (the box's places replaying, no alert firing), from the owner's terminal, retire those that no longer matter ([online.md](../docs/reference/online.md#old-builds-jobs-retired-at-a-release): what's kept and why, and what a retired run looks like).

1. **The dry run** (changes nothing, no "live" typed): the builds before the release, the accounts in the `--keep` file (one id a line) kept whole.
   ```bash
   npm run online:mod -- retire-old-jobs --builds 20261120.1,20261122.1,20261124.1,20261125.1 --keep <file of accounts> --env live --reason "the release of <date>: old builds' jobs no app can lease"
   ```
   Read its counts: kept by each rule, by build, kind and reason, the account objects it would ask, a sample of what goes. It's D1's view, the most that would go.
2. **Applied**, the same with `--apply` (and `--limit 200` for a first slice, if you like): "live" typed once, then one account object about every 1.5 s, each line its count. It stops by itself where `/health` takes past 2 s or fails, where a call takes past 10 s, or where one isn't answered in 30 s (never sent again: it names the account). The same command goes on from where it stopped (its state in `~/.d2s/retire-old-jobs/live-<builds>.json`).
3. **Counted:** `npm run online:mod -- log --env live` shows a `retire-jobs` line an object; `replays --env live`'s waiting jobs drop by the retired.
4. **The way back**, one account or every one retired since a time, paced the same:
   ```bash
   npm run online:mod -- unretire --builds 20261125.1 --account <account> --env live --reason "..."
   ```
   ```bash
   npm run online:mod -- unretire --builds 20261120.1,20261122.1,20261124.1,20261125.1 --since 2026-11-28 --env live --reason "..."
   ```
   A single run: `replay-run <run>` asks a retired run again whole.

### A save missing

When `save-missing` fires: an account object held no save for a mode whose backups R2 holds (HOR-9413, [online.md](../docs/reference/online.md#the-online-save)). Its storage came back missing or partly restored; the server refuses that player's every call that would read the save (503, shown as the server unreached) rather than start them from nothing, and nothing was written. One account is a lost object; several at once is the box's state come back partly restored: stop and look before anyone plays on (the box's state and its nightly backup, [selfhost.md](selfhost.md)). Its line names the accounts and modes. To put one back:

1. The days there are, and what the latest would put back (step 1 and 2 of [Restoring an account's save](#restoring-an-accounts-save)): the dry run shows the save as now empty.
2. `restore-save <account> <mode> --from <latest day> --apply --reason "HOR-9413: save missing"`. The player plays on from it at their next load; what they did since that backup's day is lost.

On the beta, COPY MY LIVE SAVE ([beta-app.md](beta-app.md#one-sign-in-and-copy-my-live-save)) answers 503 where either side lost its save: live's read (`?copy=1`) for an account whose live object lost it, or the beta server's `/beta-copy` for one whose beta object did. The player sees the copy fail, and nothing is copied either way. Put the lost one back as above, on that server (for the beta's, `online:mod` with `--base` set to its API), and the copy works again.

### Runs from an outside script

When `outside-script` fires: the server noted a run whose page looked driven by a script (HOR-8849, [online.md](../docs/reference/online.md#saves-from-an-outside-script)). A note, never proof, and nothing was done to the account. Read who and why:

```bash
npm run online:mod -- unpressed --env live --since 1h
```

Then look at the account's runs beside the evidence that counts (its replays, `flagged`, `run <run>`). Deciding what happens to it is a person's call.

### Many runs refused at once

When `refusals` fires: the replays refused several runs, or several players, within the hour. Honest players refused in bulk usually means the replays are wrong (HOR-7718, 11 Nov: the replay box played the day before's simulation, refused honest Terror runs for an hour and hid their accounts). Who decides, and the whole flow: [the moderation runbook](../docs/runbooks/moderation.md).

1. **Look:**
   ```bash
   npm run online:mod -- flagged --env live --days 1
   ```
   The `refused` lines say where each replay parted. Every run refused at the same early batch ("act 2: the world's checksum differs from batch 2's"), across players, is the replay's fault, not theirs.
2. **Is the replay box on the right simulation?** `node tools/replay/bundle.ts check live --id <build>` (staging: `check staging`) says what the server hands it; it fails where the box would play anything else.
3. **What's held already:** while this alert's condition holds (or a replay erred on every try in the hour), a refusal hides no account and marks no ban wave: it waits for you, logged `held` (HOR-7725). The refusals before it, which didn't reach the condition yet, did hide their accounts.
   ```bash
   npm run online:mod -- held --env live
   ```
   Each, once you've looked: a cheater's punished as any refusal, or an honest player's left alone (the run stays refused; `replay-run` replays it again once the replay is fixed):
   ```bash
   npm run online:mod -- apply-held-run <run> --env live --reason "looked at: cheated"
   ```
   ```bash
   npm run online:mod -- drop-held-run <run> --env live --reason "the replay was wrong: <ticket>"
   ```
4. **Hold the bans:** apply no ban wave (`waves --apply`) until it's understood. Once the replay is fixed, the accounts refused before the hold are unhidden by hand (`unhide-account`, with the ticket in the reason), and their runs replayed again: by the hourly cron itself once the fix's simulation is put (HOR-7979), or at once by `replay-run`.

### Players' apps stopped by our fault (HOR-8498)

A record of a repair, on 23 Nov, once HOR-8498's fix was live. The night before, two apps asking at once each wrote a first lease of one job, the second asked ticks the server never kept, and `settle` counted that app's honest checksums against it (`apart`): its jobs went to the box and honest apps were stopped as `player-apart` ([online.md](../docs/reference/online.md#players-replays)). The apps were un-stopped with a `player-unstop` row each in the moderation log, and every app's `apart` from it was set back to 0. It ran against Cloudflare's D1, gone since 19 Dec 2026.

### Players' apps counted apart for agreeing (HOR-8533)

Jobs went to the box as "a held-back checksum not the run's" with both their apps counted `apart`, each pair naming one checksum at a held-back batch, the same as each other's and not the run's ([online.md](../docs/reference/online.md#players-replays)). Once the Worker with HOR-8533's fix was live, on the owner's word, those apps' `apart` went back to 0; the runs were a moderator's to look at beside the box's verdict (`npm run online:mod -- run <run> --env live`).

### Players' apps on other builds (replay kits)

Players' apps replay runs of other builds than their own with that build's replay kit, fetched from the Worker ([online.md](../docs/reference/online.md#players-replays), `playerKits.ts`; the owner's 23 Nov: 35,000 of the 43,400 jobs waiting were 20261120.1's, which no app could take). It ships with a live release ([live-release.md](live-release.md)): three parts ride `deploy/live-release.sh` (the kits since HOR-9290), and the backfill was run by hand after its RESULT line, on the owner's word. Nothing breaks if it stops between two: an app that doesn't fetch kits is leased its own build's runs alone, and so is every app till a kit is put. No new dial: `player-replays` turns players' apps on, and the kits served are the switch (step 3). Played on staging on 24 Nov: the three kits below were put with `kitPut.ts put staging`, and a signed-in, admitted account fetched each with its SHA-256 and size matching and asked a lease with `kits`.

1. **The server and migration 0030** (24 Nov): `player_askers.kits`, one `ALTER TABLE ... ADD COLUMN`, read by this server alone; apps that don't say `kits` on their lease asks are leased their own build's runs exactly as before, a kit served or not, and none is drawn as the second app of another build's job (`online/test/playerReplays.test.ts`, "other builds' runs").
2. **The installers whose apps fetch kits: gate 6** (`deploy/downloads.sh`; `desktop/replays.ts`, `replayKits.ts`). Its apps say `kits` on their lease asks. Till step 3 they find no kit served and take their own build's runs alone, as today's do.
3. **The kits: `deploy/live-release.sh` gate 7, every release** (HOR-9290). It was a hand step after the RESULT line, and after 4 Dec nobody ran it: on 9 Dec live served kits up to 20261203.1 alone, 20261204.1 to 20261207.1 had none, about 19,000 jobs waited where no app could take them, and leases fell from about 300 to about 40; the owner put the five by hand at 10:40 CET. Now gate 7 (and its `--from 7`) runs `node tools/replay/liveKits.ts put-missing live`: it asks live which kits it serves (`GET /v1/admin/kits`, read-only) and which builds went out (the `build/<id>` tags origin has, from 20261120.1 on: this release's own among them, its tag pushed at gate 6 or in the hold), and puts each kit missing (`kitPut.ts put live --build <id> --root <its worktree>`), under the release's heavy-lock place. Each kit is made from its build's own checkout, the detached worktree `/path/to/worktrees/b-<id, . as ->-kits` (`b-20261204-1-kits`), made from `build/<id>` where it's missing and the main checkout's `node_modules` linked into it; a folder there at another commit stops it, naming the checkout to fix. A kit that fails doesn't stop the others. Then live is asked again, and gate 7 stops (before the baseline, the website and the pushes) while any build still lacks its kit: fix what it says, then `--from 7`, which puts only the kits still missing. The release's dry run lists the kits it would put. A rehearsal puts none. About 15 s a kit. `node tools/replay/liveKits.ts missing live` lists the builds lacking one (read-only).

   **By hand,** where gate 7 can't (from the owner's terminal: `kitPut.ts` and `put-missing live` refuse without one), at the root of a checkout with this change, with `.env.deploy` where `deployEnv` finds it:
   ```bash
   tools/heavy-lock.sh acquire kits && node tools/replay/liveKits.ts put-missing live --dry-run && node tools/replay/liveKits.ts put-missing live; tools/heavy-lock.sh release kits
   ```
   One build alone, `--dry-run` first, which makes the kit and prints its SHA-256: `node tools/replay/kitPut.ts put live --build <id> --root /path/to/worktrees/b-<id, . as ->-kits [--dry-run]`, under the heavy lock. The first three were put from `b-<date>-kits` folders (no `-1`) on 24 Nov. The dry runs on 24 Nov, from those three folders. A kit's bytes name its checkout's folder in their source comments (HOR-8581), so the same folder packs to the same SHA-256, and another folder to another with the same code:
   - **20261120.1**: `c37f82e55e7b9fa1`, 9.1 MB. It predates the kit, so its kit is its own replay with the player's hooks put in (`kitHooks.ts`). On 23 Nov it gave the box's verdict on 22 kept jobs (220.8 replayed minutes: campaign runs with level-up cards and pauses, Terror runs, and refused ones) ([replay.md](../docs/reference/replay.md#the-players-replays)).
   - **20261122.1**: `40b43e1c1ee02ffe`, 9.1 MB. It carries the kit, so its kit is made by its own kit worker and loader. Its 412 modules are the same code as the `replay-kit` its apps ship with: they differ only in the checkout folder their source comments name.
   - **20261124.1**: `445f09447a8feabf`, 9.7 MB, made the same way.

   Each put ends `ok: live's server serves build <id>'s kit`, or fails and stops the loop. `check live --build <id> --root <it>` asks the server again whether it serves exactly that kit (read-only). Leases name a kit within 5 minutes of its put (`KITS_CACHE_MS`).
4. **The backfill (24 Nov), by hand after the kits:** the jobs parked before migration 0026 recorded no build or data (`replay_waiting`), so no lease matched them; each was given 20261120.1 and its data, and its kind from `run_facts`, in slices of 1,000 five seconds apart (D1 was refusing 2.5-3% of calls as overloaded then). A job whose own data was another is corrected by the first lease that meets it (`playerReplays.ts`). It ran against Cloudflare's D1, gone since 19 Dec 2026.
5. **Watch:** `npm run online:mod -- replays --env live`'s `players` (leases out, proven today, left to the box and why), and the backlog of 20261120.1 shrinking. A kit that fails to load on an app gives its lease up (`a lease given up` among the box's whys), and that app asks for its own build's runs alone for an hour. To stop the kits: delete `kits/<build>.json` from `d2s-online-runs-live` (the manifest; leases stop naming it within 5 minutes), or set the `player-replays` dial to 0 for everything.

**What it costs** (against HOR-8536's cuts), per 1,000 old-build jobs proven by two apps:
- **Account objects:** about 2,100 requests, one `playerJob` read per lease (2,000), plus about 60 for rows the backfill guessed wrong. They write no object rows. The verdicts' settles are the ones the box would have made. That's a few cents at $0.15 a million.
- **D1:** about 30 rows written a job (its `player_jobs` row, two leases, the draw, the waiting row's mark, two reports, each with its indexes), so about 30,000. The 60 corrections add about 300. A lease reads one index-bounded query per build it may take for the waiting jobs (twice where Terror's are none), the drawable jobs and the apps asking, so 3 builds with kits read about 3 times the rows of one. That's a few hundred rows a lease and well under a million per 1,000 jobs: inside the plan.
- **`player_askers`:** HOR-8536's trim is kept. The row is written again only where the network, build, data or `kits` changed, or it's `ASKER_STALE_MS` old.
- **R2:** a kit is about 9 MB, fetched once per app per build and kept (the last two). About 500 apps and 3 kits make 1,500 reads at most, with free egress. Each isolate lists `kits/` and reads its manifests once in 5 minutes.
- Each job a player's app proves is a replay the box doesn't play.

### The replay server down

When `box-down` fires, or the server's log says `"passed":["url down"]`, with `queue-stuck`, `queue-oldest` or `checking` after. Nothing is lost: jobs wait in the server's queue and D1, the hourly sweep sends a lost one again, the owner's PC takes what it can while it's on, and placing runs show "being checked".

- **Live's replay box** (`d2s-replay` on the AX42, [Replays on their own box](#replays-on-their-own-box)). Look, then restart:
  ```bash
  ssh -i "$D2_DEPLOY_KEY" "$D2_REPLAY_HOST" 'systemctl status d2s-replay --no-pager; journalctl -u d2s-replay -n 30 --no-pager; docker stats d2s-replay --no-stream; free -m'
  ```
  ```bash
  ssh -i "$D2_DEPLOY_KEY" "$D2_REPLAY_HOST" 'systemctl restart d2s-replay && sleep 5 && curl -s 127.0.0.1:8791/health'
  ```
  A bad image: the one before, by its commit's tag (`docker images d2s-replay` lists them):
  ```bash
  ssh -i "$D2_DEPLOY_KEY" "$D2_REPLAY_HOST" 'docker tag d2s-replay:<commit before> d2s-replay:current && systemctl restart d2s-replay'
  ```
- **The beta's** (`d2s-replay-beta`, `127.0.0.1:8793`): the same commands with its unit's name and port.

### Run starts refused

When `starts-refused` fires: players' run starts are refused 426 `build_old` with `why: 'no_simulation'`: the server holds no simulation for their page's build, or no sim pack for its game data, and the game's "reload" can't get past it (13 Nov: /next/ went up with live's old game data, HOR-7857, and every hosted-files player looped). What a fresh player's page serves now, and whether a run on its game data would start:

```bash
node tools/replay/bundle.ts page-served https://d2survivors.example/next/ --ask staging
```

A page on game data the server has no pack for: put the pack from the checkout whose `public/d2` the page plays (`node tools/replay/bundle.ts put staging --pack-only`), or put the beta back on its own `d2/` with its next update ([beta-app.md](beta-app.md#updating-it)). A build with no simulation: `node tools/replay/bundle.ts put staging --build-only` from its checkout ([A release, and runs under way](#a-release-and-runs-under-way)). Each takes effect within 10 minutes (the refusal keeps what it found that long).

### The cap's queue

When `door` fires: players wait at the door, the cap reached (or the gate not answering, which the log says). How many, then a higher cap at once (the owner's call: it's the bill):

```bash
npm run online:mod -- players --env live
```

```bash
npm run online:mod -- players-most 6000 --env live --reason "opening rush"
```

### The check gone quiet

The five-minute check isn't running: `npm run online:mod -- alerts --env live` says when it last ran. Nothing alerts on it since the watcher went (19 Dec 2026). On the box, `serve.mjs` fires the crons on their minute ([selfhost.md](selfhost.md#what-runs-where)); the server's log says why a check failed:

```bash
ssh -i "$D2_DEPLOY_KEY" "$D2_SERVER_HOST" 'journalctl -u d2s-online --since "1 hour ago" --no-pager | grep -F "[alerts]"'
```

## What it costs

The server costs nothing on Cloudflare beyond R2: the two environments' buckets (runs' logs till they're proven, the tables, the simulations, the kits, the saves' daily backups) and their operations, with free egress. The box's own cost: [selfhost.md](selfhost.md#what-it-costs). Replays cost nothing beyond the box: the box, the owner's PC and players' apps play them. Until 19 Dec 2026 Cloudflare also billed Workers Paid, D1, Queues and, until 21 Nov, Containers, which took the overflow at about $150 a month at most (HOR-7467, [replay.md](../docs/reference/replay.md#what-replays-cost)).
