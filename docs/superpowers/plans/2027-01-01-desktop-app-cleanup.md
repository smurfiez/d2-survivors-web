# Desktop-App Cleanup (Remove Electron) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans (or the workspace's Single-agent mode) to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove the upstream Electron desktop app and every Electron reference from living code, builds, tests, deploy scripts and docs, while keeping the browser port and the Electrobun shell working.

**Architecture:** Shared pieces still needed by the browser port move out of `desktop/` into `src/setup/` and `tools/extract/` and are built by a new `tools/browser/lib/build-setup-assets.mjs` into `work/dist/`. The Electron shell, deps, updater feed, Electron User-Agent checks and feed/deploy pipeline are deleted. Runs on clean `main`.

**Tech Stack:** TypeScript/Vite/Vitest, esbuild, Node 22+, node:test, bash deploy scripts, Cloudflare Worker (online/).

**Spec:** `docs/superpowers/specs/2027-01-01-desktop-app-cleanup-design.md`

## Global Constraints

- Work on `main`; do not touch historical records: `docs/audits/`, `docs/balance/`, `docs/design/`, `docs/perf/`, `docs/history/`, `docs/plans/`, `docs/game-inventory/`, `docs/notes/`, `docs/superpowers/plans/`, dated `docs/superpowers/specs/`.
- Do not change `tools/electrobun/` shell, preload, tests or release workflow; only strip Electron wording from its README and `scripts/post-build.mjs` comment. `tools/electrobun/llms.txt` stays.
- Never weaken a surviving product assertion; tests of deleted modules are deleted, mixed tests are trimmed to their surviving subject.
- No Blizzard files/secrets committed; no deploy; commit each task by explicit path.
- After each task: `npx tsc` (once the Electron shell is deleted: `npx tsc`, `npx tsc -p online`, `npx tsc -p online/test` only; the root tsconfig includes `tests` and `src`).
- `git add` only the files each task lists; keep unrelated files out.

## Review Focus

- `/setup/` and `/setup.html` still serve the setup screen with the right script paths, icon, fonts (`markHtml` origin meta) after the move and new build script.
- Extractor worker + `extract-parts.json` paths agree across `build-web.mjs`, `serve.mjs`, `setup-routes.mjs`, deploy script and browser tests.
- Phone-copy moderation (`online/src/integrity.ts phoneCopy`, `stopForeignApp`) still marks phone runs after removing Electron-UA checks; old `blink/electron` DB rows remain readable.
- Preview `/next/` beta behavior (`betaPage`, `liveCopyHere/Api/Build`, `onlinePage`, browser sim-pack sending) survives removal of the Windows beta app code.
- `deploy/takedown.sh` and `deploy/release-remote.sh` still parse and pass their tests after stripping feed/installer blocks.

---

### Task 1: Move the shared setup/extractor/parts modules out of `desktop/`

**Files:**
- Create: `src/setup/index.html`, `src/setup/setup.css`, `src/setup/setup.ts`, `src/setup/page.ts`, `src/setup/d2look.ts`, `src/setup/ember.ts`, `src/setup/failure.ts`, `src/setup/types.ts`
- Create: `tools/extract/parts.ts`, `tools/extract/worker.ts`, `tools/setup-build.ts`, `tools/replay/betaPack.ts`
- Modify: `src/game/ownFiles/setup.ts`, `src/game/ownFiles/refresh.ts`, `src/wiki/pages/saves.ts`, `tools/extract-parts.ts`, `tools/web/import-worker.ts`, `tools/web/protocol.ts`, `tools/web/sw.ts`, `tools/replay/check.ts`
- Modify (temporary compat until Task 4): remaining `desktop/*.ts` imports of moved modules; tests importing moved modules (`tests/notices.test.ts`, `desktopParts`, `extractorCrash`, `gameTables`, `rememberedFiles`, `partsPins`, `cascIndex`, `cascRoot`, `damagedMpq`, `readRetry`, `setupFailureReport`, `setupWrongFolder`, `emptyActRosterRefused`, `diskSpace`, `desktopSetupBundle`, `codeNotice`, `warlockMissingCue`, `betaPack`)
- Delete: `desktop/persist.ts` (move `GAP_MS` constant into `src/wiki/pages/saves.ts` where only product consumer lives), `tests/savePersist.test.ts`

