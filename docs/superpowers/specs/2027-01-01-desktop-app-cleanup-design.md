# Remove Electron; Electrobun is the desktop app

*2027-01-01 — scope chosen in conversation: full repo + legacy deploy purge; remove the online
Worker's Electron checks too. Runs on `main` (clean tree after the mobile merge); the design docs
were cherry-picked to `main`.*

## Intent and why

The fork ships one desktop app: the Electrobun CEF shell in `tools/electrobun/` (loads the deployed
site at `https://d2s.smurfiez.com/play/`, released through `electrobun/v*` tags to GitHub
Releases). The upstream Electron app, its npm dependencies, build scripts, updater feed
(`/download/latest.yml`), Electron User-Agent anti-copy checks and Electron docs are still in
the repo. They are dead weight, create two desktop stories in the docs/site, and the site design
was still referencing them. This removes every Electron reference from living code, builds,
tests, deploy scripts and docs, keeping Electrobun and the browser port unchanged.

## Findings that shape it

- `desktop/` is not only the Electron shell. These pieces are used by the browser port and stay:
  - `desktop/setup/{index.html,setup.css,setup.ts,page.ts,d2look.ts,ember.ts,failure.ts}` — the
    setup screen; the live `/setup/` pages are built from it and the browser's own setup
    (`src/game/ownFiles/setup.ts`) imports its look/pages.
  - `desktop/extract-worker.ts` — bundled to `extract-worker.cjs`; the browser extraction runs it
    in a worker (`tools/browser/shim` + `build-web.mjs`).
  - `desktop/parts.ts` — part fingerprints/stamp, imported by `src/game/ownFiles/refresh.ts`,
    `tools/extract-parts.ts`, `tools/web/{import-worker,protocol,sw}.ts` and tests.
  - `desktop/setupBuild.ts` — esbuild options for the setup screen.
  - `desktop/api.ts` — the setup screen's types (`DesktopApi`, `SetupState`, `InstallCheck`,
    `SetupReason`, `Progress`; the browser shim `tools/browser/shim/bridge-desktop.js`
    implements the same `window.d2desktop` bridge).
  - `desktop/persist.ts` only exports `GAP_MS` to product code (`src/wiki/pages/saves.ts`);
    `desktop/betaPack.ts` only exports `packAt`/`packBytes` to `tools/replay/check.ts`.
- `desktop/build.ts` is the only producer of `extracted/desktop/dist/{setup,extract-worker.cjs,
  extract-parts.json}` that `build-web.mjs` and `serve.mjs` read; replacing it needs a new build
  script.
- 41 test files import `desktop/*`: some cover shared pieces above, the rest cover Electron-only
  shell modules and go with them.
- `online/src/integrity.ts` has `agentApart`, `officialApp`, `ourMacApp`,
  `OUR_ELECTRON_MAJORS`, `OUR_AGENT_NAMES`; callers are `online/src/index.ts` (run start / lease
  refusal on a foreign User-Agent) and `online/src/costGuard.ts`. `phoneCopy` (phones as copies)
  is separate and stays. `online/src/engines.ts` + `src/game/online/platform.ts` have a
  `blink/electron` platform family.
- `tools/electrobun/` has one doc sentence comparing with Electron; its shell, preload, release
  workflow and tests do not use any of the above and are not touched beyond that wording.
- `AGENTS.md` rules: historical records (`docs/audits/`, `docs/balance/`, `docs/design/`,
  `docs/perf/`, `docs/history/`, `docs/plans/`) are never rewritten. `docs/game-inventory/`,
  `docs/notes/`, `docs/superpowers/plans/` and dated `docs/superpowers/specs/` (including the
  2026-12-24 design) are treated as records here too and stay untouched.
- The Windows beta app (`desktop/build.ts --beta`, `desktop/identity.ts` beta, `desktop/betaPack.ts`
  main-process pack, preload `d2app.betaPack`) was Electron-only. Preview `/next/` pages
  (`VITE_PREVIEW`, `betaPage()`), `liveCopyHere/liveCopyApi/liveCopyBuild`, `onlinePage`, and the
  browser `src/game/online/betaPack.ts` pack flow are still live and stay.

## Goals

- No Electron app, dependency, script, updater feed, perf harness, Electron-only test or Electron
  User-Agent check remains in living code, builds or docs.
