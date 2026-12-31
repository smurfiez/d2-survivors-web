---
name: game-update
description: Use when the operator asks to update, release, deploy, or hotfix the D2 Survivors game to live, or to keep the live server and its replays in sync with a new build - including announcing the update in game and deploying when the announced time arrives.
---

# Game update (fork: Cloudflare Pages web + private Bun API)

This fork ships two independent pieces that must agree on `build` and `lockId`:

| Piece | Where it lives | Public URL |
| --- | --- | --- |
| Web client | Cloudflare Pages project `d2s`, branch `main`, built from this repo by `tools/browser/deploy/pages/deploy.sh` | `https://d2s.smurfiez.com` |
| Online server + replays | `../d2-private-server` (Bun, `d2s-bun.service`) on `smurf-sgp`, fronted by Caddy | `https://d2s-api.smurfiez.com` |

`/ws-game` enforces an exact `build` / `lockId` match against `replay.lock.json`. When `replay.lock.json` changes, the server cutover and the Pages deploy must happen back-to-back; a client from a different lock is rejected (`426`).

## Authority and hard prohibitions

**Run any live action only on the operator's explicit go in this conversation.** A request to plan, review or dry-run stops after the dry run. One session drives the live window; do not overlap another release or heavy build/test job.

**Never use these upstream artifacts** — they belong to the retired VPS/Electron release pipeline and are kept only for the upstream Vitest suites:

- `deploy/live-release.sh`
- `tools/selfhost/update-live.sh`
- `deploy/downloads.sh`
- `deploy/site.sh`
- `.env.deploy`
- `https://api.d2s.smurfiez.com`

Do not check for `.env.deploy`, do not source it, do not probe the retired API hostname. Deploying the web client uses Wrangler OAuth (`env -u CLOUDFLARE_API_TOKEN`), never an API token in the shell or a deploy env file. Deploying the server uses the sibling repo's documented `smurf-sgp` path only.

`tools/browser/deploy/pages/deploy.sh` defaults `--from-source` to `1`, `--api-base` to `https://d2s-api.smurfiez.com`, `--project-name` to `d2s`, and `--build` to `replay.lock.json` (all overridable with explicit flags or env vars).

## 1. Web-only deploy (no `build` / `lockId` change)

Use this when only web assets changed and `replay.lock.json` is untouched. It updates `webRev` in `https://d2s.smurfiez.com/build.json` while `build` and `lockId` stay the same; no server cutover is needed.

Preflight:

```bash
node tools/browser/lib/changelog.mjs check
curl -fsS https://d2s-api.smurfiez.com/health
```

Confirm live `/health` `build` and `lockId` exactly match local `replay.lock.json`. **If they differ, stop** — this is not a web-only deploy; run the lockstep release in section 2.

Deploy and verify:

```bash
env -u CLOUDFLARE_API_TOKEN tools/browser/deploy/pages/deploy.sh
curl -fsS https://d2s.smurfiez.com/build.json
```

`/build.json` must report the local `build` and `lockId`, `apiBase === "https://d2s-api.smurfiez.com"`, and a non-empty `webRev`. Also check `https://d2s.smurfiez.com/play/` and `https://d2s.smurfiez.com/setup` return `200` (setup with `cross-origin-opener-policy: same-origin` and `cross-origin-embedder-policy: require-corp`).

## 2. Lockstep release (`build` / `lockId` bump)

Use this whenever `replay.lock.json` (`build` or `lockId`) changes. Build IDs are purely numeric `YYYYMMDD.N`, never `-fork.N`.

1. **Audit sync first.** From this repo root:

   ```bash
   (cd ../d2-private-server && bun run bin/check-repo-sync.ts)
   ```

   Stop on any failure.

2. **Update the changelog** in `public/changelog.json` with the new numeric `YYYYMMDD.N` build in entry `0`, and add Korean, Simplified and Traditional Chinese (`ko`, `zh`, `zh-TW`) copy in `src/game/lang/`. Validate:

   ```bash
   node tools/browser/lib/changelog.mjs check
   ```

3. **Sync the lock across the web and server repos:**

   ```bash
   (cd ../d2-private-server && D2S_BUILD=<VERSION> bun run bin/sync-replay-lock.ts)
   ```

   This rebuilds the replay runtimes, hashes worker/protocol/guards, rewrites `replay.lock.json` in both repos, and runs `check-repo-sync.ts`.