**Interfaces:**
- Consumes: existing module contents.
- Produces: `src/setup/types.ts` exports `ErrorDetail`, `StepState`, `SetupReason`, `InstallCheck`, `SetupState`, `Progress`, `DesktopApi` (the bridge interface `tools/browser/shim/bridge-desktop.js` implements as `window.d2desktop`). `tools/extract/parts.ts` exports `partFingerprints`, `PartsFile`, `DataCheck`, `Stamp`, `checkData`, `fingerprintsOf`, `forgetParts`, `frontEndCurrent`, `HOLLOW_BELOW`, `stampAfter`, `wholeManifest`, `outdatedParts`. `tools/setup-build.ts` exports `setupBuild(root: string, out?: string): BuildOptions`. `tools/replay/betaPack.ts` exports `packAt`, `packBytes`.

- [ ] **Step 1: Move files with git mv**

```bash
mkdir -p src/setup tools/extract
git mv desktop/setup/index.html src/setup/index.html
git mv desktop/setup/setup.css src/setup/setup.css
git mv desktop/setup/setup.ts src/setup/setup.ts
git mv desktop/setup/page.ts src/setup/page.ts
git mv desktop/setup/d2look.ts src/setup/d2look.ts
git mv desktop/setup/ember.ts src/setup/ember.ts
git mv desktop/setup/failure.ts src/setup/failure.ts
git mv desktop/api.ts src/setup/types.ts
git mv desktop/parts.ts tools/extract/parts.ts
git mv desktop/extract-worker.ts tools/extract/worker.ts
git mv desktop/setupBuild.ts tools/setup-build.ts
git mv desktop/betaPack.ts tools/replay/betaPack.ts
```

- [ ] **Step 2: Fix moved modules' internal paths and trim**

In `src/setup/*.ts` adjust relative imports from `../../src/...` → `../...`, `../../tools/...` → `../../tools/...` (unchanged), `../api.ts` → `./types.ts`, and `./setup.css` stays. In `tools/extract/parts.ts` and `tools/extract/worker.ts` adjust `../tools/...` paths if needed (they stay `../...`). In `tools/setup-build.ts` entry becomes `join(root, 'src', 'setup', 'setup.ts')` and provenance imports stay `../tools/...`. In `tools/replay/betaPack.ts` keep only `packAt`/`packBytes` plus their private helpers; drop the Electron main-process pack builder and its imports. Move `export const GAP_MS = 3000;` into `src/wiki/pages/saves.ts` and delete `desktop/persist.ts`.

- [ ] **Step 3: Update product and tool imports**

Replace import specifiers to the new paths in `src/game/ownFiles/setup.ts` (`../../../desktop/setup/...` → `../../../src/setup/...`), `src/game/ownFiles/refresh.ts` (`DataCheck` from `../../../tools/extract/parts.ts`), `tools/extract-parts.ts`, `tools/web/{import-worker,protocol,sw}.ts`, `tools/replay/check.ts`, `src/wiki/pages/saves.ts`. For files still in `desktop/` that the Electron shell compiles (`desktop/main.ts`, `build.ts`, `updates.ts`, `space.ts`, `installChoice.ts`, etc.), point them at `../src/setup/*`, `../tools/extract/parts.ts`, `../tools/setup-build.ts`, `../tools/replay/betaPack.ts` so `npx tsc -p desktop` stays green for now.

- [ ] **Step 4: Update tests' import paths for moved modules**

Update all test files listed in Files to the new specifiers (`../src/setup/*`, `../tools/extract/parts.ts`, `../tools/setup-build.ts`, `../tools/replay/betaPack.ts`). Trim `tests/diskSpace.test.ts` to imports from `src/setup/failure.ts` only if it imported `desktop/space.ts`; keep disk/failure assertions. Trim `tests/betaPack.test.ts` to the `/next/` browser path plus `packAt`/`packBytes` parity; delete the desktop main-process case. Delete `tests/savePersist.test.ts` (subject was `desktop/persist.ts`).

