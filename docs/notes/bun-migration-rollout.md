# Bun migration and anti-cheat rollout

Coordinated hard cutover for build `20261224.1-fork.2`: server on Bun, web client on Cloudflare Pages, Electrobun desktop release in lockstep.

1. Back up SQLite on `smurf-sg-1`: `sqlite3 /srv/d2/d2s/data/d2s.db ".backup /srv/d2/backups/d2s-pre-bun-$(date +%Y%m%d%H%M).db"`. Check the backup file exists and is non-empty.
2. Sync `d2-replay` and `d2-private-server`, run `bun install --frozen-lockfile` in the server checkout, stop `d2s.service`, install `deploy/d2s-bun.service`, and start it. Check `/health` reports `build: "20261224.1-fork.2"`, matching `lockId`, `/login` shows the Legacy Claim panel, and `/ws-game` upgrades.
3. Build the client with `node tools/browser/lib/build-src.mjs --build 20261224.1-fork.2` and `node tools/browser/lib/build-web.mjs --api-base https://d2s-api.smurfiez.com --build 20261224.1-fork.2 --verify-lock`; deploy via `tools/browser/deploy/pages/deploy.sh --api-base https://d2s-api.smurfiez.com --build 20261224.1-fork.2 --project-name <pages-project>`. Check `work/build/web/shim/replay-worker.js` and `window.__d2LockId` in the built HTML.
4. Tag and publish Electrobun desktop builds for macOS arm64/x64, Windows x64, and Linux x64. Check `LICENSE.txt` and visible **D2 Survivors by framara** (`https://github.com/framara`) attribution remain, and packaged builds disable DevTools/remote-debugging unless `D2S_DEVTOOLS=1`.
5. Smoke test browser and Electrobun: OAuth login, Legacy Claim lookup/start/verify, Softcore/Hardcore run start -> 300-tick 10s epochs -> finish -> server replay verdict -> leaderboard update, and Hardcore Alt-F4 idle-tail death/grace reconnect.
