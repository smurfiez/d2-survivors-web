# d2-survivors-web

> **Unofficial, non-commercial fan project. Not affiliated with, endorsed, sponsored or approved by Blizzard Entertainment, Inc.** Diablo®, Diablo II®, Lord of Destruction® and Blizzard Entertainment® are trademarks or registered trademarks of Blizzard Entertainment, Inc. in the U.S. and/or other countries. Diablo II ©2000, Diablo II: Lord of Destruction ©2001 and Diablo II: Resurrected ©2021 Blizzard Entertainment, Inc. All rights reserved. This repo contains no Blizzard files; you need your own copy of Diablo II to play. See [LEGAL.md](LEGAL.md).

A browser port (fork) of D2 Survivors by framara (https://github.com/framara): the game runs in the browser only - no
Electron, no Node runtime for game logic - with in-browser extraction of the
player's own Diablo II / D2R files gating play, client-side replay verification,
a private server for online play and P2P sync signaling, and touch-first support
for phones and tablets.

Status: **implemented** on `feat/browser-port` (client shim, in-browser
extraction, P2P asset sync, replay verification, static build and deploy
scripts). Design and implementation plan live under `docs/superpowers/`.

## Documents

- Design: [`docs/superpowers/specs/2026-12-24-browser-port-design.md`](docs/superpowers/specs/2026-12-24-browser-port-design.md)
- Current implementation plan (v3, 27 tasks): [`docs/superpowers/plans/2026-12-24-browser-port-v3-plan.md`](docs/superpowers/plans/2026-12-24-browser-port-v3-plan.md)
- Original plan (v1, historical): [`docs/superpowers/plans/2026-12-24-browser-port.md`](docs/superpowers/plans/2026-12-24-browser-port.md)
- Browser tooling, build, deploy and test docs: [`tools/browser/README.md`](tools/browser/README.md)
- Electrobun desktop shell and GitHub Releases: [`tools/electrobun/README.md`](tools/electrobun/README.md)
- De-minifier notes: [`tools/deminify/README.md`](tools/deminify/README.md)

## Ground rules

- **No game files in this repo or on any server.** The D2 Survivors game bundle
  and extracted Diablo II data are third-party/proprietary content and are never
  committed here; assets live only in each device's OPFS. `work/`, `extracted/`,
  `data/` and all local data directories are gitignored. Deployed servers store
  and serve no game files; signaling only relays small JSON.
- **Browser-only runtime.** Everything that runs runs in the browser. Node is
  only the development harness (`tools/browser/serve.mjs`), the private server
  (auth/replay/attestation/signaling) and the unit-test runner - never a runtime
  for game logic.
- **De-minified client source.** The client source is the de-minified tree
  `work/deminified/web` produced by `tools/deminify`; never serve or deploy the
  shipped minified bundle, and never hand-edit `work/deminified/web`. Patches are
  applied at serve/build time by anchor-checked transforms that fail loudly when
  a game update moves an anchor. Browser-port UI patches add **PLAY ON MOBILE**
  to the title menu, hide the **HELP CHECK RUNS** option (replay verification is
  always on), and point **GAME FILES** at `/setup.html`.
- **Fork.** Client, server, build ids and auth flow are ours; the stock game
  release is only the starting point.
- **Extraction gates play.** No local extraction (or account that extracted
  once) means no play. Game data lives in OPFS generations (`d2/active.json` +
  `d2/g-<ts>/<path>`), activated last.
- **Online is build-matched.** Offline play runs whatever data the player has;
  online requires the client build to equal the server's accepted build.

## Layout

```
tools/browser/          dev harness, shim, service worker, extractor, replay worker,
                        build-web, deploy scripts and tests
tools/electrobun/       Electrobun desktop shell (loads the deployed /play/, CEF,
                        background-running preload) + GitHub Releases build
tools/deminify/         local deminifier for the extracted web bundle (output gitignored)
tools/replay/           replay kit sources and worker
docs/superpowers/       design specs and implementation plans
```

## Quick start (development)

1. Produce the de-minified web tree once (local only, gitignored):

   ```bash
   (cd tools/deminify && npm install --ignore-scripts)
   node tools/deminify/deminify.mjs   # defaults: --in extracted/desktop/dist/web --out work/deminified/web
   ```

2. Run the dev harness, which serves the game, shim, setup UI, replay kit and
   (optionally) a local extracted data dir, proxies `/v1/*`/`/auth/*` to the
   private server and relays `/ws-signal`:

   ```bash
   node tools/browser/serve.mjs --api-base https://d2s-api.smurfiez.com --build 20261224.1-fork.1
   # http://127.0.0.1:5299/play/
   ```

   Without `--web`, it serves `work/deminified/web` (falling back to
   `extracted/desktop/dist/web`). Flags: `--port`, `--web`, `--data`, `--kit`,
   `--api-base`, `--build`, `--replay-fixture`. See
   [`tools/browser/README.md`](tools/browser/README.md) for routes and setup.

3. Run the browser test suite:

   ```bash
   node --test tools/browser/test/
   ```

## Deployment split

- **Static client - Cloudflare Pages.** The game page `/play/`, `/assets/*`,
  setup UI `/setup.html` + `/setup/*`, `/shim/*`, `/boot.js`, `/sw.js`,
  `/extract-worker.cjs`, `/kit/*` and the play manifest. Built from the
  de-minified tree with:

  ```bash
  node tools/browser/lib/build-web.mjs --api-base https://d2s-api.smurfiez.com --build <id>
  # -> work/build/web (gitignored artifact)
  ```

  Then deploy with `tools/browser/deploy/pages/deploy.sh --api-base <url>
  --build <id> --project-name <name>`. COOP/COEP headers are set on
  `/setup.html` and `/setup/*` only; `/play/*` is never cross-origin isolated.

- **Dynamic server - your Linux private server.** Auth, saves, runs,
  leaderboard, replay leases/verdicts, account attestation and the `/ws-signal`
  WebSocket relay. It serves no game assets; CORS is limited to the Pages
  origin (`D2S_CORS_ORIGINS`) and signaling origins to Pages plus local dev
  (`D2S_WEB_ORIGINS`). See
  [`tools/browser/deploy/linux/README.md`](tools/browser/deploy/linux/README.md)
  and the private server's `AGENTS.md`.

## P2P asset sync and phones

A device without assets can receive a `d2s-asset-pack/1` zip over WebRTC P2P,
signaled through the private server's `/ws-signal` (small JSON only; asset
bytes go device-to-device using LAN-only host candidates, with no STUN or
TURN). Both devices must be connected to the same Wi-Fi network (same local
network); different networks, guest Wi-Fi/client isolation, or VPNs cannot
form a direct connection and must use the `.zip` fallback. Open `/shim/sync.html`
(or the link on the setup page / a `?sync=<code>` link routed by boot): the sender shows
a QR code and 6-character code, the receiver scans or enters it, the pack is
written to a new OPFS generation and activated last. The title menu's **PLAY ON
MOBILE** button opens a focused QR pairing page (`/shim/sync.html?mode=send&from=play`):
phone-setup heading and copy, no Send/Receive tabs, and a **Back to the game**
link, while the QR sender flow is unchanged. On browsers that can ask for
microphone permission (including desktop Chrome), the sender first shows
**Start transfer** and asks for microphone permission once: Chrome uses it only
to expose this device's Wi-Fi address instead of an mDNS `.local` name that
Android Chrome cannot resolve, the stream is stopped immediately, and no audio
is recorded or sent. If permission is denied, the user can continue without a
microphone or use the `.zip` fallback. If a direct connection
fails (8 s timeout / blocked network / devices on different networks, guest
Wi-Fi, or VPN), the sender downloads the `.zip` pack and the receiver imports it
with **Import .zip File** - no server upload involved.

After a pack is installed, the sync page shows an **Add to Home Screen** card
with platform steps (iPhone Safari: Share -> Add to Home Screen; Android Chrome:
menu -> Add to Home screen / Install app) so the game opens fullscreen and
works offline. Storage is checked against the pack size up front and quota
errors are reported instead of breaking an existing generation.

## License

TBD - original code in this repo only; third-party game content is not included.
