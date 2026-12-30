# AGENTS.md — d2-survivors-web

Browser port (fork) of D2 Survivors by framara: TypeScript/Vite game, browser-only runtime, Electron app in `desktop/`, Electrobun shell in `tools/electrobun/`, Cloudflare Worker source in `online/`. Sibling repos: `../d2-private-server` (deployed server), `../d2-replay` (replay engine).

## Start here

Read [README.md](README.md), [the docs' index](docs/README.md), then [the project's rules](docs/working.md) (design, balance, who decides). Before changing a system, read its reference doc and [lessons](docs/history/lessons.md). Writing rules for docs, comments, tests, commits and game text: [docs/writing.md](docs/writing.md).

## Hard rules

- **Never commit Blizzard files or game data**: nothing from `public/d2/`, `extracted/`, `work/`, `data/`, `local/`, no MPQ, art, sound, font, table or game screenshot (`tests/noGameFiles.test.ts` catches most).
- **Never commit a secret, server address, private path or player's data** (`tests/noSecrets.test.ts`); keys go in ignored `.env.deploy` or on the server. Never print a key's value.
- **Never copy Diablo II's code.** Ask "what does D2 do?" using its `.txt` tables first ([docs/working.md#what-d2-really-does](docs/working.md#what-d2-really-does)); write ours fresh.
- **Never release, deploy or touch a live server on your own.** Only the operator starts a release in this session: no `tools/changelog.ts release`, `desktop:dist`, build tag or live `deploy/` script. Live scripts refuse without a terminal; do not work around that.
- **Docs change with the code, same commit** ([how](docs/README.md#how-the-docs-stay-alive)). Run `npm run docs:affected`, update the living docs it lists, and add a new source file's line to [docs/reference/code-map.md](docs/reference/code-map.md) (`tests/docs.test.ts` enforces it). Records (`docs/audits/`, `docs/balance/`, `docs/design/`, `docs/perf/`, `docs/history/`, `docs/plans/`) are never rewritten to match the code.
- **Player-facing lines go in `changes/<ticket>.json`, never in `public/changelog.json`** ([schema and flags](docs/release.md#changelog-fragments)). Add Korean and Chinese (`ko`, `zh`, `zh-TW`) in `src/game/lang/`; coverage tests fail without them. A nerf only adds `"balance": true` on the owner's word.

## Checks and commands

Requires Node `>=22.18` (`.nvmrc` pins 22); `npm ci` at the root. All core tests pass with no Diablo II files.

- **Before commit (CI's checks):** `npx tsc`, `npx tsc -p desktop`, `npx tsc -p online`, `npx tsc -p online/test`, `npx vitest run --maxWorkers 2`.
- **Focused test:** `npx vitest run tests/<file>.test.ts` (or `-t "<name>"`). The full suite is 1,200+ files and over 15 min on CI (sharded 3); `tests/replayBench.test.ts` runs only when named explicitly.
- **Fork tool suites** are plain `node:test`, outside Vitest: `node --test tools/browser/test/*.test.mjs`, `tools/electrobun/test/*.test.mjs`, `tools/leaderboard/test/*.test.mjs`, `reddit/test/*.test.mjs`. Browser tests need `cd tools/browser && npm ci` first (it has its own lockfile; CI does this).
- **Docs check:** `node tools/docs.ts check`; `npm run docs:affected`.
- **Balance/simulation:** `npm run balance:check` for balance changes; `npm run balance:replay` for anything the simulation reads (`npm run balance:quick` runs the Node harness with no browser; see [docs/cloud.md#the-balance-harness-in-node](docs/cloud.md#the-balance-harness-in-node)).
- **Build web output:** `node tools/browser/lib/build-src.mjs` (→ `work/dist/...`), then `node tools/browser/lib/build-web.mjs --api-base <url> --build <id>` (→ `work/build/web`). Dev harness: `node tools/browser/serve.mjs --api-base <url> --build <id>` serves `http://127.0.0.1:5299/play/`. Details: [README.md](README.md) and [tools/browser/README.md](tools/browser/README.md).
- Never hand-edit generated output under `work/`, `extracted/` or `work/build/web`; no lint/format script is configured.

## Architecture notes

- Source is the TypeScript in `src/`, `play/`, `desktop/`, `tools/`, `tests/`; there is no de-minified tree or extracted desktop bundle. `src/main.ts` boots the page, `src/game/Game.ts` runs the game.
- **Browser-only runtime:** Node is only the dev harness, build/CI scripts, server and tests — never game logic. Play is gated on a local OPFS extraction of the player's own D2 files (`tools/browser/shim/`).
- `desktop/` is the upstream Electron app and setup/extractor (`npx tsc -p desktop`); `tools/electrobun/` is the fork's CEF shell loading the deployed site, released via `electrobun/v*` tags — do not confuse the two.
- `online/` holds the online Worker source and `online/test/` (types checked separately with `npx tsc -p online` / `-p online/test`; its tests also run in the root Vitest config). `deploy/` holds deploy configs/scripts.
- `tools/browser/` holds the fork shim: OPFS extraction, service worker, P2P asset sync, replay worker/verification, `build-src`/`build-web`, dev harness and `node:test` suites.

## Versioning and cross-repo parity

- **Numeric-only build IDs:** always `YYYYMMDD.N` (e.g. `20261224.2`, never a suffix) across `replay.lock.json`, `public/changelog.json`, `build.json` and the server's `D2S_BUILD`.
- **Parity:** `replay.lock.json` (in this repo and `../d2-private-server`) and `public/changelog.json[0].build` must carry the exact same build ID. Update locks in `../d2-private-server` with `D2S_BUILD=<YYYYMMDD.N> bun run bin/sync-replay-lock.ts`, then verify with `bun run bin/check-repo-sync.ts`.
- **Lockstep deploy:** whenever `replay.lock.json` (`lockId`) changes, deploy Cloudflare Pages (`tools/browser/deploy/pages/deploy.sh`) right after server cutover — `/ws-game` enforces an exact `lockId` match.

## Care areas

- **Simulation determinism:** anything the simulation reads must give the same output for the same inputs ([what it must not read](docs/reference/replay.md#the-same-at-every-tick)); run `npm run balance:replay`.
- **Saves:** an old save must still load ([Saves](docs/reference/saves.md)). A database migration cannot be undone on a live server — try it on a copy first.
- **Player text:** every line a player reads ships with Korean and Simplified/Traditional Chinese in `src/game/lang/`; the game text checklist in [docs/writing.md](docs/writing.md) is enforced by tests (for example, never "her"/"she" for the hero).