- Browser port behavior identical: `/play/`, `/setup/`, extraction, replay verification, online
  play, leaderboard and Electrobun shell all unchanged.
- The new-site design is Electrobun-only: no `/download/latest.yml`, no `D2_DESKTOP` Electron
  build variant.
- All checks pass: tsc (root, online, online/test), Vitest, node:test suites, docs checks.

## Non-goals

- Do not touch historical records: `docs/audits/`, `docs/balance/`, `docs/design/`,
  `docs/perf/`, `docs/history/`, `docs/plans/`, `docs/game-inventory/`.
- Do not change third-party package names (e.g. `electron-to-chromium` in
  `tools/deminify/package-lock.json`) or ignored build/node_modules output
  (`tools/electrobun/build/`, `tools/electrobun/node_modules/`, `tools/electrobun/.hutch/`).
- No change to the Electrobun shell, its preload, its release workflow or its tests; no deploy.
- Do not disturb the unrelated in-progress changes already in the working tree
  (`src/game/*`, `play/index.html`, `tools/browser/shim/*`, etc. on `mobile-android-apk`).

## Design

### 1. Move the shared pieces out of `desktop/`, delete the rest

- `src/setup/` ← `desktop/setup/*` (index.html, setup.css, setup.ts, page.ts, d2look.ts,
  ember.ts, failure.ts) and the setup types from `desktop/api.ts` → `src/setup/types.ts` (keep
  only what the screen and bridge need; drop Electron-only members). Update imports in
  `src/game/ownFiles/setup.ts`, `src/game/ownFiles/refresh.ts`, tests.
- `tools/extract/parts.ts` ← `desktop/parts.ts`; `tools/extract/worker.ts` ←
  `desktop/extract-worker.ts`; `tools/setup-build.ts` ← `desktop/setupBuild.ts`. Update imports
  in `tools/extract-parts.ts`, `tools/web/*`, `src/game/ownFiles/refresh.ts`, tests.
- `GAP_MS` moves out of `desktop/persist.ts` (e.g. `src/wiki/pages/saves.ts` or a small shared
  module); `packAt`/`packBytes` move out of `desktop/betaPack.ts` into `tools/replay/`.
- Delete the rest of `desktop/` (Electron shell, updater, packaging, identity, asar check,
  builder config `electron-builder.json`, `tsconfig.json`, `dmg/`, `icon.ico`, `installer.nsh`,
  `entitlements.mac.plist`, `shims.d.ts`, etc.). After the move no `desktop/` directory and no
  `desktop/…` import remains.
- New script `tools/browser/lib/build-setup-assets.mjs` (replaces `desktop/build.ts`'s site
  outputs): builds, with esbuild + `tools/setup-build.ts`, `work/dist/setup/` (setup screen,
  marked `index.html`, `icon-512.png`, Cinzel fonts), `work/dist/extract-worker.cjs` and
  `work/dist/extract-parts.json`. (The Electron app's web bundle, main/preload, icon, licence
  copy and replay-kit packaging are not built; `tools/replay/kit.ts` stays a standalone CLI.)
- `build-web.mjs` defaults: `setupDir` → `work/dist/setup`, `extractWorker` →
  `work/dist/extract-worker.cjs`; `tools/browser/serve.mjs` defaults likewise;
  `deploy.sh` runs the asset script before `build-web` (or documents the required step) and its
  header comment is updated.
- `package.json`: remove `main`, `desktopName` (if unused), scripts `desktop:build`, `desktop:dev`,
  `desktop:dist`, `desktop:dist:win`, `desktop:dist:linux`; add the setup-assets build script;
  remove `electron`, `electron-builder`, `electron-updater` from devDependencies and their
  override; regenerate `package-lock.json`.
- Delete `desktop/tsconfig.json`; remove `npx tsc -p desktop` from `.github/workflows/ci.yml`
  and from AGENTS/README check lists.

### 2. Perf, replay and build tools

- Delete `tools/perf/electron.ts` and the Electron-launch harnesses that depend on it
  (`tools/perf/desktop.ts`, Electron paths in `fireKit.ts`, `longrun.ts`, `software.ts`); keep
  the browser/CDP perf harness where it does not need Electron.
- `tools/replay/{kit.ts,kitWorker.ts,kitParity.ts}`: remove `--electron`, `ELECTRON_RUN_AS_NODE`
  and Electron comments; they run under Node only.
