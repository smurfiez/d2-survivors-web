# Play on Mobile Menu + Always-On Replay Check Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development, superpowers:executing-plans, or the single-agent variant described by the user. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a PLAY ON MOBILE title-menu button that opens a focused QR pairing page, remove the Help CHECK RUNS toggle while keeping replay checks always on, and fix the Help GAME FILES link to `/setup.html`.

**Architecture:** Serve/build-time anchor-checked transforms patch the de-minified `screens-*` and `Game-*` assets without editing `work/deminified`. The sync page gains a `from=play` presentation mode that reuses the existing send/QR flow, and the app bridge ignores any disabled replay state.

**Tech Stack:** Node ESM, `node:test`, plain browser ES modules/DOM, existing vendored QR library.

**Spec:** `docs/superpowers/specs/2026-12-24-play-on-mobile-menu-design.md`

## Global Constraints

- Never hand-edit `work/deminified/web` or `work/build/web`; all game changes are anchor-checked transforms applied at serve/build time.
- Every transform throws when an expected anchor is missing; builds and serve startup fail loudly if any required game patch was not applied.
- No server/signaling/pack-format changes; no new dependencies.
- Game Files must target `/setup.html` (not `/setup/`) because the setup bundle detects the browser setup page with `/\/setup\.html$/`.
- Replay verification must be always on; no UI or persisted state may disable it.

## Review Focus

- A game update renames chunks or moves anchors: build/serve must fail loudly instead of silently shipping a menu with no mobile button or a broken Game Files link.
- Existing localStorage `d2s-help-replays = "0"` or a stale toggle-off state: replay checks must still run and Help must show no Check Runs row.
- Phone scans the focused QR and lands in receive mode; `?sync=` routing must still bypass the gate and finish with Add to Home Screen → `/play/`, while `from=play` never turns a receive link into the sender view.
- Game Files clicked from `/play/` (including `setup.html?use=hosted`) must resolve to root `/setup.html`; `/play/setup.html` must never be requested.
- Added menu button / removed Help row must keep menu layout and JS syntax valid on desktop and portrait.

---

### Task 1: Game UI transforms in `tools/browser/lib/transform.mjs`

**Files:**
- Modify: `tools/browser/lib/transform.mjs`
- Test: `tools/browser/test/transform.test.mjs`

**Interfaces:**
- Consumes: existing `transformPlayHtml`, `rewriteApiBase`, `injectBuild`.
- Produces:
  - `addPlayOnMobileButton(source: string): string` — adds `PLAY ON MOBILE` under Play Online/Offline (and under Play when online is absent), wired to `nav.mobile`.
  - `removeHelpCheckRuns(source: string): string` — removes the Help `HELP CHECK RUNS` row spread.
  - `fixSetupLinks(source: string): string` — rewrites relative `setup.html` / `setup.html?query` URLs against `document.baseURI` to root-relative `/setup.html` against `location.origin`.
  - `addMobileNav(source: string): string` — adds `mobile: () => lang_g(() => location.assign(new URL(\`/shim/sync.html?mode=send&from=play\`, location.origin)))` after `ownFiles` (expects `fixSetupLinks` applied first).
  - `transformGameAsset(fileName: string, source: string): { source: string, applied: string[] }` — applies the right transforms to `screens-*.js` and `Game-*.js` (case-sensitive) and records applied patch names.
  - `REQUIRED_GAME_PATCHES: readonly string[]` = `["play-on-mobile", "hide-help-check-runs", "setup-links", "mobile-nav"]`.
  - `missingGamePatches(applied: Iterable<string> | Set<string>): string[]`.

- [ ] **Step 1: Write failing tests in `tools/browser/test/transform.test.mjs`**

Import the new exports. Add synthetic anchors matching the real de-minified code and assertions:

```js
const SCREENS_SRC = [
  "let v2127 = v2121.online ? [fn2126(`PLAY ONLINE`, v2124.playOnline ?? v2124.online), fn2126(`PLAY OFFLINE`, v2124.offline)] : [fn2126(`PLAY`, v2124.offline)];",
  "...(v1863.replays ? [{ label: `HELP CHECK RUNS`, toggle: `replays`, hint: str190 }] : []), ...(v1864 && v1863.files ? [{ label: `GAME FILES`, files: true, hint: `Where art and sound come from` }] : []), obj192];",
  "if (v2347.files) { lang_g(() => location.assign(new URL(`setup.html`, document.baseURI))); }",
].join("\n");
const GAME_SRC = [
  "ownFiles: () => lang_g(() => location.assign(new URL(`setup.html`, document.baseURI))),",
  "ok: () => lang_g(() => location.assign(new URL(`setup.html?use=hosted`, document.baseURI))),",
].join("\n");
```