- [ ] **Step 5: Run checks**

Run: `npx tsc && npx tsc -p desktop && npx vitest run tests/desktopParts.test.ts tests/desktopSetupBundle.test.ts tests/codeNotice.test.ts tests/notices.test.ts tests/betaPack.test.ts tests/diskSpace.test.ts tests/cascRoot.test.ts tests/extractorCrash.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add -A src/setup tools/extract tools/setup-build.ts tools/replay/betaPack.ts src/game/ownFiles src/wiki/pages/saves.ts tools/extract-parts.ts tools/web tools/replay/check.ts tests desktop
git commit -m "refactor: move setup screen, extractor worker and part fingerprints out of desktop/"
```

---

### Task 2: New setup-assets build script and `work/dist` defaults

**Files:**
- Create: `tools/browser/lib/build-setup-assets.mjs`, `tools/browser/test/setup-assets.test.mjs`
- Modify: `tools/browser/lib/build-web.mjs` (`DEFAULTS.setupDir`, `DEFAULTS.extractWorker`), `tools/browser/serve.mjs`, `tools/browser/lib/setup-routes.mjs`, `tools/browser/deploy/pages/deploy.sh`, `tools/browser/README.md`
- Modify tests hard-coding `extracted/desktop/dist/*`: `tools/browser/test/lane-seam.test.mjs`, `routes.test.mjs`, `setup-routes.test.mjs`, `sync.test.mjs`, `boot-contract.test.mjs`

**Interfaces:**
- Consumes: `tools/setup-build.ts` `setupBuild(root, out)`, `tools/extract/worker.ts`, `tools/extract-parts.ts` `extractParts(root)`, `tools/provenance/notice.ts` `markHtml`, `buildCommit`, `releaseMark`.
- Produces: `node tools/browser/lib/build-setup-assets.mjs [--out <dir>]` (default `work/dist`) writing `<out>/setup/index.html`, `<out>/setup/setup.js`, `<out>/setup/setup.css`, font files, `<out>/setup/icon-512.png`, `<out>/extract-worker.cjs`, `<out>/extract-parts.json`.

- [ ] **Step 1: Write the failing test**

In `tools/browser/test/setup-assets.test.mjs`, run the script with `--out <tmp>` via `child_process.execFileSync(process.execPath, [script, '--out', tmp])` and assert: exit 0; files `setup/index.html`, `setup/setup.js`, `setup/setup.css`, `setup/icon-512.png`, `extract-worker.cjs`, `extract-parts.json` exist; `setup/index.html` contains `d2s-origin` meta and `/setup/`-servable `<script type="module" src="setup.js">`; `extract-parts.json` parses with `parts` and `frontEnd` keys.

- [ ] **Step 2: Run it to verify it fails**

Run: `node --test tools/browser/test/setup-assets.test.mjs`
Expected: FAIL (script missing).

- [ ] **Step 3: Implement the script**

Port the non-Electron parts of `desktop/build.ts`: esbuild `setupBuild(root, out)` (bundle `src/setup/setup.ts`, CSS, font loaders), esbuild node cjs bundle of `tools/extract/worker.ts` with `codeBanner(releaseMark(buildCommit(root)))` and `'process.env.NODE_ENV': '"production"'`, `markHtml(readFileSync(src/setup/index.html), releaseMark(buildCommit(root)))` written to `<out>/setup/index.html`, copy `public/icon-512.png`, copy Cinzel/other fonts required by `setup.css` as the old build did (verify output file list against `extracted/desktop/dist/setup/`), write `extract-parts.json` from `extractParts(root)`. Accept `--out`; default `join(root, 'work/dist')`. Do not build web/main/preload/replay-kit/icon.ico/LICENSE.

- [ ] **Step 4: Switch defaults and paths**

