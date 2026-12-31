# Make a release

> **Fork note:** This fork does not use upstream's VPS scripts, `.env.deploy`, or `api.d2s.smurfiez.com`. For live fork deploys (Cloudflare Pages + `https://d2s-api.smurfiez.com`), use [tools/browser/README.md](../../tools/browser/README.md), [.opencode/skills/game-update/SKILL.md](../../.opencode/skills/game-update/SKILL.md), and `../d2-private-server/AGENTS.md`.

The upstream desktop app and its installer, feed and release scripts were removed. This fork ships the browser client (Cloudflare Pages) and an optional Electrobun shell (GitHub Releases).

<!-- covers:
  tools/changelog.ts
  src/game/online/opening.ts
-->

## The web client

1. **Set the fork's settings** as needed (`node tools/project.ts set ...`, [the settings](../setup/README.md#1-the-settings-projectjson)). For real online play `domain` must be yours.
2. **Checks:** `npx tsc`, `npx tsc -p online`, `npx tsc -p online/test`, `npx vitest run --maxWorkers 2`, and `node tools/docs.ts check`.
3. **Changelog:** fork player-facing lines go directly in `public/changelog.json` (numeric `YYYYMMDD.N`, validated with `node tools/browser/lib/changelog.mjs check`), with Korean and Chinese copy in `src/game/lang/`.
4. **Build:** `npm run setup:assets`, `node tools/browser/lib/build-src.mjs`, then `npx vite build --outDir work/dist/web`; `node tools/browser/lib/build-web.mjs --from-source --input work/dist/web --api-base https://d2s-api.smurfiez.com --build <id>` assembles `work/build/web`.
5. **Deploy (operator only):** `env -u CLOUDFLARE_API_TOKEN tools/browser/deploy/pages/deploy.sh` builds and deploys the Pages project. When `replay.lock.json` changes, cut the server over in `../d2-private-server` right after and deploy Pages in the same window ([the game-update skill](../../.opencode/skills/game-update/SKILL.md)).

The upstream `deploy/deploy.sh`, `deploy/rollback.sh`, `deploy/site.sh` and `deploy/takedown.sh` remain for the Vitest suites and the legacy self-hosted site; they do not ship the desktop installers any more.

## The Electrobun shell

Build and release it with `tools/electrobun/` and `electrobun/v*` tags; see [tools/electrobun/README.md](../../tools/electrobun/README.md).