Expected:
- `addPlayOnMobileButton(SCREENS_SRC)` contains `PLAY ON MOBILE` in both the online branch and the fallback branch, wired to `v2124.mobile`.
- `addMobileNav(fixSetupLinks(GAME_SRC))` contains `mobile: () => lang_g(() => location.assign(new URL(\`/shim/sync.html?mode=send&from=play\`, location.origin))),`.
- `fixSetupLinks(GAME_SRC)` yields `/setup.html` and `/setup.html?use=hosted` with `location.origin`, and no `document.baseURI`.
- `removeHelpCheckRuns(SCREENS_SRC)` removes `HELP CHECK RUNS` / `toggle: \`replays\`` and keeps `GAME FILES`.
- `transformGameAsset("screens-AbC.js", SCREENS_SRC).applied` includes `play-on-mobile`, `hide-help-check-runs`, `setup-links`; `transformGameAsset("Game-Xyz.js", GAME_SRC).applied` includes `setup-links`, `mobile-nav`; unrelated names return unchanged with `applied: []`.
- `missingGamePatches(new Set(["play-on-mobile"]))` returns the other three in order.
- Each individual transform throws `/game build changed/` on source missing its anchor.
- Guarded real-tree test: if `work/deminified/web/assets` exists, find `screens-*.js` and `Game-*.js`, run `transformGameAsset` on each, assert applied patches include the required ones and output includes `PLAY ON MOBILE`, lacks `HELP CHECK RUNS`, and contains no `document.baseURI` near `/setup.html`.

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test tools/browser/test/transform.test.mjs`
Expected: FAIL because the new exports are missing.

- [ ] **Step 3: Implement transforms in `tools/browser/lib/transform.mjs`**

Use regexes anchored on the literal stock labels and structural code, counting matches and throwing `Error("<name>: anchor not found - game build changed")` unless the count is exactly 1:

- `PLAY_ONLINE/OFFLINE` ternary expression (capture prefix, button factory name, online handler, nav object name, fallback prefix, suffix as needed).
- `HELP CHECK RUNS` conditional spread (`...(x.replays ? [{ label: \`HELP CHECK RUNS\`, toggle: \`replays\`, hint: y }] : []),`).
- Global `new URL(\`(setup\.html(?:\?[^\`]*)?)\`, document.baseURI)` replacement.
- `ownFiles: () => lang_g(() => location.assign(new URL(\`/setup.html\`, location.origin))),` insertion point.

Implement `transformGameAsset` with case-sensitive filename checks: `/^screens-[A-Za-z0-9_-]+\.js$/` and `/^Game-[A-Za-z0-9_-]+\.js$/`. Keep existing exports unchanged.

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test tools/browser/test/transform.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add tools/browser/lib/transform.mjs tools/browser/test/transform.test.mjs docs/superpowers/specs/2026-12-24-play-on-mobile-menu-design.md
git commit -m "feat(browser): add anchor-checked game UI transforms"
```

---

### Task 2: Apply and validate game transforms in `build-web` and `serve`

**Files:**
- Modify: `tools/browser/lib/build-web.mjs`
- Modify: `tools/browser/serve.mjs`
- Test: `tools/browser/test/build-web.test.mjs`
- Test: `tools/browser/test/boot-contract.test.mjs`

**Interfaces:**
- Consumes: `transformGameAsset(fileName, source)`, `missingGamePatches(applied)` from Task 1.
- Produces: built and served `/assets/screens-*.js` and `/assets/Game-*.js` are patched in memory/output; both entry points throw `/game build changed/` when required patches are missing.

- [ ] **Step 1: Write failing build-web tests**

Extend `makeFixture` in `tools/browser/test/build-web.test.mjs` with uppercase `Game-Ui456.js` and `screens-Scn123.js` fixtures holding the Task 1 anchor snippets, and write them as separate files. Do not rename the existing lowercase `game-AbC123.js` fixture.

Add assertions to the complete-tree test:
- `assets/screens-Scn123.js` contains `PLAY ON MOBILE`, does not contain `HELP CHECK RUNS`, and contains `new URL(\`/setup.html\`, location.origin)`.
- `assets/Game-Ui456.js` contains `mobile: () => lang_g(() => location.assign(new URL(\`/shim/sync.html?mode=send&from=play\`, location.origin))),`.

Add a test: removing `assets/screens-Scn123.js` makes `buildWeb` throw `/missing game transforms: play-on-mobile/`; corrupting the `PLAY ONLINE` line in `screens-Scn123.js` throws `/PLAY ON MOBILE|game build changed/`.

- [ ] **Step 2: Run build-web tests to verify they fail**

Run: `node --test tools/browser/test/build-web.test.mjs`
Expected: FAIL on new assertions (file unchanged / missing transforms not thrown).

- [ ] **Step 3: Implement in `tools/browser/lib/build-web.mjs`**

In the asset walk (currently step 2):
- Call `transformGameAsset(path.basename(file), source)` on every `/assets/**/*.js` regardless of `--api-base`, collect `applied` into a `Set`.
- Keep API-base rewriting only for files containing `STOCK_API` when `apiBase` is non-empty, counting `rewrittenAssets` exactly as before.
- Write the file only when transformed/rewritten.
- After the walk, throw `new Error(\`build-web: game build changed - missing game transforms: ${missing.join(", ")}\`)` when `missingGamePatches(applied)` is non-empty.
- Keep the existing API constant error when `apiBase` differs from stock and `rewrittenAssets === 0`.

- [ ] **Step 4: Run build-web tests to verify they pass**

Run: `node --test tools/browser/test/build-web.test.mjs`
Expected: PASS.

- [ ] **Step 5: Write serve tests**

In `tools/browser/test/boot-contract.test.mjs`:
- In the running-serve test, when `work/deminified/web/assets` exists, fetch the `screens-*` and `Game-*` assets from the test server and assert the patched output (`PLAY ON MOBILE`, no `HELP CHECK RUNS`, `from=play`, root `/setup.html`).
- Add a static assertion that `serve.mjs` imports and calls `transformGameAsset` and checks `missingGamePatches`.

- [ ] **Step 6: Run serve tests to verify they fail**

Run: `node --test tools/browser/test/boot-contract.test.mjs`
Expected: FAIL because served assets are untransformed.

- [ ] **Step 7: Implement in `tools/browser/serve.mjs`**

- Import `transformGameAsset`, `missingGamePatches`.
- Replace `assertApiBaseAnchor()` with an always-run asset scan that transforms every `.js` under `assets` in memory, collects applied patch names and whether any source contains `STOCK_API`, then throws for missing game transforms or the existing missing-API-constant condition.
- In the request handler, for every `/assets/*.js`, decode, run `transformGameAsset(path.basename(pathname), source)`, apply `rewriteApiBase` when `apiBase` is set and the source includes `STOCK_API`, and send the transformed bytes only when changed.

- [ ] **Step 8: Run tests to verify they pass**

Run: `node --test tools/browser/test/boot-contract.test.mjs tools/browser/test/build-web.test.mjs`
Expected: PASS.

- [ ] **Step 9: Commit**

```bash
git add tools/browser/lib/build-web.mjs tools/browser/serve.mjs tools/browser/test/build-web.test.mjs tools/browser/test/boot-contract.test.mjs
git commit -m "feat(browser): apply game UI transforms in build and dev server"
```

---

### Task 3: Focused Play on Mobile QR page

**Files:**
- Modify: `tools/browser/shim/sync.html`
- Modify: `tools/browser/shim/sync.js`
- Test: `tools/browser/test/sync.test.mjs`

**Interfaces:**
- Consumes: existing `parseSyncParams`, `startSendRoom`, `renderQr`, `syncShareUrl`.
- Produces: `isPlayOnMobileEntry(search?: string | URLSearchParams): boolean` (true only for `from=play` with parsed send mode); `sync.html` exposes `#page-title`, `#page-sub`, `#mode-tabs`, `#back-to-game`, and focused mode hides tabs, shows Back to the game, and changes title/copy while keeping the QR sender flow.

- [ ] **Step 1: Write failing tests in `tools/browser/test/sync.test.mjs`**

- Import `isPlayOnMobileEntry`.
- Cases: `?mode=send&from=play` → true; `?from=play` → true; `?mode=receive&from=play` → false; `?sync=ABC234&from=play` → false; `?mode=send` / `""` → false; URLSearchParams input works.
- Extend the static sync.html smoke list with `page-title`, `page-sub`, `mode-tabs`, `back-to-game` and assert the Back link is `href="/play/"` and hidden by default.
- Extend the sync.js smoke list with `isPlayOnMobileEntry`, `Play on Mobile`, `from=play`, and an assertion that the focused entry hides the tabs via `hidden`.

- [ ] **Step 2: Run sync tests to verify they fail**

Run: `node --test tools/browser/test/sync.test.mjs`
Expected: FAIL for missing export/elements.

- [ ] **Step 3: Implement focused page in `sync.html`**

- Add `id="page-title"` to the `<h1>`, `id="page-sub"` to the header sub, `id="mode-tabs"` to the tabs div.
- Add `<a id="back-to-game" class="back-link" href="/play/" hidden>← Back to the game</a>` at the top of `<main>` or header.
- Add minimal `.back-link` styling consistent with the existing gold/dim palette.

- [ ] **Step 4: Implement focused mode in `sync.js`**

- Add pure `isPlayOnMobileEntry(search = "")` using `parseSyncParams` (`from === "play"` and mode `"send"`).
- Look up the new elements in `startSyncPage`.
- When the entry is focused, before/around mode boot: add `from-play` class to `document.body`, set `document.title = "D2 Survivors — Play on Mobile"`, set heading `"Play on Mobile"`, set sub copy explaining QR setup sends game files directly to the phone, hide `#mode-tabs`, and unhide `#back-to-game`.
- In `startSendRoom`, when focused, use the phone-specific waiting status (`"Waiting for your phone to scan the QR code."`) and done status (`"Pack sent! Your phone is importing it — follow the steps there."`); generic flow stays unchanged.
- Keep the QR content `${origin}/?sync=<roomId>` unchanged.

- [ ] **Step 5: Run sync tests to verify they pass**

Run: `node --test tools/browser/test/sync.test.mjs`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add tools/browser/shim/sync.html tools/browser/shim/sync.js tools/browser/test/sync.test.mjs
git commit -m "feat(browser): add focused Play on Mobile QR view"
```

---

### Task 4: Always-on replay state in the browser bridge

**Files:**
- Modify: `tools/browser/shim/bridge-app.js`
- Test: `tools/browser/test/bridge-app.test.mjs`

**Interfaces:**
- Consumes: existing `installAppBridge` replay normalizer.
- Produces: `d2app.replays({ on: false, ... })` still forwards `{ on: true, ... }`.

- [ ] **Step 1: Write the failing test**

In `tools/browser/test/bridge-app.test.mjs`, extend the replay normalization test with a call `{ on: false, free: true, server: "s", build: "b", frameP95: 12 }` and assert the forwarded state has `on: true`.

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test tools/browser/test/bridge-app.test.mjs`
Expected: FAIL because forwarded `on` is false.

- [ ] **Step 3: Implement**

In `tools/browser/shim/bridge-app.js` `setReplayState`, normalize with `on: true` and update the comment to note replay checking is always on in the browser port.

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test tools/browser/test/bridge-app.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add tools/browser/shim/bridge-app.js tools/browser/test/bridge-app.test.mjs
git commit -m "fix(browser): keep replay checking always on"
```

---

### Task 5: Full test pass, docs, browser smoke, final commit

**Files:**
- Modify: `README.md`, `tools/browser/README.md` (brief notes for PLAY ON MOBILE, Game Files, always-on replay check)
- Test: whole `tools/browser/test/` suite

**Interfaces:**
- Consumes: Tasks 1–4.
- Produces: green unit suite and real-browser verification of the title menu, focused QR page, Help menu, and Game Files link.

- [ ] **Step 1: Run the full unit suite**

Run: `node --test tools/browser/test/`
Expected: all tests pass, 0 failures.

- [ ] **Step 2: Real-browser verification**

Use `agent-browser` (headless) with `tools/browser/serve.mjs` and seeded OPFS (reuse `tools/browser/smoke.mjs` setup or `/shim/seed.html`). Verify:
- Title menu shows PLAY ON MOBILE below PLAY ONLINE / PLAY OFFLINE.
- Clicking it opens `/shim/sync.html?mode=send&from=play` with heading `Play on Mobile`, hidden tabs, visible Back link, QR canvas drawn, 6-character code and share URL.
- Help → Game Options no longer shows HELP CHECK RUNS.
- Help → Game Options → GAME FILES navigates to `/setup.html` (200), not `/play/setup.html`.
- No uncaught console errors; close any browser tabs/processes started for the check.

- [ ] **Step 3: Update docs**

Add concise notes to root `README.md` and `tools/browser/README.md`: title menu PLAY ON MOBILE opens the focused QR pairing page; HELP CHECK RUNS is removed/always on; Play transform list includes the new UI transforms.

- [ ] **Step 4: Re-run affected tests if docs didn't change code (no rerun needed) and commit**

```bash
git add README.md tools/browser/README.md
git commit -m "docs(browser): document Play on Mobile menu and always-on replay checks"
```

Only commit the files above; do not stage pre-existing untracked files under `docs/game-inventory/` or `docs/superpowers/specs/2026-12-24-browser-extraction-speedup-design.md`.