- `tools/build-id.ts`, `tools/code-notice.ts`, `tools/browser/shim/*` comments referencing the
  Electron app/electron-builder rewritten to the browser/Electrobun wording. Dead helpers used
  only by the Electron updater (`toLatestYmlVersion`, `stampLatestYml`) removed with their tests.

### 3. Online Worker and game

- `online/src/integrity.ts`: delete `agentApart`, `officialApp`, `ourMacApp`,
  `OUR_ELECTRON_MAJORS`, `OUR_AGENT_NAMES` and the Electron branch of `phoneCopy`. Remove the
  User-Agent foreign-app call sites in `online/src/index.ts` and `online/src/costGuard.ts`, and
  any now-unused foreign-app bookkeeping that only those call sites used. Keep `phoneCopy` and
  its phone mark. Update `online/src/account.ts` comments.
- `online/src/engines.ts`: drop `electron` from the family pattern (old DB rows stay as stored;
  a header naming an unknown family reads as `other`).
- `src/game/online/platform.ts`: drop the `electron` family and its Electron UA branch; update
  the doc comment. Update `tests/platformFamily.test.ts` and online tests that pass
  `blink/electron` as a platform.
- Windows beta-app product code that only the Electron beta build used is removed:
  `VITE_BETA_APP`/`betaApp()` from `src/game/online/config.ts` and its callers, and the
  `d2app.betaPack` bridge member + `app.betaPack` path in `src/game/online/api.ts` (verify the
  Electrobun preload exposes none of it; if it does, keep that path). Keep `betaPage`,
  `liveCopyHere`, `liveCopyApi`, `liveCopyBuild`, `onlinePage` and the browser `betaPack.ts`
  sending flow. `tests/betaApp.test.ts` is split: its surviving product assertions
  (`onlineApi`, `betaPage`, `liveCopyHere`, `liveCopyBuild`, `onlinePage`, browser pack) move to
  a trimmed test; Electron beta-app assertions go.
- `src/game/diagnostics.ts`: remove the Electron executable/asar check wording; update
  `tests/diagnostics.test.ts`.
- Remaining `src/game` comments naming Electron (`frontend/exit.ts`, `frontend/screens.ts`,
  `gamepad.ts`, `numberText.ts`, `online/pageSession.ts`) reworded to the Electrobun shell /
  neutral desktop wording.

### 4. Tests

- Delete tests of deleted Electron shell modules (from the mapping: `desktopFullScreen`,
  `desktopAngle`, `betaApp`, `desktopClearStaging`, `desktopOnline`, `desktopRestart`,
  `desktopUpdate`, `playerReplayKitLease`, `playerReplayKits`, `desktopPermissions`,
  `onlineProviderSignIn`, `desktopWiki`, `desktopInstallChoice`, `desktopExtractionEnd`,
  `desktopLinuxInstalls`, `desktopGpuBlocklist`, `updateWatchdog`, `updateAttempt`,
  `playerReplayApp`, `playerReplayAppReview`, `playerReplayJunction`, `fullScreenOption`,
  `desktopPageGone`, `desktopSwapRecovery`, `updateLine`, `desktopPlayerFont`,
  `installerCheck`, `desktopDevTools`, `desktopThrottling`, `desktopAsarIntegrity`,
  `leaderboardQueue`, `oldBuild/*` and `online/test/foreignAgent.test.ts`).
- Keep and re-point tests of the shared pieces (`desktopSetupBundle`, `desktopParts`,
  `extractorCrash`, `partsPins`, `gameTables`, `rememberedFiles`, `cascIndex`, `cascRoot`,
  `damagedMpq`, `setupWrongFolder`, `emptyActRosterRefused`, `setupFailureReport`, `readRetry`,
  `extractCheck`, `notices`, `warlockMissingCue`, the phone-copy assertions from
  `foreignAgent.test.ts`, etc.). Trim tests that mix shared and Electron modules
  (`diskSpace*`, `savePersist`, `hardcoreGraves`, `saveCopy`, `betaPack`, `codeNotice`,
  `project`, `hashSounds`, `kofiAsk`) to their surviving subject, or delete when the subject is
  Electron-only. Never weaken a surviving product assertion.
