# Every value you have to supply

This repository came out of a private one. Its domain, server addresses, account ids, keys and tokens were taken out and replaced by placeholders. This page lists each one: what it is, what uses it, where it goes, how to get your own, and what the placeholder looks like.

<!-- covers:
  project.json
  tools/project.ts
  .env.deploy.example
  online/src/env.ts
  online/src/alerts.ts
  online/src/s3Bucket.ts
  functions/api/report.ts
  server/report.ts
  server/ax42Watchdog.ts
-->

**You need none of this to play or to work on the game.** Playing offline from your own Diablo II, the type checks and the tests all run with the placeholders in place. You need [the settings](#1-the-settings-projectjson) to publish a build, and the rest only for the part you run.

| You want to | You need |
|---|---|
| Play and change the game on your machine | Nothing here ([Run the game](../start-here/run-the-game.md)) |
| Run the online server on your machine | Four throwaway keys you make yourself ([Run a server](../start-here/run-a-server.md)) |
| Hand the desktop app to a few people | The settings ([the short way](../start-here/make-a-release.md#an-app-to-hand-to-a-friend)). For a Mac build that opens without a warning, Apple's signing too |
| Release it, with updates | That, and a web server for its update feed |
| Host online play | All of [the servers](#2-the-machines-envdeploy), [Cloudflare](#3-cloudflare), [the online server's keys](#4-the-online-servers-keys) and [email](#5-email) |

There are three places a value can live:

- **`project.json`**: names and public ids. Committed. Never a secret.
- **`.env.deploy`**, at the top of the checkout on the machine you deploy from: server addresses and keys. Git ignores it. Copy `.env.deploy.example` to start one.
- **An env file on each server** (`/etc/d2s-….env`, owned by root, mode 600): what that server's process reads.

`tests/noSecrets.test.ts` fails if a key, a public IP address or a private path is ever committed.

## 1. The settings: project.json

The code, the pages, the Caddy files and the tests each carry these values themselves, so nothing loads settings at run time. `tools/project.ts` changes them everywhere at once:

```bash
node tools/project.ts
node tools/project.ts set domain=my-game.org author=ada-example
node tools/project.ts check
```

Alone it lists each setting, how many files hold it and which are still placeholders. `check` exits 1 while one everyone needs is still a placeholder.

| Setting | Placeholder | What it is and what uses it | How to get yours |
|---|---|---|---|
| `domain` | `d2s.smurfiez.com` | The site's name. The game, the desktop app, the servers, the emails and the docs build every address from it: `api.`, `api-staging.`, `replay.`, `replay-pc.` and `mail.` are its subdomains | Buy a domain. Avoid Blizzard's names in it ([LEGAL.md](../../LEGAL.md)) |
| `operatorName`, `operatorCountry` | `Smurfiez`, `Singapore` | Who runs the site and from where, on the legal and privacy pages | Your legal name and country. Read both pages whole: they describe the first operator's hosting, and their law and data-protection authority must become yours |
| `author` | `smurfiez` | The author's public name, in the site's footer, its search data and the app's package | Your handle |
| `githubRepository` | `smurfiez/d2-survivors-web` | Where the code is, in the package files and docs | Your repository's `owner/name` |
| `discordInvite` | `https://discord.gg/QPdAMTSeNu` | The community link in the game, the site and the wiki | Discord: Server Settings, Invites, a link that never expires |
| `tipsPage` | `https://www.reddit.com/r/diablo2survivors/` | The tip link on the site and in the app | A tip page, or remove the link. The game itself must stay free |
| `socialPage`, `authorSite` | `https://www.reddit.com/r/diablo2survivors/`, `https://github.com/smurfiez` | The author's links in the footer and `public/llms.txt` | Yours, or remove them |
| `analyticsScript`, `analyticsSiteId` | `https://analytics.example/script.js`, a zeroed id ending in 7 | The cookieless page counter on the live site (`play/index.html`) | A self-hosted Umami's script address and website id, or remove the script tag |
| `desktopAppId` | `dev.smurf.d2-survivors` | The desktop app's identity (`desktop/electron-builder.json`) | Your domain reversed. Choose once: installed apps are matched by it |
| `macSigningIdentity`, `macTeamId` | `YOUR NAME (TEAMID1234)`, `TEAMID1234` | The Mac app's signature | [Apple's signing](#7-signing-the-mac-app) |
| `linearTeamId`, `linearProjectId`, `linearStateId`, `linearReportLabelId`, `linearBetaLabelId`, `linearAppealLabelId` | Zeroed ids ending in 1 to 6 | Where the online appeals file their issues (the in-game REPORT files in GitHub Issues, through `GITHUB_REPORT_TOKEN`) | [Discord, Linear and the old replay PC](#6-discord-linear-and-the-old-replay-pc) |

- **Commit before you run `set`,** so `git diff` shows exactly what it wrote and `git checkout .` undoes it.
- **It replaces whole values only.** An ordinary word (an author called `sam`, a country) can be set once, but not changed again with the tool: it would stand in ordinary sentences too. Go back to before you set it.
- **The Placeholder column above** is rewritten with the rest, so it shows your values afterwards.
- **What you can do without:** the community, tip, social and author links, the page counter, Apple's signing and Linear. `check` lists them and still passes. Remove the links and the counter's script tag from the pages rather than publish the placeholders.

After a change, run `npx tsc`, `npx vitest run` and `node tools/project.ts check`.

**Before you release a build that updates itself or plays online, `domain` must be yours.** The desktop app asks its update feed and its online server at that address.

**If you rename the app, or move to a new Electron,** tell the online server. It refuses online play to an app it doesn't know: `OUR_AGENT_NAMES` and `OUR_ELECTRON_MAJORS` in `online/src/integrity.ts` must hold your app's name and its Electron's major version ([Copies of the app](../reference/online.md)). `online/test/foreignAgent.test.ts` fails if they don't match. An app that keeps the name "D2 Survivors" shares its install name and its data folder with the original on the same computer.

**The licence holder stays.** `LICENSE.txt`, `LEGAL.md` and the copyright line in `desktop/electron-builder.json` name framara, who wrote the original. Keep that notice and [AUTHOR.md](../../AUTHOR.md); add your own beside them for what you write.

## 2. The machines: .env.deploy

The project ran on two rented Linux machines: a small VPS for the website and downloads, and a dedicated server (an "AX42") for online play and replays. [The architecture](../architecture/README.md) says what each does.

| Name | What it is and what uses it | How to get yours | Example |
|---|---|---|---|
| `D2_DEPLOY_HOST` | The VPS. Every script in `deploy/` that touches the site or the downloads | Any small Linux VPS with Caddy | `root@203.0.113.7` |
| `D2_DEPLOY_KEY` | The SSH private key for every server, as a path | `ssh-keygen -t ed25519`, its public half in each server's `authorized_keys` | `~/.ssh/my-deploy-key` |
| `D2_DEPLOY_DIR` | The site's folder on the VPS. It ends in `/dist`, which is a link the releases swap | Choose it | `/home/deploy/my-game.org/dist` |
| `D2_SERVER_HOST` | The online server's machine: `tools/selfhost/`, `deploy/watchdog.sh`, `deploy/raid.sh` | A dedicated server; [set-up-a-server](../runbooks/set-up-a-server.md) has the size that was needed | `root@203.0.113.20` |
| `D2_REPLAY_HOST` | The replay service's machine. Unset or the same, one machine does both | The same machine, to start | `root@203.0.113.20` |
| `HETZNER_ROBOT_USER`, `HETZNER_ROBOT_PASS` | A webservice login at Hetzner. The [watchdog](../../deploy/watchdog.md) uses it to power a dead server back on | Hetzner Robot: Settings, Webservice user. Another host needs its own code in `server/ax42Watchdog.ts` | in single quotes |
| `D2_WATCHDOG_WEBHOOK` | A private Discord channel the watchdog writes to. Optional | Discord: the channel's settings, Integrations, Webhooks | `https://discord.com/api/webhooks/…` |

`tools/selfhost/` still reads `D2_REPLAY_HOST` where `D2_SERVER_HOST` is unset, from when one machine did both.

**Fingerprints.** The docs say `<your server's fingerprint>` where they once named a host key. Read yours on the server's console, not over the network: `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub`.

**Other env files on the servers:**

| File | Read by | Holds |
|---|---|---|
| `/etc/d2s-online.env` | `d2s-online.service` | [The online server's keys](#4-the-online-servers-keys) |
| `/etc/d2s-online-beta.env` | `d2s-online-beta.service` | The beta server's own, never live's |
| `/etc/d2s-replay.env`, `/etc/d2s-replay-beta.env` | The replay services | `REPLAY_KEY` alone, the same value as its online server's |
| `/etc/d2s-online-backup.env` | `d2s-online-backup.service` | `RCLONE_DEST` and rclone's `RCLONE_CONFIG_*` for the backup bucket |
| `/etc/d2s-report.env` | `d2s-report.service` | `GITHUB_REPORT_TOKEN`, and any `REPORT_…` or `GITHUB_REPORT_REPO` setting (the live Pages site keeps the token as its Pages secret instead) |
| `/etc/d2s-ax42-watchdog.env` | `d2s-ax42-watchdog.service` | Written by `deploy/watchdog.sh` from `.env.deploy` |

## 3. Cloudflare

Cloudflare sits in front of the site and the API (DNS, TLS, cache, protection), stores the replay data (R2) and checks sign-ins for bots (Turnstile). The online server itself doesn't run there any more.

| Name | Where it goes | What uses it | How to get yours |
|---|---|---|---|
| `CLOUDFLARE_ACCOUNT_ID` | `.env.deploy` | Wrangler and R2's tools (`tools/selfhost/`) | The dashboard's account home, or a zone's Overview page |
| `CLOUDFLARE_API_TOKEN` | `.env.deploy` | The same | My Profile, API Tokens, limited to R2 on your account |
| `D2_CF_ZONE`, `D2_CF_TOKEN` | `.env.deploy` | `deploy/downloads.sh` and `deploy/takedown.sh`, to empty the cache. Optional: without them the scripts tell you what to purge by hand | The zone's id, and a second token that may only purge that zone's cache |
| `R2_S3_ACCOUNT` | The online server's env file | `online/src/s3Bucket.ts`: the account id again | As above |
| `R2_S3_KEY_ID`, `R2_S3_SECRET` | The online server's env file | The same: reads and writes the two buckets | R2, Manage API Tokens, Object Read & Write on the named buckets only |
| `R2_RUNS_BUCKET`, `R2_TABLES_BUCKET` | The online server's env file | The buckets' names | Make two **private** buckets, for example `my-runs` and `my-tables` |
| `R2_S3_ACCESS_KEY_ID`, `R2_S3_SECRET_ACCESS_KEY` | `.env.deploy` | The box tools' name for the same kind of key | As above |
| `TURNSTILE_SITE_KEY` | `online/selfhost.wrangler.toml` | The sign-in page's bot check, public | Turnstile, Add widget, your domain. The placeholder is Cloudflare's published test key, which always passes: **never open a real server with it** |
| `TURNSTILE_SECRET` | The online server's env file | The other half | The same widget |

## 4. The online server's keys

You make these yourself. Each is 32 random bytes:

```bash
openssl rand -hex 32
```

In the server's env file they have the short name. In `.env.deploy` the tools read them as `ONLINE_LIVE_…` and `ONLINE_STAGING_…`. Use different values for each server.

| Name | In `.env.deploy` | What it does |
|---|---|---|
| `SESSION_KEY` | `ONLINE_LIVE_SESSION_KEY` | Signs sessions. A new one signs everyone out |
| `ADDRESS_KEY` | `ONLINE_LIVE_ADDRESS_KEY` | Turns an email address into the code an account is found by; no address is stored. **Never lose or change it: every email account becomes unreachable, for good.** Keep a copy off the server |
| `ADMIN_KEY` | `ONLINE_LIVE_ADMIN_KEY` | The moderator's calls: `tools/online-mod.ts`, the release scripts |
| `REPLAY_KEY` | `ONLINE_LIVE_REPLAY_KEY` | Lets the online server and its replay service talk. The same value in both env files |
| `REPLAY_KEY_PC` | `ONLINE_LIVE_REPLAY_KEY_PC` | The same for a second replay machine, if you have one |
| `SMOKE_KEY` | `ONLINE_STAGING_SMOKE_KEY` | Lets `online/smoke.ts` sign in to a **test** server without an inbox. Never set it on live |

**Signing in with Google or Discord** is optional. Without a pair, that button's call answers 404 and email still works.

| Name | How to get yours |
|---|---|
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google Cloud console: an OAuth client of type Web application |
| `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` | Discord's developer portal: an application, its OAuth2 page |

Both need your API's callback addresses registered: [Google and Discord](../reference/online.md#google-and-discord).

Every other setting the server takes (the cap on players, the replay dials, the alerts) is in `online/src/env.ts` with its default, and none is needed to start.

## 5. Email

Sign-in codes go by email, so an online server needs a sender.

| Name | Where it goes | What it does | How to get yours |
|---|---|---|---|
| `RESEND_API_KEY` | The online server's env file | Sends the sign-in codes and email alerts | A Resend account, your `mail.` subdomain verified there, a key that may only send |
| `RESEND_FROM` | The same, optional | The sender. Unset, `sign-in@mail.` and your domain | An address on the verified subdomain |
| `ALERT_EMAIL`, `ALERT_WEBHOOK` | The same, optional | Where the server's alerts go, with `ALERT_TO` set to `email` or `webhook`. Unset, they stay in the log | Your address; a private Discord channel's webhook |

The free plan's daily limit is what stops sign-ups first on a busy day. `hello@` your domain is the public contact on the legal pages: make it reach an inbox you read.

## 6. Discord, Linear and the old replay PC

All optional.

| Name | Where it goes | What it does | How to get yours |
|---|---|---|---|
| `D2_DISCORD_WEBHOOK` | `.env.deploy` | `deploy/announce.ts` posts each release's notes | The changelog channel's webhook |
| `DISCORD_BOT_TOKEN` | `.env.deploy` | `tools/discord-setup.ts` builds the server's channels; `tools/discord-suggestions.ts` reads the suggestions | Discord's developer portal: a bot, invited to your server |
| `LINEAR_API_KEY` | The online server's env file | Files players' appeals in Linear | Linear, Settings, API |
| `GITHUB_REPORT_TOKEN` | The Pages secret of the `d2s` project, or `/etc/d2s-report.env` for the Node service | Files players' reports as GitHub Issues | GitHub, Settings, Developer settings, fine-grained token: Issues read/write and Contents read/write on `smurfiez/d2-survivors-web` |
| `GITHUB_REPORT_REPO` | The Pages project's env, or `/etc/d2s-report.env`, optional | The repository reports are filed in, instead of `smurfiez/d2-survivors-web` | `owner/repo` |
| `REPORT_GITHUB_API_URL` | Test env only | Replaces GitHub's API with a local `http://` URL | Your own mock server |
| `REPORT_ORIGINS` | The Pages project's env or `/etc/d2s-report.env` | The sites a report may come from. Unset, `https://d2s.smurfiez.com` | |

A Windows PC used to take the replays the server had no room for, through a Cloudflare Tunnel: [its own page](../../deploy/pc-replay/README.md) lists what it needs.

## 7. Signing the Mac app

A Mac refuses an unsigned download, so the public Mac build was signed and notarized. This needs a paid Apple Developer account.

1. Make a **Developer ID Application** certificate and install it in the login keychain. Its name, without the "Developer ID Application: " part, is `macSigningIdentity`; the ten characters in brackets are `macTeamId`.
2. Make an app-specific password for your Apple account, and store it once under the name `desktop/dist.ts` looks for, `d2s-notary`:

   ```bash
   xcrun notarytool store-credentials d2s-notary --apple-id you@example.com --team-id TEAMID1234
   ```

Without a stored profile the build is signed but not notarized, and says so. The Windows and Linux packages were never signed. [The desktop app](../reference/desktop.md#signing-notarization-and-updates-mac) has the rest.

## 8. Things that aren't secrets but were removed

- **Private folders.** `/path/to/worktrees`, `/path/to/Diablo II` and `/path/to/d2-survivors` stand for folders on the first owner's machine. Use your own.
- **Artifact links.** `https://claude.ai/artifact/YOUR-SKILL-CHART` stood for a published skill chart. `npm run skill-chart` builds the page; publish it anywhere.
- **Players.** Players' names were taken out: the code and docs say "a player". Run and account ids were replaced by made-up ones of the same shape.
- **Ticket numbers.** `HOR-1234` was a private tracker's ticket. [The ticket index](../history/tickets.md) says in a line what each one was.
- **`D2S_OWNER_WORD`.** The live scripts refuse to run without a terminal, so no automation can release by itself. This variable, holding the operator's written approval, was the one way past it. Leave it unset unless you mean that.

## Before you go live

- [ ] `node tools/project.ts check` passes.
- [ ] Turnstile's own keys are in, not the test pair.
- [ ] `ADDRESS_KEY` is saved somewhere that isn't the server.
- [ ] Each env file is owned as its service needs and has mode 600.
- [ ] The privacy and legal pages name you, your country, your host and your data-protection authority.
- [ ] `npx vitest run` passes, `tests/noSecrets.test.ts` and `tests/noGameFiles.test.ts` among it.