`build-web.mjs`: `setupDir: path.join(REPO_ROOT, "work/dist/setup")`, `extractWorker: path.join(REPO_ROOT, "work/dist/extract-worker.cjs")`. `serve.mjs`: `--web` default `work/dist/web` (or legacy fallback only if present), `--kit` default `work/dist/replay-kit`, `--setup`/extract-worker from `work/dist`; remove `extracted/desktop/dist/web` fallback. `setup-routes.mjs` `SETUP_DIR` → `work/dist/setup`. `deploy.sh`: run `node tools/browser/lib/build-setup-assets.mjs` before `vite build`/`build-web`; update header prerequisites. Update the browser tests' paths to `work/dist/...` (skip messages updated accordingly).

- [ ] **Step 5: Run checks**

Run: `node --test tools/browser/test/setup-assets.test.mjs tools/browser/test/routes.test.mjs tools/browser/test/lane-seam.test.mjs tools/browser/test/setup-routes.test.mjs && npx tsc`
Expected: PASS (lane-seam/setup-routes may skip if `work/dist` not built until script runs; run script first in the test command or in the test itself).

- [ ] **Step 6: Commit**

```bash
git add tools/browser/lib/build-setup-assets.mjs tools/browser/test/setup-assets.test.mjs tools/browser/lib/build-web.mjs tools/browser/serve.mjs tools/browser/lib/setup-routes.mjs tools/browser/deploy/pages/deploy.sh tools/browser/README.md tools/browser/test/lane-seam.test.mjs tools/browser/test/routes.test.mjs tools/browser/test/setup-routes.test.mjs tools/browser/test/sync.test.mjs tools/browser/test/boot-contract.test.mjs
git commit -m "feat(setup): build setup screen and extractor assets into work/dist"
```

---

### Task 3: Remove the Windows beta-app-only product code and Electron online checks

**Files:**
- Modify: `src/game/online/config.ts`, `src/game/online/api.ts`, `src/game/online/betaPack.ts`, `src/game/online/lines.ts`, `src/game/simPack.ts`, `src/game/Game.ts`, `src/game/frontend/updates.ts`
- Modify: `online/src/integrity.ts`, `online/src/index.ts`, `online/src/costGuard.ts`, `online/src/account.ts`, `online/src/engines.ts`
- Modify: `src/game/online/platform.ts`, `src/game/diagnostics.ts`
- Modify: `src/game/frontend/exit.ts`, `src/game/frontend/screens.ts`, `src/game/gamepad.ts`, `src/game/numberText.ts`, `src/game/online/pageSession.ts` (comments only)
- Modify/Delete tests: split `tests/betaApp.test.ts` into `tests/previewBeta.test.ts` (kept product assertions), update `tests/betaPackStart.test.ts`, delete `online/test/foreignAgent.test.ts` (move phone assertions to `online/test/phoneCopy.test.ts`), update `online/test/replays.test.ts`, `online/test/replayCost.test.ts`, `tests/platformFamily.test.ts`, `tests/diagnostics.test.ts`

**Interfaces:**
- Consumes: `phoneCopy`/`stopForeignApp` mark mechanics, existing `betaPage`, `liveCopyHere`, `liveCopyApi`, `liveCopyBuild`, `onlinePage`, browser `ownPack`/`sendBetaPack`.
- Produces: `src/game/online/config.ts` without `VITE_BETA_APP`/`betaApp`; `liveCopyHere(env) = betaPage(env) || (!!env.DEV && !!env.VITE_LIVE_API)`. `online/src/integrity.ts` without `agentApart`/`officialApp`/`ourMacApp`/`OUR_ELECTRON_MAJORS`/`OUR_AGENT_NAMES`; `phoneCopy(log)` without `ourMac` param. `PlatformFamily` = `${'webkit'|'blink'|'gecko'|'other'}/${'ios'|'android'|'desktop'}`; `online/src/engines.ts` family regex matches that.

- [ ] **Step 1: Write/adjust tests first**