- Update `tools/browser/test` paths that hard-code `extracted/desktop/dist/*`
  (`lane-seam.test.mjs`, `routes.test.mjs`, `build-web.test.mjs` as needed) and
  `tools/browser/README.md`.

### 5. Legacy deploy purge

- Delete the Electron feed/download/release pipeline: `deploy/feeds.ts`,
  `deploy/downloads.sh`, `deploy/live-release.sh`, `deploy/live-release.md`,
  `deploy/beta-app.md`, `deploy/beta-update.md`, plus feed/installer staging blocks in
  `deploy/release-remote.sh` and installer/feed checks in `deploy/takedown.sh`.
- Keep the takedown runbook and its script (not Electron-specific): update its removed-feed
  checks. Keep living deploy docs that describe fork Pages deploys; remove/rewire legacy deploy
  docs that drove Electron releases.
- Delete tests whose only subject was deleted (`downloadsRelease`, `releaseLayout`, `stage`,
  `updateClearDeep`, `liveKits` if feed/release-only, `betaApp`, etc.); update `takedown.test.ts`,
  `landingDownloads.test.ts`, `seo.test.ts`, `plainSite.test.ts` and `deploy/README.md` where
  they referenced the removed scripts/feeds.

### 6. Site design updates (Electrobun only)

Edit `docs/superpowers/specs/2027-01-01-site-new-layout-design.md` to:
- Drop `/download/latest.yml` (no source copy, no `stampLatestYml`; the Electron updater that
  read it is deleted). Legacy `/download/*` redirects keep pointing to GitHub Releases.
- Remove the `D2_DESKTOP` Electron wiki variant and Electron build notes from chrome/vite
  sections (the Electron build that used them is gone); describe Electrobun only.
- Keep the fork CTAs as agreed: Play in the browser primary, desktop app = Electrobun GitHub
  Releases.

### 7. Living docs

Update living docs only: `README.md`, `AGENTS.md`, `docs/README.md`,
`docs/reference/desktop.md` (delete; link `tools/electrobun/README.md` or a short reference),
`docs/reference/code-map.md` (moved/deleted files, new `src/setup/`, `tools/extract/*`,
`tools/setup-build.ts`, `tools/browser/lib/build-setup-assets.mjs`), `docs/reference/provenance.md`,
`docs/cloud.md`, `docs/setup/README.md`, `docs/start-here/{run-the-game,make-a-release}.md`,
`docs/release.md`, `docs/architecture/README.md`, `docs/takedown.md`, `deploy/README.md`,
`tools/browser/README.md`, `tools/electrobun/README.md` (one Electron comparison sentence),
`.opencode/skills/game-update/SKILL.md`; whatever `npm run docs:affected` lists. `docs/notes/*`
that are living notes mentioning Electron updated, historical records untouched.

### 8. Verification

- `grep -rni electron` over tracked files: only the historical records listed in Non-goals
  (incl. `docs/notes/`, dated specs/plans), this removal design record,
  `tools/electrobun/llms.txt`, the third-party `electron-to-chromium` lockfile entry, and
  ignored build artifacts may match; zero matches in `src/`, `tools/`, `online/`, `tests/`,
  `deploy/`, `package.json`, workflows and living docs.
- `npx tsc`, `npx tsc -p online`, `npx tsc -p online/test`; no `-p desktop`.
- Full Vitest suite; `node --test tools/browser/test/*.test.mjs`,
  `tools/electrobun/test/*.test.mjs`, `tools/leaderboard/test/*.test.mjs`,
  `reddit/test/*.test.mjs`; `node tools/docs.ts check` + `npm run docs:affected`.
- Build check: `node tools/browser/lib/build-setup-assets.mjs` produces
  `work/dist/{setup,extract-worker.cjs,extract-parts.json}`; `vite build --outDir work/dist/web`
  then `build-web.mjs --from-source --api-base https://d2s-api.smurfiez.com --build <build>
  --verify-lock` succeeds with the new defaults (or report the exact missing local prerequisite).
- Confirm Electrobun suite and release workflow files untouched. No deploy.

## What is left to the builder

File-by-file mapping of the 41 tests to deleted/kept/trimmed states, exact new module paths and
import updates, trimming the mixed tests without weakening surviving assertions, which legacy
deploy scripts/tests go vs get rewired, and the exact wording of the living-doc updates.
