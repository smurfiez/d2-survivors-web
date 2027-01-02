# d2-survivors-web

> **Unofficial, non-commercial fan project. Not affiliated with, endorsed, sponsored or approved by Blizzard Entertainment, Inc.** Diablo®, Diablo II®, Lord of Destruction® and Blizzard Entertainment® are trademarks or registered trademarks of Blizzard Entertainment, Inc. in the U.S. and/or other countries. Diablo II ©2000, Diablo II: Lord of Destruction ©2001 and Diablo II: Resurrected ©2021 Blizzard Entertainment, Inc. All rights reserved. This repo contains no Blizzard files; you need your own copy of Diablo II to play. See [LEGAL.md](LEGAL.md).

A browser port (fork) of **D2 Survivors by framara** (https://github.com/framara): the game runs in the browser only — no Node runtime for game logic — with in-browser extraction of the player's own Diablo II / D2R files gating play, client-side replay verification, P2P asset sync, a private server for online play and signaling, and touch-first support for phones and tablets. An optional Electrobun desktop shell wraps the deployed browser game.

The fork now builds directly from the upstream **TypeScript source** imported at the repository root. There is no de-minified tree, no extracted desktop bundle and no client-side patching of minified JavaScript: game, setup screen, extractor worker and replay kit are all built from source.

## Documents

- Upstream docs index: [`docs/README.md`](docs/README.md)
- Start here (upstream): [`docs/start-here/README.md`](docs/start-here/README.md)
- Project rules and design: [`docs/working.md`](docs/working.md), [`CONTRIBUTING.md`](CONTRIBUTING.md)
- Author's note and licence: [`AUTHOR.md`](AUTHOR.md), [`LICENSE.txt`](LICENSE.txt), [`LEGAL.md`](LEGAL.md)
- Browser port tooling, shim, build, deploy and tests: [`tools/browser/README.md`](tools/browser/README.md)
- Electrobun desktop shell and GitHub Releases: [`tools/electrobun/README.md`](tools/electrobun/README.md)
- Fork design records: [`docs/superpowers/specs/2026-12-24-browser-port-design.md`](docs/superpowers/specs/2026-12-24-browser-port-design.md), [`docs/superpowers/plans/2026-12-24-browser-port-v3-plan.md`](docs/superpowers/plans/2026-12-24-browser-port-v3-plan.md)

## Architecture

### Upstream TypeScript source, built with Vite

- `src/`, `tools/`, `play/`, `tests/` and `vite.config.ts` hold the upstream TypeScript source. The game runs in the browser (or inside the Electrobun CEF shell) through Vite's production build (`npx vite build --outDir work/dist/web`); `npm run setup:assets` builds the setup screen (`work/dist/setup`), extractor worker (`work/dist/extract-worker.cjs`) and part fingerprints (`work/dist/extract-parts.json`); `node tools/browser/lib/build-src.mjs` rebuilds and verifies the `@d2s/replay` browser worker in `../d2-replay`.
- `node tools/browser/lib/build-web.mjs` assembles the deployable static site (`work/build/web`) from those source-built outputs (the Vite build includes the whole public site, from `src/landing/` and `src/wiki/`) plus the fork shim and Pages headers. No extracted desktop bundle, vendored site tree or de-minified tree is used.
- The shipped game bundle is no longer patched at serve time; fork UI changes (PLAY ON MOBILE, hidden HELP CHECK RUNS, root-relative `/setup.html` links, hidden EMAIL/PASSKEY sign-in, Electrobun sign-in bridge, Reddit links and framara credit) live in the TypeScript source.

### Browser runtime shim, extraction and OPFS

- `tools/browser/shim/` supplies the browser runtime: `boot.js` gates play behind OPFS generation data, `sw.js` serves `/d2/*` from the active generation, `opfs.js` stores generations (`d2/active.json` + `d2/g-<ts>/...`, activated last), `index.js` and `bridge-*.js` connect the game to the browser environment, and `touch.css` / `touch.js` provide touch controls.
- The setup screen `/setup.html` (plus `/setup/*`) runs in-browser extraction from the player's own Diablo II / D2R files using `tools/browser/shim/extract/` and `tools/extract/worker.ts` built to `extract-worker.cjs`, with worker lanes for speed. COOP/COEP headers are scoped to `/setup*` and the extractor worker only; `/play/*` is never cross-origin isolated.
- `tools/browser/shim/audio-aac.js` probes both encoding and decoding. Browsers with AAC encode and decode get AAC-LC `.m4a`; Chromium/CEF builds without an AAC decoder get Opus-in-MP4 `.m4a` at 48 kHz (~64/72 kbps); PCM `.wav` is the last resort.
- `tools/browser/shim/replay.worker.js`, `replay-manager.js`, `validator-key.js` and `verdict-proof.js` verify online runs client-side; replay verification is always on. The standalone replay engine and kit live in the split repository beside this one (`../d2-replay`, `@d2s/replay`), extracted at the same upstream commit and verified to reproduce the untouched `20261224.1` simulation output. This repo keeps the browser replay shim and builds the client kit into the static site.

### P2P asset sync and phones

- `tools/browser/shim/sync.html`, `sync.js`, `asset-sync.js`, `asset-pack.mjs` and `asset-pack.worker.js` move a `d2s-asset-pack/1` zip between devices over a WebRTC data channel. The private server's `/ws-signal` relay carries only small JSON; asset bytes go device-to-device using STUN only (no TURN). The connect deadline is 20 s (hint at 8 s); a dropped connection gets a 5 s grace, then rebuilds the peer connection in the same room and resumes from the receiver's staging offset (60 s recovery budget). Signaling stays open with PING/token reattach for the whole transfer. After an initial STUN failure the desktop sender can tap **Try local network connection** (optional microphone permission for raw LAN candidates). Phones and the APK are receive-only: the title menu hides **PLAY ON MOBILE** there, and setup only offers Receive. Windows desktop browsers stay desktop even when a touchscreen makes the browser report a coarse-only pointer, so they keep **PLAY ON MOBILE** and the Send tab. If a direct connection fails (blocked network, guest Wi-Fi/client isolation, or VPN), the sender downloads the `.zip` pack and the receiver imports it with **Import .zip File** — no server upload is involved.
- The title menu's **PLAY ON MOBILE** entry (desktop only) opens `/shim/sync.html?mode=send&from=play` (phone-focused sender QR page). After installing a pack the sync page shows an Add to Home Screen card for fullscreen offline play. Storage quota is checked up front and `QuotaExceededError` is reported without breaking the existing generation. On touch devices the play page asks fullscreen and locks landscape on the first tap; the manifest stays unlocked so setup pages can be portrait, and iOS Safari keeps the rotate hint.

### Online play, passkeys and Electrobun

- Online play uses the private server at `d2s-api.smurfiez.com` for auth, saves, runs, leaderboard, replay leases/verdicts, attestation and `/ws-signal`. Sign-in offers Google and Discord; **SIGN IN WITH EMAIL** and **SIGN IN WITH PASSKEY** are hidden for now (their paths stay in the code); clients are build-matched to the server's accepted build.
- `tools/electrobun/` is the Electrobun CEF desktop shell. It loads the deployed game at `https://d2s.smurfiez.com/play/` and ships no game files or web tree; releases package only the shell, CEF and icons. Its preload keeps the game running while hidden and bridges `showDirectoryPicker()` / `<input type=file>` to a native folder/file picker. Because CEF has no platform authenticator, sign-in (including passkeys) opens in the system browser and returns the one-time code through a `127.0.0.1` loopback listener (`tools/electrobun/src/bun/auth.ts`, `tools/electrobun/src/bun/preload.js`, `tools/electrobun/src/shared/auth.ts`). The macOS `postBuild` hook writes `LSUIElement` property lists for CEF helper bundles so they stay out of the Dock.

## Ground rules

- **No Blizzard files or game data in this repo or on any server.** `public/d2/`, `work/`, `extracted/` and local data directories are gitignored. Assets live only in each device's OPFS; no server serves extracted game files.
- **No secrets or player data.** Keys, tokens and addresses go in ignored env files or the server; never commit them.
- **Browser-only runtime.** Node is only the dev harness (`tools/browser/serve.mjs`), the private server, build/CI scripts and test runners — never a runtime for game logic.
- **Extraction gates play.** No active OPFS generation (or account that extracted once) means no play.
- **Online is build-matched.** Offline play uses whatever local data the player has; online requires the client build to equal the server's accepted build.
- **Attribution and licence.** This fork is based on D2 Survivors by framara (https://github.com/framara), released under the D2 Survivors Community Licence 1.0 in [`LICENSE.txt`](LICENSE.txt); see [`AUTHOR.md`](AUTHOR.md) and [`LEGAL.md`](LEGAL.md). Any public build or site must credit D2 Survivors by framara with that link.

## Build, test and run

Requires Node `>=22.18` (`.nvmrc` pins 22) and `npm ci` at the repository root.

### Checks

```bash
npx tsc
npx tsc -p online && npx tsc -p online/test
npx vitest run
node --test tools/browser/test/
node --test tools/electrobun/test/
node --test tools/leaderboard/test/
node tools/docs.ts check
```

Core tests need no Diablo II files. Fork tool tests install their own dependencies in `tools/browser` when needed.

### Source build and static site

```bash
# Build setup assets (work/dist/setup, extractor worker, part fingerprints)
npm run setup:assets

# Build the web tree (work/dist/web)
npx vite build --outDir work/dist/web

# Rebuild and verify the replay browser worker against replay.lock.json (needs ../d2-replay)
node tools/browser/lib/build-src.mjs

# Assemble the deployable static site at work/build/web
node tools/browser/lib/build-web.mjs --api-base https://d2s-api.smurfiez.com --build <id>
```

`build-web.mjs` accepts `--input` / `--output`, defaults to the source-built `work/dist` outputs, and produces `work/build/web` (gitignored). Real deployments pass `--api-base` and `--build`, or run `env -u CLOUDFLARE_API_TOKEN tools/browser/deploy/pages/deploy.sh`, which supplies the fork defaults.

### Dev harness

```bash
node tools/browser/serve.mjs --api-base https://d2s-api.smurfiez.com --build <id>
# http://127.0.0.1:5299/play/
```

The harness serves the shim, setup UI, replay kit and source-built web output, proxies `/v1/*` and `/auth/*` to the private server, and relays `/ws-signal`. Flags include `--port`, `--web`, `--data`, `--kit`, `--api-base`, `--build` and `--replay-fixture`; see [`tools/browser/README.md`](tools/browser/README.md).

### Deploy

- **Static client — Cloudflare Pages (live fork deploy).** Only the operator runs `env -u CLOUDFLARE_API_TOKEN tools/browser/deploy/pages/deploy.sh` with zero flags. It defaults to `--from-source`, `--api-base https://d2s-api.smurfiez.com`, `--project-name d2s`, and `--build` from `replay.lock.json` (all overridable), authenticates with local Wrangler OAuth (no `.env.deploy`), builds from `src/`, and deploys `work/build/web` to Pages branch `main`. The `_headers` and `_redirects` files come from `tools/browser/deploy/pages/`; COOP/COEP apply only to `/setup*` and the setup extractor worker, and microphone permission is allowed on the sync page.
- **Dynamic server — Linux private server (Bun).** Auth, saves, runs, leaderboard, replay lease/verdict, attestation and `/ws-signal` live in `../d2-private-server` at `https://d2s-api.smurfiez.com` (sibling `d2-private-server` repo); it serves no game assets. Set `D2S_CORS_ORIGINS` and `D2S_WEB_ORIGINS` to the Pages origin plus local dev origins, and enable `D2S_ALLOW_DESKTOP_REDIRECT=1` for Electrobun loopback sign-in. For live server and ops procedures see `../d2-private-server/AGENTS.md` and `.opencode/skills/game-update/SKILL.md`.
- **Upstream legacy (unused):** root `deploy/` and `tools/selfhost/` scripts/configs, `.env.deploy`, and `https://api.d2s.smurfiez.com` are kept only for the Vitest suites — do not use them for deploys.
- **Desktop shell — Electrobun GitHub Releases.** Build locally with `hutch run build` in `tools/electrobun` or release via tags `electrobun/v*` in `.github/workflows/electrobun-release.yml`. See [`tools/electrobun/README.md`](tools/electrobun/README.md).

## Layout

```text
src/                  upstream game TypeScript source (simulation, UI, online client, setup screen)
play/                 play page HTML in source form
tools/browser/        fork shim, extraction, LAN sync, replay shim, build-web, dev harness, tests
tools/electrobun/     Electrobun CEF shell, passkey/picker bridges, release scripts and tests
tools/leaderboard/    leaderboard snapshot tooling and tests
reddit/               subreddit refresh tooling and docs
tests/                upstream vitest suite (runs without game files)
docs/                 upstream living docs and fork design records
deploy/               unused upstream server deploy configs (legacy)
work/, extracted/     local build output and local extraction (gitignored)
```

## Licence

Original code and this fork are under the D2 Survivors Community Licence 1.0 — [`LICENSE.txt`](LICENSE.txt). Required notices and third-party attributions are in [`LEGAL.md`](LEGAL.md) and [`AUTHOR.md`](AUTHOR.md). Based on D2 Survivors by framara (https://github.com/framara). No Diablo II, D2R or Blizzard content is included.