4. **Run local server and web checks** before touching live: `bun run typecheck && bun test && bun run bin/check-repo-sync.ts` in `../d2-private-server`, plus `npx tsc`, `npx tsc -p desktop`, `npx tsc -p online`, `npx tsc -p online/test`, `npx vitest run --maxWorkers 2`, `node tools/docs.ts check`, `node --test tools/browser/test/build-web.test.mjs`, and `node tools/browser/lib/changelog.mjs check` in the web repo. `npm run balance:replay` for anything the simulation reads.

5. **Deploy the server to `smurf-sgp`** (details in `../d2-private-server/AGENTS.md`):

   - Back up SQLite: `sudo -u d2s sqlite3 /srv/d2/d2s/data/d2s.db ".backup /srv/d2/backups/d2s-$(date +%Y%m%d-%H%M%S).db"`
   - `rsync` `../d2-replay/` and `../d2-private-server/` to the server (excluding `node_modules`, `data`, `.env*`, `.git`), then `sudo chown -R d2s:d2s`, `bun install --frozen-lockfile` as `d2s`, and `sudo systemctl restart d2s-bun.service`.
   - Connect as `-l smurf` over the IAP alias: `ssh -T -l smurf smurf-sgp '<cmd>'`.

6. **Update live config and restart.** Set `D2S_BUILD` and `D2S_ACCEPT_BUILDS` to `<VERSION>` in `/etc/d2s-online.env` (root-owned) **without printing the file or any of its values**, then `sudo systemctl restart d2s-bun.service`. Changing that file requires the restart.

7. **Verify the API server**, then **immediately deploy Pages** — `/ws-game` rejects mismatched clients during the gap:

   ```bash
   curl -fsS https://d2s-api.smurfiez.com/health
   env -u CLOUDFLARE_API_TOKEN tools/browser/deploy/pages/deploy.sh
   ```

8. **Verify live parity** across `/health`, `/build.json`, `/download/latest.yml` and `/changelog.json`:

   ```bash
   node -e 'const fs=require("node:fs"); const lock=JSON.parse(fs.readFileSync("replay.lock.json","utf8")); const ymlVer=lock.build.replace(/^(\d{4})/,"$1."); Promise.all([fetch("https://d2s-api.smurfiez.com/health").then(r=>r.json()), fetch("https://d2s.smurfiez.com/build.json").then(r=>r.json()), fetch("https://d2s.smurfiez.com/download/latest.yml").then(r=>r.text()), fetch("https://d2s.smurfiez.com/changelog.json").then(r=>r.json())]).then(([h,b,yml,c])=>{ if(h.build!==lock.build||h.lockId!==lock.lockId||b.build!==lock.build||b.lockId!==lock.lockId||b.apiBase!=="https://d2s-api.smurfiez.com"||!b.webRev||!yml.includes(`version: ${ymlVer}`)||c[0].build!==lock.build){ console.error("LIVE PARITY MISMATCH",{lock,ymlVer,h,b,changelogBuild:c[0].build}); process.exit(1); } console.log("LIVE PARITY OK",b); })'
   ```

   Also confirm `https://d2s.smurfiez.com/play/` and `https://d2s.smurfiez.com/setup` return `200`, with `cross-origin-opener-policy: same-origin` and `cross-origin-embedder-policy: require-corp` on `/setup`.

## When it fails

| Where it stopped | What is live | Action |
| --- | --- | --- |
| Changelog check, sync audit or local checks | Unchanged | Fix locally and rerun before touching live |
| Pages deploy on a web-only push | Old `webRev`, same `build` / `lockId` | Check Wrangler OAuth (`npx wrangler login`), fix and rerun `deploy.sh` |
| Server cutover before Pages deploy | API on new lock, web on old lock | Run `env -u CLOUDFLARE_API_TOKEN tools/browser/deploy/pages/deploy.sh` immediately; do not leave the mismatch up |
| Live parity check fails | Mixed or stale versions | Compare `/health`, `/build.json`, `/download/latest.yml`, `/changelog.json` against `replay.lock.json`; rerun the failing side or restore the previous server config and restart `d2s-bun.service` |
| `/ws-game` rejects clients (`426`) | `lockId` mismatch | Verify server env `D2S_BUILD` / `D2S_ACCEPT_BUILDS` and Pages `build.json` agree with `replay.lock.json` |

Reference docs: `tools/browser/README.md`, `.opencode/skills/game-update/SKILL.md`, `../d2-private-server/AGENTS.md`. Upstream `deploy/README.md`, `deploy/live-release.md`, `deploy/selfhost.md` and `docs/start-here/make-a-release.md` are legacy and unused.
