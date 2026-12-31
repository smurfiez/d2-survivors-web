# Linux private server deploy notes

The dynamic half of the split: the private server (`../d2-private-server`,
deployed at `https://d2s-api.smurfiez.com`, code under `/srv/d2/d2s`, Bun
systemd unit `d2s-bun.service`). It runs auth, saves, runs, leaderboard, replay
leases/verdicts, account attestation and the `/ws-signal` WebSocket relay. It
stores and serves **no game files**: no game bundle, no archive endpoints, no
extracted data. Game assets live only in each device's OPFS.

Follow `../d2-private-server/AGENTS.md` for host access, update and smoke
commands. The deploy-relevant settings for the browser fork are:

- **CORS.** Set `D2S_CORS_ORIGINS` to the deployed Cloudflare Pages client
  origin (for example `https://d2-survivors.pages.dev`, plus any custom domain
  origin in use). Credentials are included on auth/online requests.
- **Signaling origin allowlist.** Set `D2S_WEB_ORIGINS` to the Pages client
  origin plus local dev origins (for example
  `http://127.0.0.1:5299,http://localhost:5299`). The server allows these
  `Origin` headers on the `/ws-signal` WebSocket upgrade in addition to its
  built-in localhost dev allowance; other origins are refused. The relay only
  forwards small JSON signaling messages (room announce/offer/answer/ICE); asset
  bytes move directly between browsers over the WebRTC DataChannel.
- **Endpoints.** After the archive removal the server exposes auth, replay and
  attestation only (including the `/v1/files/attest` flag endpoint); it no
  longer serves game files or an archive. Remove any leftover
  `/srv/d2/d2s/data/files` directory on the box per its `AGENTS.md`.
- **No local game data needed.** The server needs no D2 install or game files
  beyond the replay kit configuration it already uses to lease/verify replays.
- **Health smoke.** After restart, verify the server and the fork build header,
  and confirm the tunnel accepts the WebSocket upgrade:

  ```bash
  curl -sS https://d2s-api.smurfiez.com/health
  curl -sS -o /dev/null -w '%{http_code}\n' \
    -H 'x-d2s-build: 20261231.2' \
    https://d2s-api.smurfiez.com/health
  # WebSocket upgrade should answer 101 for an allowed Origin (e.g. with websocat/curl).
  ```

The static client is deployed separately to Cloudflare Pages with
`env -u CLOUDFLARE_API_TOKEN tools/browser/deploy/pages/deploy.sh`, which
defaults `--from-source` to `1`, `--api-base` to
`https://d2s-api.smurfiez.com`, `--project-name` to `d2s`, and `--build` to the
`.build` in `replay.lock.json` (all overridable by flag or env). The client's
deploy-time `--api-base` must match this server origin; the server's allowed
origins must include the Pages origin. The dev harness (`node tools/browser/serve.mjs --api-base
https://d2s-api.smurfiez.com`) proxies `/v1/*` and `/auth/*` and runs its own
`/ws-signal` relay, so no server settings are needed for local development.
