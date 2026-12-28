# The Windows beta app and the beta server on the box (HOR-8709)

"D2 Survivors Beta" is a second Windows app, built from the branch of the next release (`batch/next`). It installs beside the live app and plays online on a server of its own. Testers try new features on a copy of their real heroes, with their live saves untouched.

You don't need any of this to run the game. It's worth having once real players depend on your live server, because each update can be tried here first.

There are no Mac or Linux beta builds. The browser beta at `/next/` has the same code, but Caddy's block answers it with 404 since the site stopped serving the game (`deploy/Caddyfile.d2survivors`). The game's side: [COPY MY LIVE SAVE](../docs/reference/online.md#copy-my-live-save-the-betas) and [The Windows beta app](../docs/reference/desktop.md#the-windows-beta-app).

<!-- covers:
  desktop/identity.ts
  tools/selfhost/box-beta.sh
  deploy/selfhost/d2s-online-beta.service
  deploy/selfhost/Caddyfile.beta
  deploy/d2s-replay-beta.service
  deploy/Caddyfile.d2survivors
  online/test/betaCopy.test.ts
  online/src/liveSignIn.ts
  online/test/liveSignIn.test.ts
  tests/betaApp.test.ts
  tests/liveCopy.test.ts
  tools/beta-seed.ts
  online/test/betaPack.test.ts
  tests/betaPack.test.ts
  tests/betaPackStart.test.ts
  tests/betaSeed.test.ts
-->

**The operator decides** when to upload a build or touch the box. `tools/selfhost/box-beta.sh` refuses to run without a terminal. A local unsigned build, to look at the app, is always fine.

## What it is

| | The live app | The beta app |
|---|---|---|
| Name, executable, installer | D2 Survivors, `D2 Survivors.exe`, `D2-Survivors-<build>-win-x64-setup.exe` | D2 Survivors Beta, `D2 Survivors Beta.exe`, `D2-Survivors-Beta-<number>-win-x64-setup.exe` |
| appId (Windows' AppUserModelID, uninstall entry, shortcuts) | `example.d2survivors.desktop` | `example.d2survivors.desktop.beta` |
| Data folder (saves, settings, extraction, online session) | `%APPDATA%\D2 Survivors` | `%APPDATA%\D2 Survivors Beta` |
| Update feed | `https://d2survivors.example/download/` (`latest.yml`) | `https://d2survivors.example/download/beta/` (its own `latest.yml`) |
| Online server | live's, `api.d2survivors.example` | the beta's, `api-staging.d2survivors.example` |
| Calls to live | all | only for its one sign-in and COPY MY LIVE SAVE: sign-in, `/v1/me`, `/v1/notice`, `/health`, `GET /v1/save/<mode>?copy=1` |
| Live's session | kept encrypted in `session.bin` | in memory only, until the app closes or the player signs out |

One table (`desktop/identity.ts`) gives both identities. `desktop/build.ts --beta` builds the beta's page with `VITE_BETA_APP=1` (`src/game/online/config.ts` `betaApp`, `onlineApi`) and defines `__D2S_BETA__` for the main process and the preload. Neither app reads or writes the other's folder, session or feed, and `tests/betaApp.test.ts` checks that.

## Building it

```bash
node desktop/dist.ts win --beta
```

- **Run it** from a clean checkout of the commit the beta server runs. With `--trial` added it's a local look with uncommitted changes: nothing to upload.
- **It writes** the installer, its blockmap and `latest.yml` into `release/beta/`, then checks the package for Blizzard files. It never touches live's packages in `release/`.
- **Its number** is the day and the minute of the day, plus one (`20261127.1131`, `betaId`). It's never a release's tag, and it makes no `build/` tag. The page's build line says `Build beta <number> ·<commit>` and calls the server as `dev`.
- It builds with changelog fragments still waiting in `changes/`, unlike a release.
- `--beta` refuses `mac` and `linux`.
- The checkout needs the Korean fonts in `public/fonts-ko/` (`node tools/korean-fonts.ts`). A fresh worktree has none, and `verify-package.ts` refuses a package without them, unless it's a `--trial`.

**Build it from the same commit as the beta server, right after each beta update** ([beta-update.md](beta-update.md)). The beta server replays runs on the simulation of that commit, so an app from another commit has its runs refused. The order: update the server ([below](#updating-it)), build the app, upload it.

`SEND_PAGE_HEADER` (`config.ts`) is off. If you turn it on, the desktop app's calls must carry `X-D2S-Page` too, and `desktop/online.ts` doesn't pass it on yet.

## Uploading it

The beta's installers have a folder of their own on the VPS, `/home/deploy/d2survivors.example/beta-app`, served at `https://d2survivors.example/download/beta/` once `deploy/update-site.sh` has put Caddy's block up. They aren't in a release's `download/`, because every release replaces that folder.

```bash
set -a; . ./.env.deploy; set +a
ssh -i "$D2_DEPLOY_KEY" "$D2_DEPLOY_HOST" 'mkdir -p /home/deploy/d2survivors.example/beta-app'
scp -i "$D2_DEPLOY_KEY" release/beta/D2-Survivors-Beta-*-setup.exe release/beta/D2-Survivors-Beta-*-setup.exe.blockmap "$D2_DEPLOY_HOST:/home/deploy/d2survivors.example/beta-app/"
scp -i "$D2_DEPLOY_KEY" release/beta/latest.yml "$D2_DEPLOY_HOST:/home/deploy/d2survivors.example/beta-app/"
curl -s https://d2survivors.example/download/beta/latest.yml
```

The installer goes up first and the feed last, so an app never reads a feed naming a file that isn't there yet. The installer before stays there, so an app in the middle of a download still finds its file. Delete old ones now and then. Give testers the installer's link by hand: nothing on the website or in the changelog names it. From then on the app updates itself.

## One sign-in, and COPY MY LIVE SAVE

**One sign-in.** The beta's PLAY ONLINE signs in with the player's live account. The beta server checks that session with live (`POST /v1/auth/live`, which asks live's `GET /v1/me`, 5 s at most, and never keeps the token). Then it signs in to a beta account tied to the live account's id. The first time, it copies each mode's live save over: read from live with `GET /v1/save/<mode>?copy=1`, handed over with `POST /v1/save/<mode>/beta-copy`. A copy that fails is said, and the player still gets in.

**COPY MY LIVE SAVE,** on the beta's account panel, copies again. If the beta account already holds progress, a popup first says what each side holds, with CANCEL as the default.

**Security is light on purpose.** Both calls exist only where `ENVIRONMENT` is staging or dev and `BETA_COPY` is on (`online/src/env.ts` `betaCopyEnv`). Live answers 404. A token live doesn't accept is refused (401 `live_refused`). Live is only read. Copied saves count on the beta's own boards alone. More: [online.md](../docs/reference/online.md#copy-my-live-save-the-betas).

**Which live server:** `https://api.d2survivors.example`, unless `LIVE_API` in the beta's env file names another. If Cloudflare refuses the box's calls, every sign-in answers `live_unreachable`.

**Live's build check.** Live serves no `dev` build, so the beta names the newest release in its changelog (`config.ts` `liveCopyBuild`). Where live's `MIN_BUILD` is newer, it asks once more with the build live names (`liveCopy.ts` `liveTransport`).

**Its own sim pack.** A run can start only if the server holds the item tables the player's own extraction made. If a tester's differ, the app builds the pack from that extraction and sends it ("Preparing your game files for the beta..."), and the start is asked once more. The server keeps it only if its files hash as they should, never over another pack, three an account a day. You have nothing to do: [The beta's own sim packs](../docs/reference/online.md#the-betas-own-sim-packs).

**To test all of it locally:** `node tools/replay/check.ts --only betacopy`, with a local stand-in for live.

## Put a test save on the beta

`tools/beta-seed.ts` puts an offline export (the text from SAVES, starting `D2S1:`) on a beta account, in place of what it held. It works on the beta server only (`POST /v1/admin/beta-seed`, with the admin key).

1. Sign in to the beta app once, so the account exists. End any run under way, or the seed is refused (409 `run_open`).
2. A dry run prints each hero and level and sends nothing. Then `--apply`:
   ```bash
   node tools/beta-seed.ts my-test-save.txt --account <the beta name> --mode softcore
   node tools/beta-seed.ts my-test-save.txt --account <the beta name> --mode softcore --apply
   ```
   It reads `ONLINE_STAGING_ADMIN_KEY` from `.env.deploy` and never prints it. The moderation log keeps a `beta-seed` line.
3. Leave PLAY ONLINE and enter again.

For a local server, add `--base http://127.0.0.1:<port> --key-from <the variable with its admin key>`. Never commit a save.

## The beta server on the box

It runs beside live, on the same box, at the lowest CPU weight. Everything of its own is apart from live's. `tools/selfhost/box-beta.sh` reaches the box as `D2_SERVER_HOST`, else `D2_REPLAY_HOST`.

| | Live | The beta |
|---|---|---|
| Unit | `d2s-online.service` | `d2s-online-beta.service` (`deploy/selfhost/d2s-online-beta.service`) |
| Image | `d2s-online:current` | `d2s-online-beta:current`, staged in `/root/d2s-online-beta` |
| State | `/var/lib/d2s-online` | `/var/lib/d2s-online-beta` |
| Env file | `/etc/d2s-online.env` | `/etc/d2s-online-beta.env`: `ENVIRONMENT=staging`, `BETA_COPY=on`, its own keys and R2 buckets |
| Port | `127.0.0.1:8799`-`8809` (11 shards) | `127.0.0.1:8810`, one process |
| CPU, memory | cores 0-4 on the AX42, `--cpu-shares 8192`, 12 GB | any CPU, `--cpu-shares 2` (Docker's lowest), 3 GB |
| Replays | `d2s-replay` on 8791 | `d2s-replay-beta` on 8793 (`deploy/d2s-replay-beta.service`): one at a time, two waiting, 3 GB, its own key |
| Name | `api.d2survivors.example` | `api-staging.d2survivors.example` (`deploy/selfhost/Caddyfile.beta`), its own Origin CA certificate |

It starts empty, and the sign-in copies the live save in. `INVITES=off` in its env file lets anyone with the beta app play.

### Installing it

**What it needs first:** live's server and replay service installed and answering ([Set up a server](../docs/runbooks/set-up-a-server.md)); two more R2 buckets, `d2s-online-runs-staging` and `d2s-online-tables-staging`, which the R2 token must cover; a Turnstile widget of its own, whose site key goes in `online/wrangler.toml`'s `[env.staging.vars]`; and in `.env.deploy` four new keys (`ONLINE_STAGING_SESSION_KEY`, `ONLINE_STAGING_ADDRESS_KEY`, `ONLINE_STAGING_ADMIN_KEY`, `ONLINE_STAGING_SMOKE_KEY`) and a Cloudflare API token that can read Turnstile widgets.

```bash
sh tools/selfhost/box-beta.sh install
sh tools/selfhost/box-beta.sh start
```

- **`install`**, from a clean checkout of the beta's commit, builds the image on the box at the lowest priority, then writes the env files, the state folder, both units and Caddy's file. It starts nothing. It checks live's health before and after every step, and stops if live isn't well.
- **`start`** runs the database's migrations and starts both units. Then it checks `/health` through an SSH tunnel, that the copy call is on, and plays staging's smoke (`online/smoke.ts --base http://127.0.0.1:8810`).
- **`status`** shows its units, its health and its memory beside live's. **`stop`** stops it. Its saves stay in `/var/lib/d2s-online-beta`.

### Its name, by hand

1. In Cloudflare's dashboard (SSL/TLS, Origin Server), make an Origin CA certificate for `api-staging.d2survivors.example`. Put it on the box as `/etc/caddy/origin-beta.pem` and `origin-beta-key.pem`, readable by Caddy's user and nobody else.
2. Add `import /etc/caddy/d2s-online-beta.caddy` to the box's `/etc/caddy/Caddyfile`. Run `caddy validate --adapter caddyfile --config /etc/caddy/Caddyfile`, then `systemctl reload caddy`. If Caddy calls the site ambiguous, another file already names it. Check live's `/health` after.
3. DNS: an `A` record `api-staging` to the box, **proxied**. Then `curl https://api-staging.d2survivors.example/health` says `"environment":"staging"`.
4. Play the beta app through: sign in, one run, its proof.

### Updating it

**The simulation:** `node tools/replay/bundle.ts put staging` from the same commit. The beta server hands it to its own replay service at the first job. **Never `bundle.ts box staging`:** it targets the `d2s-replay` unit, which is live's.

**The server,** from a clean checkout of the beta's commit, one of:

- `sh tools/selfhost/box-beta.sh update`: a restart with no warning, for when nobody plays. It keeps the running image as `d2s-online-beta:rollback` and puts it back if the new one doesn't answer.
- `sh tools/selfhost/update-live.sh --env staging`: warned, held, restarted, opened, as live's update ([beta-update.md](beta-update.md)).

`sh tools/selfhost/box-beta.sh image` only builds the image and prints its tag. Each build removes old images as live's does ([selfhost.md](selfhost.md#installing-it-on-the-box)).
