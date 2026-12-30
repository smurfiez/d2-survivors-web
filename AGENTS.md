# AGENTS.md — d2-survivors-web

## Versioning & Cross-Repo Parity

- **Versioning (numeric-only):** Always use purely numeric `YYYYMMDD.N` build IDs (e.g. `20261224.2`, never `-fork.N` or other suffixes) across `replay.lock.json`, `public/changelog.json`, `build.json`, and server `D2S_BUILD`.
- **Cross-repo parity:** Keep `replay.lock.json` (in both `d2-survivors-web` and `../d2-private-server`) and `public/changelog.json[0].build` on the exact same `YYYYMMDD.N` ID. Update locks via `D2S_BUILD=<YYYYMMDD.N> bun run bin/sync-replay-lock.ts` in `../d2-private-server` and verify with `bun run bin/check-repo-sync.ts`.
- **Lockstep deploy:** Whenever `replay.lock.json` (`lockId`) changes, deploy Cloudflare Pages (`tools/browser/deploy/pages/deploy.sh`) right after server cutover because `/ws-game` enforces an exact `lockId` match.

# D2 Survivors

The short rules for an AI assistant working in this repository. People: [CONTRIBUTING.md](CONTRIBUTING.md) says the same with more room.

- **Start here:** [README.md](README.md), [the docs' index](docs/README.md), then [the project's rules](docs/working.md): the game's design, how balance is judged, who decides what. Before you change a system, read its reference doc and [its lessons](docs/history/lessons.md).
- **Never commit `public/d2`, an MPQ or any Blizzard file** (`tests/noGameFiles.test.ts`), **nor a secret, an address or a player's data** (`tests/noSecrets.test.ts`). Never print a key's value.
- **What Diablo II 1.14d does** (a formula, an AI, a missile): its tables first ([docs/working.md](docs/working.md#what-d2-really-does)). Write ours fresh; never copy the original's code into the repository.
- **No game files here?** Normal: the tests pass without them ([docs/cloud.md](docs/cloud.md)).
- **Checks before a commit:** `npx tsc`, `npx tsc -p desktop` and `npx vitest run`.
- **Docs change with the code, in the same commit** ([how](docs/README.md#how-the-docs-stay-alive)). A new source file gets its line in [the code map](docs/reference/code-map.md). Records (`docs/audits/`, `balance/`, `design/`, `perf/`...) and `docs/history/` are never rewritten to match the code.
- **The balance harness** plays in Node with no browser: [docs/cloud.md](docs/cloud.md#the-balance-harness-in-node).
- **Never release, deploy or touch a live server on your own.** Only a person starts one, in words, in this session: no `tools/changelog.ts release`, `desktop:dist`, build tag or live `deploy/` script without it. The live scripts refuse to run without a terminal; don't work around that.
- **Player-facing lines** go in `changes/<ticket>.json`, never in `public/changelog.json` ([docs/release.md](docs/release.md#changelog-fragments)).