Write `tests/previewBeta.test.ts` carrying over from `tests/betaApp.test.ts` the assertions for `onlineApi` (runtime base, dev, preview, live open/closed), `betaPage`, `liveCopyHere` (preview true, dev+VITE_LIVE_API true, release false, no `VITE_BETA_APP` path), `liveCopyApi`, `liveCopyBuild`, `onlinePage`; delete the Electron beta-app cases. Adjust `tests/betaPackStart.test.ts` to drop `d2app.betaPack` main-process case and keep browser pack cases. Update `tests/platformFamily.test.ts` (no electron UA/family; regex `/^(blink|webkit|gecko|other)\/(desktop|ios|android)$/`). Update online replays/replayCost platform fixtures from `'blink/electron'` to `'blink/desktop'`; delete `online/test/foreignAgent.test.ts` and add `online/test/phoneCopy.test.ts` with its `phoneCopy` assertions (phone families marked, desktop/undefined/unknown not, legacy `blink/electron` header not treated as a phone). `tests/diagnostics.test.ts`: remove asar/Electron executable assertions, keep rest.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/previewBeta.test.ts tests/platformFamily.test.ts online/test/phoneCopy.test.ts tests/diagnostics.test.ts`
Expected: FAIL (removed symbols still referenced / old behavior).

- [ ] **Step 3: Implement product and server changes**

`src/game/online/config.ts`: delete `VITE_BETA_APP` field, its `onlineApi` branch, `betaApp()` and its `liveCopyHere` term; rewrite comments that referenced `desktop/build.ts --beta`, `deploy/beta-app.md`, `deploy/beta-update.md`. `src/game/online/api.ts`: remove `betaPack?` bridge member and the `...(app.betaPack && …)` branch (confirm via `grep -rn "d2app\|betaPack" tools/electrobun/src` that the Electrobun preload does not provide it; if it does, keep that path and note it). Update comments in `betaPack.ts`, `lines.ts`, `simPack.ts`, `Game.ts`, `updates.ts`. `online/src/integrity.ts`: remove `agentApart`, `officialApp`, `ourMacApp`, `OUR_ELECTRON_MAJORS`, `OUR_AGENT_NAMES`, Electron branch in `phoneCopy`; remove their call sites in `index.ts` and `costGuard.ts` and any foreign-app bookkeeping used only there (keep `phoneCopy` marks/`stopForeignApp`), update `account.ts` comment. `online/src/engines.ts`: drop `electron` from `FAMILY`. `src/game/online/platform.ts`: drop `electron` from type and `platformFamily` branch; update doc comment. `src/game/diagnostics.ts`: remove Electron executable/asar wording and any exports used only by the Electron app (check callers; keep the rest). Reword Electron comments in the five `src/game` files listed.

- [ ] **Step 4: Run checks**

Run: `npx tsc && npx tsc -p online && npx tsc -p online/test && npx vitest run tests/previewBeta.test.ts tests/betaPackStart.test.ts tests/platformFamily.test.ts tests/diagnostics.test.ts online/test/phoneCopy.test.ts online/test/replays.test.ts online/test/replayCost.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/game online/src online/test tests
git commit -m "refactor(online): drop Windows beta-app code and Electron User-Agent checks"
```

---

### Task 4: Delete the Electron shell, Electron-only tests, deps, scripts and CI step

**Files:**
- Delete: the rest of `desktop/` (after Task 1: `afterPack.ts`, `angle.ts`, `asarIntegrity.ts`, `build.ts`, `devTools.ts`, `dist.ts`, `fullScreen.ts`, `gpuBlocklist.ts`, `graves.ts`, `identity.ts`, `installChoice.ts`, `linuxInstalls.ts`, `main.ts`, `mainErrors.ts`, `make-icon.ts`, `online.ts`, `pageGone.ts`, `permissions.ts`, `playerFont.ts`, `preload.ts`, `replayKits.ts`, `replays.ts`, `report.ts`, `restart.ts`, `saveCopy.ts`, `shims.d.ts`, `space.ts`, `swap.ts`, `throttling.ts`, `updateAttempt.ts`, `updateWatchdog.ts`, `updates.ts`, `verify-package.ts`, `wiki.ts`, `electron-builder.json`, `entitlements.mac.plist`, `icon.ico`, `installer.nsh`, `dmg/`, `tsconfig.json`)
- Delete tests: `desktopFullScreen`, `desktopAngle`, `desktopClearStaging`, `desktopOnline`, `desktopRestart`, `desktopUpdate`, `desktopPermissions`, `onlineProviderSignIn`, `desktopWiki`, `desktopInstallChoice`, `desktopExtractionEnd`, `desktopLinuxInstalls`, `desktopGpuBlocklist`, `updateWatchdog`, `updateAttempt`, `playerReplayApp`, `playerReplayAppReview`, `playerReplayJunction`, `playerReplayKitLease`, `playerReplayKits`, `fullScreenOption`, `desktopPageGone`, `desktopSwapRecovery`, `updateLine`, `desktopPlayerFont`, `installerCheck`, `desktopDevTools`, `desktopThrottling`, `desktopAsarIntegrity`, `leaderboardQueue`, `saveCopy`, `diskSpaceSizesThatRoundAlike`, `oldBuild/*`
- Modify (trim to surviving subject, delete if none): `tests/hardcoreGraves.test.ts` (keep `src/game` seal assertions if present, drop `desktop/graves.ts`/`saveCopy.ts` stores), `tests/betaApp.test.ts` (delete after Task 3 split), `tests/codeNotice.test.ts`, `tests/desktopSetupBundle.test.ts`, `tests/notices.test.ts`, `tests/hashSounds.test.ts`, `tests/kofiAsk.test.ts`, `tests/project.test.ts`, `tests/offlineNoServer.test.ts`, `tests/verifiedClimbsQueue.test.ts`, `tests/leaderboardSend`? (only if it reads a deleted file), `tools/browser/test/boot-contract.test.mjs`, `tools/browser/test/sync.test.mjs` (already updated paths)
- Modify: `package.json`, `package-lock.json`, `.github/workflows/ci.yml`

**Interfaces:**
- Consumes: Task 1–3 outputs.
- Produces: no `desktop/` directory; `package.json` without `main`, `desktopName`, `desktop:*` scripts, `electron`, `electron-builder`, `electron-updater`, and the `electron-updater` override; adds `"setup:assets": "node tools/browser/lib/build-setup-assets.mjs"`. CI types job runs `npx tsc`, `npx tsc -p online`, `npx tsc -p online/test` only.

- [ ] **Step 1: Delete the Electron tree and Electron-only tests**

Use `git rm -r desktop` after confirming only the listed files remain, and `git rm` the listed test files. For mixed tests (`hardcoreGraves`, `codeNotice`, `desktopSetupBundle`, `notices`, `hashSounds`, `kofiAsk`, `project`): check each reference to `desktop/`; update to moved paths or delete only Electron-only assertions; if a file only tests a deleted module, delete it.

- [ ] **Step 2: Update package.json, lockfile and CI**

Remove the fields/deps/scripts listed in Interfaces; keep `desktop:build`-style needs covered by `setup:assets`. Regenerate the lockfile with `npm install --package-lock-only`. Remove `- run: npx tsc -p desktop` from `.github/workflows/ci.yml`.

- [ ] **Step 3: Run checks**

Run: `npx tsc && npx tsc -p online && npx tsc -p online/test && npx vitest run tests/hardcoreGraves.test.ts tests/codeNotice.test.ts tests/desktopSetupBundle.test.ts tests/notices.test.ts tests/hashSounds.test.ts tests/kofiAsk.test.ts tests/project.test.ts tests/offlineNoServer.test.ts`
Expected: PASS; then run the full suite once: `npx vitest run --maxWorkers 2` (fix any missed import).

- [ ] **Step 4: Commit**

```bash
git add -A desktop package.json package-lock.json .github/workflows/ci.yml tests
git commit -m "chore: delete the upstream Electron app, deps, scripts and tests"
```

---

### Task 5: Strip Electron from perf, replay and build tools; remove `D2_DESKTOP`

**Files:**
- Delete: `tools/perf/electron.ts`, `tools/perf/desktop.ts`
- Modify: `tools/perf/fireKit.ts`, `tools/perf/longrun.ts`, `tools/perf/software.ts` (remove Electron launcher paths/imports), `tools/replay/kit.ts`, `tools/replay/kitWorker.ts`, `tools/replay/kitParity.ts` (remove `--electron`, `ELECTRON_RUN_AS_NODE`, Electron comments), `tools/build-id.ts`, `tools/code-notice.ts`, `tools/browser/shim/bridge-desktop.js` (comments), `vite.config.ts` (remove `D2_DESKTOP` flag/branches, desktop-only comments), `tools/browser/README.md`, `README.md` (architecture notes)
- Modify tests: any referencing deleted `tools/perf` files or kitParity `--electron` (check `tests/*` imports), `tools/browser/test/*` comments.

**Interfaces:**
- Consumes: nothing new.
- Produces: perf scripts run only against the browser/Chrome CDP harness or installed app via CDP as retained; kit parity runs under Node `process.execPath`; `vite.config.ts` always builds the full website (no `desktop` const, `pages` unconditional, `wiki(ROOT, build)` without desktop arg — check `src/wiki/build.ts` signature and remove its desktop-only branches if unused).

- [ ] **Step 1: Edit tools**

Remove Electron launch helpers and their callers (if `software.ts` has only a browser path plus `--electron`, keep browser and drop the flag; delete files whose only purpose was Electron). Rewrite `kitParity.ts` option parsing to drop `--electron` and the `runtime: 'electron'|'node'` field; update any test asserting it. Reword comments in `kit.ts`, `kitWorker.ts`, `build-id.ts`, `code-notice.ts`, shim files, `src/site/home.ts` comment.

- [ ] **Step 2: Edit vite.config.ts**

Remove `const desktop = process.env.D2_DESKTOP === '1'`, all `!desktop &&` guards (keep pages always), `if (!desktop) this.emitFile(build.json)`, `wiki(ROOT, build, desktop)` → `wiki(ROOT, build)` (adjust `src/wiki/build.ts` signature if needed), and update desktop comments. Keep `D2_HASHES`/`D2_IMPORT` env toggles if tests or other tools use them.

- [ ] **Step 3: Run checks**

Run: `npx tsc && npx vitest run tests/bundleGone.test.ts tests/codeNotice.test.ts tests/plainSite.test.ts` (plus any test importing modified tools) and `node --test tools/browser/test/*.test.mjs` (needs `cd tools/browser && npm ci` if node_modules missing).
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add tools vite.config.ts src/wiki/build.ts src/site/home.ts tests README.md
git commit -m "chore(tools): remove Electron perf/kit paths and the desktop build flag"
```

---

### Task 6: Purge legacy Electron feed/download/release scripts

**Files:**
- Delete: `deploy/feeds.ts`, `deploy/downloads.sh`, `deploy/live-release.sh`, `deploy/live-release.md`, `deploy/beta-app.md`, `deploy/beta-update.md`, `tests/downloadsRelease.test.ts`, `tests/updateClearDeep.test.ts` (only if `tools/replay/updateClear.ts` is deleted with it; otherwise keep), `tests/liveKits.test.ts` (if `tools/replay/liveKits.ts` served only `live-release.sh` gate 7; delete tool too), `tests/stage.test.ts` only if its subject is deleted (otherwise keep)
- Modify: `deploy/deploy.sh` (remove installer/feed handling blocks and desktop:dist references), `deploy/release-remote.sh` (remove downloads/feeds staging; keep layout/stage/activate/rollback/takedown), `deploy/takedown.sh` (remove latest*.yml/installer checks), `deploy/README.md`, `docs/takedown.md`, `docs/release.md`, tests: `tests/takedown.test.ts`, `tests/releaseLayout.test.ts` (drop `downloads.sh` from parse list and removed-mode assertions), `tests/landingDownloads.test.ts`, `tests/seo.test.ts`, `tests/plainSite.test.ts`, `tests/siteAop.test.ts` as affected.

**Interfaces:**
- Consumes: `deploy/release-remote.sh` keeps `stage`, `activate`, `rollback`, `takedown`; `takedown.sh` keeps notice staging and checks of non-feed paths.
- Produces: no deploy script or doc driving Electron feeds/installers.

- [ ] **Step 1: Delete files and strip blocks**

Remove the feed/installer/download blocks from `deploy/deploy.sh`, `deploy/release-remote.sh`, `deploy/takedown.sh`; keep `bash -n` syntax valid. Delete tests wholesale only when their entire subject is gone; otherwise edit assertions to the surviving behavior. Remove references to deleted docs (`beta-app.md`, `beta-update.md`, `live-release.md`) in docs and comments.

- [ ] **Step 2: Run checks**

Run: `node --test tools/browser/test/*.test.mjs` (unchanged), `npx vitest run tests/takedown.test.ts tests/releaseLayout.test.ts tests/landingDownloads.test.ts tests/seo.test.ts tests/plainSite.test.ts tests/siteAop.test.ts` and `bash -n deploy/*.sh`.
Expected: PASS.

- [ ] **Step 3: Commit**

```bash
git add -A deploy docs/takedown.md docs/release.md tests tools/replay
git commit -m "chore(deploy): remove legacy Electron feed and installer release pipeline"
```

---

### Task 7: Living docs, grep gate, full verification

**Files:**
- Modify: `AGENTS.md`, `README.md`, `docs/README.md`, `docs/reference/code-map.md`, `docs/reference/provenance.md`, `docs/cloud.md`, `docs/setup/README.md`, `docs/start-here/run-the-game.md`, `docs/start-here/make-a-release.md`, `docs/release.md`, `docs/architecture/README.md`, `docs/takedown.md`, `deploy/README.md`, `tools/browser/README.md`, `tools/electrobun/README.md`, `tools/electrobun/scripts/post-build.mjs` (comment), `.opencode/skills/game-update/SKILL.md`
- Delete: `docs/reference/desktop.md` (remove its row from `docs/README.md`)
- Whatever `npm run docs:affected` lists (update only living docs; leave records).

**Interfaces:**
- Consumes: all prior tasks.
- Produces: living docs match moved/deleted files; `docs/reference/code-map.md` lists `src/setup/*`, `tools/extract/*`, `tools/setup-build.ts`, `tools/browser/lib/build-setup-assets.mjs`, and drops `desktop/*` and deleted tools/tests.

- [ ] **Step 1: Update docs**

Update check lists (`npx tsc -p desktop` gone), dev commands (`npm run setup:assets`, build-web defaults), desktop story (Electrobun only, `tools/electrobun/`), provenance wording, code map entries. Reword the one Electron sentence in `tools/electrobun/README.md` and the comment in `scripts/post-build.mjs`. Leave `tools/electrobun/llms.txt` untouched.

- [ ] **Step 2: Docs checks**

Run: `node tools/docs.ts check && npm run docs:affected`
Expected: check passes; update any living doc it lists.

- [ ] **Step 3: Grep gate**

Run:
```bash
git grep -ni electron -- . ':!docs/audits' ':!docs/balance' ':!docs/design' ':!docs/perf' ':!docs/history' ':!docs/plans' ':!docs/game-inventory' ':!docs/notes' ':!docs/superpowers/plans' ':!docs/superpowers/specs/2027-01-01-desktop-app-cleanup-design.md' ':!tools/electrobun/llms.txt' ':!tools/deminify/package-lock.json'
```
Expected: no output.

- [ ] **Step 4: Full verification**

Run: `npx tsc && npx tsc -p online && npx tsc -p online/test`
Run: `npx vitest run --maxWorkers 2` (full suite)
Run: `node --test tools/browser/test/*.test.mjs && node --test tools/electrobun/test/*.test.mjs && node --test tools/leaderboard/test/*.test.mjs && node --test reddit/test/*.test.mjs`
Run: `node tools/browser/lib/build-setup-assets.mjs` and confirm the output files.
Run the deploy build if local prerequisites exist (`../d2-replay/dist/browser-worker.js`, `work/dist/web`): `npx vite build --outDir work/dist/web` then `node tools/browser/lib/build-web.mjs --from-source --input work/dist/web --api-base https://d2s-api.smurfiez.com --build "$(node -e "console.log(require('./replay.lock.json').build)")"`; report any missing local prerequisite instead of faking it.

- [ ] **Step 5: Commit**

```bash
git add -A AGENTS.md README.md docs tools/electrobun .opencode deploy
git commit -m "docs: update living docs for the Electron-less repo"
```
