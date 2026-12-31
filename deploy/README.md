# Deploying to the VPS

> **Fork note (unused upstream doc):** This fork does not use upstream's VPS/Electron scripts, `.env.deploy`, or `api.d2s.smurfiez.com`. For live fork deploys (Cloudflare Pages + `https://d2s-api.smurfiez.com`), use [tools/browser/README.md](../tools/browser/README.md), [.opencode/skills/game-update/SKILL.md](../.opencode/skills/game-update/SKILL.md), and `../d2-private-server/AGENTS.md`.

The VPS serves the website, the desktop app's downloads and its update feed, and a few small services. The online server has a box of its own ([selfhost.md](selfhost.md)). To find the page for what you're doing, start at [the runbooks](../docs/runbooks/README.md).

This is a non-commercial fan project, and it comes down on request ([LEGAL.md](../LEGAL.md)).

<!-- covers:
  deploy/*.sh
  deploy/announce.ts
  deploy/feeds.ts
  deploy/stats.py
  deploy/Caddyfile.d2survivors
  .env.deploy.example
  tools/webp.ts
-->

## One-time setup

You need a VPS running Linux with Caddy 2.8 or later, a user the scripts can log in as by SSH key, and a domain. The scripts expect the folder `/home/deploy/<your domain>/`. Set your domain first with `node tools/project.ts set domain=<your domain>` ([Settings and secrets](../docs/setup/README.md)).

1. **DNS.** An `A` record for `@` to the VPS's address, and a `CNAME` for `www` to the domain.
2. **Local settings.** Copy `.env.deploy.example` to `.env.deploy` (git-ignored) and fill in `D2_DEPLOY_HOST`, `D2_DEPLOY_KEY` and `D2_DEPLOY_DIR`, which must end in `d2s.smurfiez.com/dist` (your domain). Optional: `D2_DISCORD_WEBHOOK` posts each release to Discord (`deploy/announce.ts`). `D2_CF_ZONE` and `D2_CF_TOKEN` let the scripts purge Cloudflare's cache.
3. **Turn the site on:**
   ```bash
   deploy/enable-site.sh --check
   deploy/enable-site.sh
   ```
   `--check` validates the block against a throwaway copy of the Caddyfile and touches nothing. The second command backs up `/etc/caddy/Caddyfile`, appends the block in `Caddyfile.d2survivors` and validates the result. It reloads Caddy only if that passes, and otherwise puts the backup back. Caddy gets the HTTPS certificate once DNS points at the VPS.
4. **Put a build up.** Make the folder on the VPS (`mkdir -p /home/deploy/d2s.smurfiez.com`, owned by the login user). Then run `deploy/downloads.sh` for the installers and `deploy/site.sh` for the website (below).
   - It needs every installer in `release/`: `npm run desktop:dist` (on a Mac, signed and notarized), `npm run desktop:dist:win` and `npm run desktop:dist:linux`. It refuses a Mac app that isn't notarized.
   - Each build goes into `releases/<build>/` there, and `dist` is a link to the live one.
   - The scripts allow for an empty server, but nobody has run this first upload since the project was cleaned for sharing. Use `--dry-run` first and read it.

## The commands

Every live command runs from a terminal, one at a time, and the operator decides when. Most take `--dry-run`: use it first.

**A release:**

- `deploy/live-release.sh --skip-server` is a whole release of the desktop app: checks, builds, upload and what comes after ([live-release.md](live-release.md)). The online server is updated by `tools/selfhost/update-live.sh`.
- `deploy/downloads.sh` is its upload step, and works alone. It checks the installers in `release/` (`deploy/feeds.ts`), plays the smoke gate, puts the build's simulation in live's buckets when `ONLINE_OPEN` is on, uploads, swaps the new release in, checks it as players get it, and posts to Discord. `--notes <file.md>` posts your own patch notes. `--stage` uploads without going live and `--swap` goes live later, for [the short hold](live-release.md#the-short-hold). More: [release.md](../docs/release.md#desktop-only-releases-after-the-20-nov-takedown).
- `deploy/rollback.sh [build]` puts an earlier release back. `--list` shows the releases kept.
- `deploy/site.sh` builds, checks and uploads the plain website ([site.md](site.md)).

**The server's files:**

- `deploy/update-site.sh <rev>` swaps Caddy's block after you change `deploy/Caddyfile.d2survivors`. Run it before you commit the change. `<rev>` is the commit whose block is live now (default `HEAD`). It swaps that block only if it's there exactly once, validates, reloads, and puts the backup back on a failure. "Appears 0 times" means that the live block matches no commit you named: find the one that does, or make the live block match by hand.
- `deploy/release-remote.sh` is the half of these scripts that runs on the VPS.
- `deploy/stats.sh [days]` counts visitors, game loads, downloads and update checks from Caddy's log (default 7 days; `deploy/stats.py` runs on the VPS).
- `deploy/migrate-releases.sh` moves a very old install (before HOR-512, a plain `dist/` folder) to the releases layout, once.

**When something is wrong:** `deploy/takedown.sh` puts a one-page notice in place of everything ([docs/takedown.md](../docs/takedown.md)).

**The browser game,** which the original project stopped serving in November 2026:

- `deploy/deploy.sh` builds it, plays the smoke gate and puts it live. `deploy/deploy.sh --preview` puts the current branch at `/next/`. Caddy's block answers these pages with 404 today.
- It refuses when `public/d2` is older than the build reads (`tools/extract-check.ts`), when a written wiki page is stale (`tools/wiki/stale.ts`), and when Caddy lacks the rule that keeps `/play/` and `build.json` out of caches.
- **It uploads no Diablo II files:** they come out of the build after the smoke gate ([release.md](../docs/release.md#the-hosted-files-switch)). Never host them for players.
- The build gives every `d2/` file an address with its folder's hash, and loads lossless WebP twins where every PNG in a folder has one. The extraction writes the twins when `cwebp` is installed. `node tools/webp.ts` writes missing ones, and `--verify` checks them.

**The online server** never goes through these: `tools/selfhost/update-live.sh` for live ([selfhost.md](selfhost.md#deploys-after-the-switch)), `tools/selfhost/box-beta.sh` for the beta ([beta-app.md](beta-app.md)).

### Only through Cloudflare (HOR-9409)

Optional. With this on, the VPS answers only calls that came through Cloudflare, so nobody can go round it by calling the VPS's address. Every connection must show Cloudflare's client certificate (Authenticated Origin Pulls). The switch is a file, `/etc/caddy/d2survivors-aop.caddy`, that only `deploy/site-aop.sh` puts there. Caddy's block imports it, and without it nothing changes.

**What it needs** (`deploy/site-aop.sh check` reads all but the dashboard, and changes nothing):

- Caddy 2.8 or later on the VPS, and the live block with the import line.
- Cloudflare's Authenticated Origin Pulls CA at `/etc/caddy/cloudflare-aop.pem` on the VPS, readable by Caddy's user.
- In Cloudflare's dashboard: the domain proxied (orange cloud), SSL/TLS **Full (strict)**, and **zone-level** Authenticated Origin Pulls on. If it's on for one hostname only, the site is refused: `on` notices and undoes itself.
- Every probe answering through Cloudflare (`PROBES` in the script): the pages, the three update feeds, one byte of each installer, the beta's feed, REPORT and a run's preview. An answer from Cloudflare's cache doesn't count.

**Turning it on:**

1. `deploy/update-site.sh <rev>` if the live block lacks the import line. Then `deploy/site-aop.sh check`.
2. `deploy/site-aop.sh on`. First it sets a timer on the VPS that undoes the change after 15 minutes. Then it turns the switch on and runs every probe, for 7 minutes at most. If all is well, it confirms and stops the timer. On any failure, or Ctrl-C, it undoes its own change. If your terminal dies, the timer does it.
3. `deploy/site-aop.sh status` the day after: `on`, with no revert waiting. After a reboot in the middle, `check` warns of an `armed` state, and `off` clears it.

**Turning it off:** `deploy/site-aop.sh off`. If the site is down and the script can't reach the VPS, run this there: `rm /etc/caddy/d2survivors-aop.caddy && echo off > /etc/caddy/d2survivors-aop.state && systemctl reload caddy`. Then run `off` later, to stop any timer left. **Never turn Authenticated Origin Pulls off for the zone** to bring the site back: the online server's API needs it.

`tests/siteAop.test.ts` runs the VPS's half with stand-ins for Caddy, systemd and Cloudflare. The real ones aren't tested.

### Downloads from Cloudflare's cache (HOR-9409)

Files with a version in their name under `/download/` say they can be cached for 30 days. The feeds (`*.yml`), the four fixed names and the beta's folder don't, and errors say `no-store`.

Cloudflare caches `.exe`, `.dmg` and `.zip` by itself, but not `.AppImage` or `.blockmap`. For those, add one Cache Rule in the dashboard (Caching, Cache Rules): URI path starts with `/download/D2-Survivors-2`, eligible for cache, edge TTL "use the origin's Cache-Control". To undo it, turn the rule off.

- **Never replace a versioned file under the same name.** The app checks each file against the feed's SHA-512, so caches holding the old file would fail every update for up to 30 days. A fix is a new version. If it happened anyway: put the right file back, purge its address, and publish a new version.
- **Differential updates** ask for several ranges at once. How Cloudflare's cache answers that wasn't checked. When the answer isn't what the app asked for, it downloads the whole file.

## The small services

| Service | What it does | Set it up |
|---|---|---|
| `d2s-report` | REPORT's endpoint, `POST /api/report` | [report.md](report.md) |
| `d2s-site-preview` | Link previews for `/run/<id>` | [site.md](site.md#run-links) |
| `d2s-ax42-watchdog` | Turns a dead Hetzner dedicated server back on | [watchdog.md](watchdog.md) |

The first leaderboard's service is retired ([leaderboard.md](leaderboard.md)). `deploy/d2s-replay.service`, a replay service on the VPS itself behind `/api/replay/`, was prepared and never installed ([online.md](online.md#replays-on-the-vps)). The replays belong on the server box ([Set up a server](../docs/runbooks/set-up-a-server.md#3-the-replay-service)).

## Taking it down

On a rights holder's request, follow [docs/takedown.md](../docs/takedown.md). To close only online play, follow [Close online play](../docs/runbooks/shut-down.md).

To turn the site off with no notice at all, delete the `d2s.smurfiez.com` and `www.d2s.smurfiez.com` blocks from `/etc/caddy/Caddyfile`, then `systemctl reload caddy`. To remove the files too, delete `/home/deploy/d2s.smurfiez.com`.
