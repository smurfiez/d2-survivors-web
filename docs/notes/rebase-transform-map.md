# Rebase transform map (Wave R1 — r1-map-transforms)

Scope: `tools/browser/lib/transform.mjs`, `tools/browser/lib/build-web.mjs`,
`tools/browser/serve.mjs`, `tools/browser/lib/csp.mjs`, the browser shim seams
they depend on, and the audio seam (`desktop/extract-worker.ts` vs
`tools/browser/shim/extract/extractor.worker.js` + `audio-aac.js`).

The transforms match the **compiled/deminified** bundle (`work/deminified/web/assets/*.js`,
`play/index.html`) but the table below maps each anchor/patch back to the upstream
TypeScript sources. Line numbers are the pristine upstream baseline
(`work/upstream-src/`, matching `src/` at the start of the rebase; if other workers
have already patched `src/`, trust the symbol names over shifted line numbers). Source string quoting/host names may be
sanitized (e.g. `api.d2survivors.example`, `tips.example`) while the shipped
bundle uses `api.d2survivors.lol` / `ko-fi.com/framara`; the transform regexes
are anchored to the shipped literal text, not the sanitized TS literal.

---

## 0. `transform.mjs` surface

### Constants
| Name | Lines | Value / use |
|---|---|---|
| `STOCK_API` | 4 | `https://api.d2survivors.lol`; rewritten in game JS and checked by `build-web`/`serve` |
| `GAME_SCRIPT_RE` | 5 | matches exact `<script type="module" crossorigin src="../assets/game-<hash>.js"></script>` |
| `BOOT_TAG` | 6 | `<script type="module" src="/boot.js"></script>` |
| `BOOT_HIDE_STYLE` | 13-15 | hides `#hud`, `#ctrlpnl`, `#touch` while `body.no-run`, forces black html/body |
| `NO_RUN_BODY_RE` | 16 | `<body ... class="...no-run...">` |
| `REQUIRED_GAME_PATCHES` | 18-27 | ordered: `play-on-mobile`, `hide-help-check-runs`, `setup-links`, `mobile-nav`, `keep-online-open`, `hide-online-closing-notice`, `passkey-sign-in`, `electrobun-sign-in` |
| `SCREENS_ASSET_RE` | 29 | `screens-*.js` |
| `GAME_ASSET_RE` | 30 | `Game-*.js` (case-sensitive) |
| `SAVE_TRANSFER_ASSET_RE` | 31 | `saveTransfer-*.js` |
| `SETUP_ASSET_RE` | 32 | `screens-*`, `Game-*`, `game-*`, `plain-*`, `report-*` |
| `SITE_API_ASSET_RE` | 37 | `home-*.js`, `leaderboard-*.js` |
| `SITE_API_RE` / `SITE_API_REPLACEMENT` | 38-40 | stock hostname/branch → `globalThis.__d2ApiBase || location.origin` |
| `REDDIT_URL` | 42 | `https://www.reddit.com/r/diablo2survivors/` |
| `KOFI_URL`, `KOFI_MARK_RE`, `KOFI_FOOT_RE`, `KOFI_SYMBOL_RE` | 43-46 | exact `ko-fi.com/framara` links and `i-kofi` symbol |
| `REDDIT_SYMBOL`, `REDDIT_BUTTON` | 47-51 | replacement `i-reddit` symbol and `site-reddit` mark button (`data-t-label="navReddit"`) |
| `WIKI_KOFI_PROMPT_SELECTOR` / `_DISABLED_` | 52-53 | `var str5 = \`a.site-play, a.cta-play\`;` → `[data-d2s-no-kofi]` |
| `PLAY_MENU_SOURCE` | 59-62 | compiled main-menu block (`PLAY ONLINE`, `PLAY OFFLINE`/`PLAY`, order ternary) |
| `HELP_CHECK_RUNS_SOURCE` / `_LABEL_SOURCE` | 64-71 | option-row spread and label ternary |
| `SETUP_URL_SOURCE` | 73 | ``new URL(`(setup.html…)`, document.baseURI)`` |
| `ONLINE_SCHEDULE_SOURCE` | 79-86 | three `Date.UTC(...)` constants + four closing functions |
| `ONLINE_CLOSING_NOTICE_SOURCE` | 90-93 | `closingLines` ternary |
| `PROVIDER_LABELS_SOURCE` | 98-102 | provider label map (`google`, `discord`) |
| `PASSKEY_SIGN_IN_BUTTON_SOURCE` | 104-106 | Discord stone followed by `BACK` |
| `SIGN_IN_URL_SOURCE` | 112-116 | `signInUrl` return template |
| `BROWSER_SIGN_IN_CANCEL_SOURCE` | 118-120 | `signInWith: async… let … = await fn944(` (hard-codes deminified name `fn944`) |
| `OWN_FILES_SOURCE` | 122-124 | compiled `ownFiles:` after `fixSetupLinks` (`/setup.html`, `location.origin`) |

### Exports
| Export | Lines | Behavior |
|---|---|---|
| `replaceExactlyOne` (internal) | 126-134 | global match must be count 1 or throws `<name>: anchor not found - game build changed` |
| `addPlayOnMobileButton` | 141-150 | inserts `PLAY ON MOBILE` stone in every menu branch |
| `removeHelpCheckRuns` | 157-168 | removes `HELP CHECK RUNS` row spread; removes label branch only if 0/1 matches (throws >1) |
| `fixSetupLinks` | 175-181 | rewrites every `new URL(\`setup…\`, document.baseURI)` to `new URL(\`/setup…\`, location.origin)`; needs ≥1 |
| `hasRelativeSetupLink` | 189-201 | guard for leftover `new URL(…setup.html…, document.baseURI)` |
| `keepOnlineOpen` | 209-219 | keeps date constants, forces `closingSoon`/`onlineClosed`/`copiesOver` false, `onlineOffered` true |
| `removeOnlineClosingNotice` | 226-228 | replaces `closingLines` with `() => []` |
| `addPasskeySignIn` | 236-250 | adds `passkey: \`Passkey\`` to label map + passkey stone |
| `addElectrobunSignIn` | 258-278 | wraps `signInUrl` with `__d2sElectrobunSignIn`, injects `cancelSignIn` conditional |
| `addMobileNav` | 285-292 | inserts `nav.mobile` after `ownFiles`; expects `fixSetupLinks` already applied |
| `transformGameAsset` | 300-328 | dispatch by asset filename; returns `{source, applied}` |
| `missingGamePatches` | 335-338 | filters `REQUIRED_GAME_PATCHES` in plan order |
| `transformSiteAsset` | 347-354 | rewrites site API expression; throws unless exactly 1 match |
| `replaceKofiLinks` | 362-373 | swaps `i-kofi`, site-kofi mark, footer Ko-fi link with Reddit; throws on remaining `ko-fi.com` |
| `replaceKofiAssetLinks` | 382-390 | replaces exact `KOFI_URL` in JS; for `wiki-*` also disables weekly prompt selector |
| `transformPlayHtml` | 398-413 | swaps game module tag for hide style + `__d2GameModule` + `/boot.js`; requires no-run body |
| `rewriteApiBase` | 421-428 | replaces every `STOCK_API`; strips trailing `/`; throws if 0 and target ≠ stock |
| `injectBuild` | 436-444 | injects `window.__d2Build` before `BOOT_TAG`; escapes `\`, `"`, `<` |

`transformGameAsset` order/details (lines 300-328):
- `screens-*`: `addPlayOnMobileButton` → `removeHelpCheckRuns`.
- `SETUP_ASSET_RE` **and** `hasRelativeSetupLink(out)`: `fixSetupLinks` (runs before `Game-*` patches, so `OWN_FILES_SOURCE` sees `/setup.html`).
- `Game-*`: `removeOnlineClosingNotice` → `addMobileNav` → `addPasskeySignIn` → `addElectrobunSignIn`.
- `saveTransfer-*`: `keepOnlineOpen`.

---

## 1. `addPlayOnMobileButton` / `addMobileNav`

### `addPlayOnMobileButton` → `screens-*.js`
- Anchor: `PLAY_MENU_SOURCE` (transform.mjs:59-62) matches compiled `menuScreen` lines.
- Upstream: `src/game/frontend/screens.ts:402` (`menuScreen`), lines `410-412`:
  - `const online = stone('PLAY ONLINE', nav.playOnline ?? nav.online);`
  - `const offline = stone(c.online ? 'PLAY OFFLINE' : 'PLAY', nav.offline);`
  - `const play = !c.online ? [offline] : onlineClosed() ? [offline, online] : [online, offline];`
- Patch adds `const mobile = stone('PLAY ON MOBILE', nav.mobile)` and splices it after offline/online in all three branches:
  `!online ? [offline, mobile] : sunset() ? [offline, online, mobile] : [online, offline, mobile]`.
- `Nav` interface: `src/game/frontend/screens.ts:43-70` (currently has `online`, `playOnline`, `offline`, `gear`, `options`, `startOver`, `news`, `ownFiles`, `saves`, etc.; no `mobile`). Add `mobile(): void` when porting into TS.
- Compiled function `sunset` is `onlineClosed` (from `ONLINE_SCHEDULE_SOURCE`), patched by `keepOnlineOpen` to false, so list is `[online, offline, mobile]` when online is offered.

### `addMobileNav` → `Game-*.js`
- Anchor: `OWN_FILES_SOURCE` (transform.mjs:122-124) matches compiled `ownFiles` (requires `fixSetupLinks` to have run first).
- Upstream: `src/game/frontend/index.ts:190-191` (`ownFiles: () => leaveOnPurpose(() => location.assign(new URL('setup.html', document.baseURI)))`) inside `Frontend` constructor `nav` object at `src/game/frontend/index.ts:143-205`.
- Patch inserts after `ownFiles`:
  `mobile: () => lang_g(() => location.assign(new URL(\`/shim/sync.html?mode=send&from=play\`, location.origin))),`
  where `lang_g` is compiled `leaveOnPurpose`. Source equivalent: `mobile: () => leaveOnPurpose(() => location.assign(new URL('/shim/sync.html?mode=send&from=play', location.origin)))`.
- `nav` is consumed by `menuScreen` and passed into `Frontend` context; no other provider exists in `src/game/frontend` (grep only `screens.ts:43` interface and `index.ts:143` object).
- The sync page behavior lives in fork shim, not transform: `tools/browser/shim/sync.js:4-12,54-82,100-115` (`isPlayOnMobileEntry`, `syncShareUrl` = `${origin}/play/?sync=<room>`, `parseSyncParams` sends `sync` to receive mode), DOM init around `tools/browser/shim/sync.js:850-960`, `tools/browser/shim/sync.html:324` loads `/shim/sync.js?v=4`. `from=play` hides Send/Receive tabs and shows Back to the game; `sync.html?mode=send&from=play` is the addMobileNav target.

---

## 2. `removeHelpCheckRuns` → `screens-*.js`

- Anchor: `HELP_CHECK_RUNS_SOURCE` (transform.mjs:64-67) removes the compiled spread:
  `...(where.replays ? [{ label: \`HELP CHECK RUNS\`, toggle: \`replays\`, hint: HELP_REPLAYS_HINT }] : []),`
  matching `src/game/frontend/optionRows.ts:130` (`optionRows`, `game` page).
- `HELP_CHECK_RUNS_LABEL_SOURCE` (transform.mjs:69-71) removes the compiled label case (0 or 1 allowed; >1 throws):
  source `src/game/frontend/screens.ts:649` (`labelOf`, `row.toggle === 'replays' => \`HELP CHECK RUNS: ...\``).
- Untouched by transform: `HELP_REPLAYS_HINT` `optionRows.ts:70`; `screens.ts:666` `activate` branch (`row.toggle === 'replays' => setOn(...)`) remains but unreachable since row removed; `src/game/lang/*.json` strings remain.
- Replays stay always on:
  - `src/game/frontend/helpReplays.ts:38` `HELP_REPLAYS_KEY = 'd2s-help-replays'`; read at `61-65` treats absent/anything ≠ `'0'` as on (`let on = read()` at 67); `available` getter at `92-94` is `usable && !onlineClosed()`; `tell` at `75` reports `server: onlineClosed() ? null : onlineApi()`.
  - With `keepOnlineOpen` (§4), `onlineClosed()` is false, so `available` stays true and server stays `onlineApi()`.
  - Browser shim forces on regardless of stale localStorage: `tools/browser/shim/bridge-app.js:113-128` (`setReplayState`, `on: true` for `d2app.replays`), wired at `168`; `tools/browser/shim/index.js` `initShim` installs replay manager.
  - Desktop app behavior is outside these web transforms; the fork README (`tools/browser/README.md:102-103`) states the browser bridge normalization is what makes checks always on.

---

## 3. `fixSetupLinks` → root `/setup.html`

- Transform regex `SETUP_URL_SOURCE` transform.mjs:73; `fixSetupLinks` 175-181; guard `hasRelativeSetupLink` 189-201; dispatch `transformGameAsset` 309-312; post-check in `build-web.mjs:539-544` and `serve.mjs:111-115,341-345`.
- Only matches `new URL(\`setup.html…\`, document.baseURI)`; rewrites to `new URL(\`/setup.html…\`, location.origin)`. Does not touch non-`setup.html` `document.baseURI` URLs. Bare `document.baseURI` `setup.html` appears in source as single-quoted strings but compiles to template literals in the minified bundle, hence the regex shape.
- Every source occurrence:
  | File:line | Symbol / expression | Matched? |
  |---|---|---|
  | `src/game/ownFiles/gate.ts:180` | `toSetup(reason)` → `new URL(\`setup.html${reason ? \`?reason=${reason}\` : ''}\`, document.baseURI)` | yes (`game-*.js`) |
  | `src/game/ownFiles/plain.ts:56` | `showPlainPage` `back()` → `new URL('setup.html', document.baseURI)` | yes (`plain-*.js`) |
  | `src/game/ownFiles/plain.ts:78` | `showPlainPage` `setup` → `new URL(\`setup.html${hosted ? \`?hosted=…\` : ''}\`, document.baseURI)` | yes (`plain-*.js`) |
  | `src/game/ownFiles/staleItems.ts:51` | `checkItemFiles` → `new URL('setup.html?reason=outdated', document.baseURI)` | yes (`report-*.js`) |
  | `src/game/frontend/screens.ts:678` | `activate` (`row.files`) → `new URL('setup.html', document.baseURI)` | yes (`screens-*.js`) |
  | `src/game/frontend/index.ts:191` | `Frontend` constructor `nav.ownFiles` → `new URL('setup.html', document.baseURI)` | yes (`Game-*.js`; also anchor for `addMobileNav`) |
  | `src/game/Game.ts:4214` | `onlineSay` HOSTED FILES ok → `new URL('setup.html?use=hosted', document.baseURI)` | yes (`Game-*.js`) |
- Unmatched `document.baseURI` uses (intentional, not setup links):
  `src/game/ownFiles/plain.ts:50` (`../icon-512.png`),
  `src/game/ownFiles/importer.ts:16` (`../${path}`),
  `src/game/frontend/updates.ts:79` (`../${BUILD_FILE}` build.json),
  `src/game/lang/index.ts:294` (font files),
  `src/landing/site.ts:40` (site root fallback),
  `src/wiki/wiki.ts:16` (ROOT fallback),
  `src/site/wiki.ts:12`, `src/site/craftLines.ts:105`,
  plus compiled `itemArt`, `wiki`, `site`, `CanvasPool` chunks.
- Also `src/wiki/render.ts:496,521,540` has literal `href="@play/setup.html"` (not a `document.baseURI` URL; build-time replaced path, untouched).
- `hasRelativeSetupLink` scans all configured asset JS after transforms; any remaining `new URL(…setup.html… document.baseURI)` fails the build/serve startup.

---

## 4. `keepOnlineOpen` / `removeOnlineClosingNotice` → `closing.ts` and callers

### Source constants/functions — `src/game/online/closing.ts`
- `CLOSING_DAY = Date.UTC(2026, 11, 30, 10)` line 10.
- `CLOSED_FROM = Date.UTC(2027, 0, 1, 12)` line 12.
- `COPIES_OVER = Date.UTC(2027, 1, 1, 12)` line 14.
- `closingSoon` line 17; `closingNow` line 19; `onlineClosed` line 21; `copiesOver` line 23; `onlineOffered` line 26 (`!copiesOver(now) || !!keptCopy('softcore') || !!keptCopy('hardcore')`).

### `keepOnlineOpen` — transform.mjs:79-86, 209-219 → `saveTransfer-*.js`
- Matches compiled three `var NAME = Date.UTC(...)` declarations plus four functions in exact order:
  `closingSoon`, `onlineClosed`, `copiesOver`, `onlineOffered` (regex captures any identifiers).
- Replacement keeps the three `Date.UTC(...)` constants unchanged; emits:
  `forcing closingSoon = () => false`, `onlineClosed = () => false`, `copiesOver = () => false`, `onlineOffered = () => true`.
- Does **not** patch `closingNow`; it remains date-driven (`now >= CLOSING_DAY`). Callers: `src/game/online/lines.ts:17,378` (`noteClosed`), `:401` (`campClosed`).
- Applied only to `saveTransfer-*.js`; if bundler moves closing.ts to another chunk, build/serve fail missing `keep-online-open`.
- Callers and effect:
  | Caller | Location | Effect under patch |
  |---|---|---|
  | `onlineClosed` | `src/game/frontend/screens.ts:28` import, `:412` menu order | always `[online, offline]` (offline-first branch never taken) |
  | `onlineClosed` | `src/game/frontend/helpReplays.ts:9,75,93` | `server` never null; `available` never false from date |
  | `closingSoon` | `src/game/frontend/onlineScreen.ts:112` import, `:1007` `closingLines` | false (and row also removed by `removeOnlineClosingNotice`) |
  | `copiesOver` | `src/game/frontend/onlineScreen.ts:112,223` (`over` step gate) | false; normal sign-in/account/copy flows remain |
  | `copiesOver` | `src/game/online/page.ts:23,154` (`openOnlinePage` → `fail(NOTE_OVER)`) | never trips `NOTE_OVER` from date |
  | `onlineOffered` | `src/game/Game.ts:367` import, `:1592` `onlineApi() && onlineOffered() && { online: onlineActions() }` | always offered once `onlineApi()` non-null |
  | `keptCopy` | closing.ts only for `onlineOffered`; transform's replacement drops the call in that function | still used elsewhere (`onlineScreen`, `copyOffline`, etc.) |

### `removeOnlineClosingNotice` — transform.mjs:90-93, 226-228 → `Game-*.js`
- Compiled `onlineScreen` function alias `closingLines`; regex matches `let fn = () => menu.live || !closingSoon() ? [] : [{ text: CLOSING.soon, color: \`gold\`, gap: 10 }, { text: CLOSING.how, color: \`grey\`, gap: 4 }];`, replaced with `let fn = () => [];`.
- Upstream: `src/game/frontend/onlineScreen.ts:1007` `closingLines`, called in `case 'account'` at `:1050-1052`.
- Text constants remain in `src/game/online/lines.ts:212-216` (`CLOSING.soon/how/until`); closed panel still uses `CLOSING.until` at `onlineScreen.ts:1018`; strings remain in lang JSON.
- Does not change `closedForGood`/shut-panel copy; only the Account screen "closes Dec 31" line.

---

## 5. `addPasskeySignIn`

- Transform: `addPasskeySignIn` transform.mjs:236-250; anchors `PROVIDER_LABELS_SOURCE` 98-102 and `PASSKEY_SIGN_IN_BUTTON_SOURCE` 104-106. Applied to `Game-*.js`.
- Provider labels:
  - Upstream `src/game/frontend/onlineScreen.ts:188`:
    `const PROVIDER_NAME: Record<SignInProvider, string> = { google: 'Google', discord: 'Discord' };`
  - Compiled pattern expects `var X = {\n  google: \`Google\`,\n  discord: \`Discord\`\n};`; replacement adds `passkey: \`Passkey\``.
  - Used in `providerRefused` (`onlineScreen.ts:574-578`), browser wait title (`:1041`), and profile methods list (`:1081-1082`: `methods.map(m => tr(m === 'email' ? PROFILE.email : PROVIDER_NAME[m]))`). Server-returned `methods` can include `passkey` only if union extended.
- Sign-in buttons:
  - Upstream `src/game/frontend/onlineScreen.ts:959-964` (`signIn` stones): EMAIL, SIGN IN WITH GOOGLE (`:961`), SIGN IN WITH DISCORD (`:962`), BACK (`:963`).
  - Transform inserts `stone(\`SIGN IN WITH PASSKEY\`, () => void withProvider(\`passkey\`))` between Discord and BACK. `withProvider` at `onlineScreen.ts:630-644` accepts `SignInProvider`.
- Provider type unions / contracts to extend when porting to TS:
  - `src/game/online/api.ts:46` `export type SignInProvider = 'google' | 'discord';` (add `'passkey'`).
  - `src/game/online/api.ts:48` `SignInMethod = 'email' | SignInProvider` (derived).
  - `src/game/frontend/onlineScreen.ts:144,151,188,246` use `SignInProvider`/`PROVIDER_NAME`; default `let provider: SignInProvider = 'google'` at `:246`.
  - `src/game/online/providerSignIn.ts:28` `SignInReturn`; `:34-50` `takeSignInReturn` reads stored provider and only checks `=== 'discord'`, defaulting everything else (including passkey) to `'google'` — extend mapping if browser-hash passkey flow is used.
  - `desktop/api.ts:148-150` `onlineSignIn` provider union `'google' | 'discord'` + `onlineSignInCancel`.
  - `online/src/accounts.ts:52` `export type SignInMethod = 'email' | 'google' | 'discord';` (fork/private server passkey identity type if mirroring).
  - Shim `tools/browser/shim/online.js:316-333` (`signIn`) forwards arbitrary `provider` into `${server}/auth/${provider}/start?to=…&app=…`; no allowlist there.
- No server OAuth provider entry for passkey in repo `online/src/oauth.ts`; it is expected to be a fork server `/auth/passkey/start` flow (README `tools/browser/README.md:30`).

---

## 6. `addElectrobunSignIn`

- Transform: `addElectrobunSignIn` transform.mjs:258-278; anchors `SIGN_IN_URL_SOURCE` 112-116 and `BROWSER_SIGN_IN_CANCEL_SOURCE` 118-120; applied to `Game-*.js`.
- Sign-in URL builder:
  - Upstream `src/game/online/providerSignIn.ts:15-25` `signInUrl(api, provider, page = location)`:
    stores verifier/provider in `sessionStorage`, computes `app = base64url(SHA-256(verifier))`, returns:
    `` `${api}/auth/${provider}/start?${new URLSearchParams({ to: `${page.origin}${page.pathname}`, app })}` ``
    at line 24.
  - Transform wraps that `return` with:
    ```
    if (typeof globalThis.__d2sElectrobunSignIn === "function") {
      let nativeResult = await globalThis.__d2sElectrobunSignIn({ base, provider, challenge: app });
      let nativeCode = nativeResult && typeof nativeResult.code === "string" ? nativeResult.code : "";
      let nativeError = nativeResult && typeof nativeResult.error === "string" ? nativeResult.error : "failed";
      return `${page.origin}${page.pathname}?d2s_signin=1#` + (nativeCode ? `d2s-signin=${encodeURIComponent(nativeCode)}` : `d2s-signin-error=${encodeURIComponent(nativeError)}`);
    }
    ```
  - Throws if origin/page variable names differ (`originVar !== pathVar`).
- `signInWith` wrapper and cancel:
  - Upstream `src/game/Game.ts:783-826` `onlineActions()`, helper `withProvider(client, api, kind, lang)` at `:808-822`:
    - `IN_APP` branch at `:811-812` uses transport bridge `signInWith` + `cancelSignIn`.
    - Browser branch at `:813-819`: `signInWith: async (provider) => { const url = await signInUrl(api, provider); ... location.assign(url); return null; }`.
  - Compiled pattern matches `signInWith: async <arg> => { let <urlVar> = await fn944(` (literal deminified name `fn944`), and inserts:
    `...(typeof globalThis.__d2sElectrobunSignInCancel === "function" ? { cancelSignIn: () => void globalThis.__d2sElectrobunSignInCancel() } : {}),`
    immediately before `signInWith`.
  - `OnlineMenu.cancelSignIn?` declared `src/game/frontend/onlineScreen.ts:146`; `withProvider` in screen checks `if (menu.cancelSignIn) go('browser')` at `:635`, awaits `menu.signInWith!(which)` at `:636`; browser wait CANCEL stone at `:968` calls `menu.cancelSignIn?.()`.
  - `Transport.cancelSignIn?` `src/game/online/api.ts:56`; desktop bridge exposes at `api.ts:237-247`; live transport forwards at `src/game/online/liveCopy.ts:46-49`.
- Fork shim/Electrobun side:
  - `tools/browser/shim/bridge-app.js:105-111` `onlineSignIn`/`onlineSignInCancel`; `:98-100` `onlineCall`.
  - `tools/browser/shim/online.js:316-333` `signIn`/`cancel` (Pending verifier).
  - Electrobun preload bridge `tools/electrobun/src/bun/preload.js:466-515` exposes `window.__d2sElectrobunSignIn` and `__d2sElectrobunSignInCancel`; system browser/loopback in `tools/electrobun/src/bun/auth.ts` / `tools/electrobun/src/shared/auth.ts`; README `tools/electrobun/README.md:56-67`.
  - The injected URL adds `?d2s_signin=1#d2s-signin=…`; callback result code is then traded through existing `takeSignInReturn`/handoff path.

---

## 7. `rewriteApiBase` / `transformSiteAsset` / `injectBuild`

### `rewriteApiBase` — transform.mjs:421-428
- Replaces every `STOCK_API` (`https://api.d2survivors.lol`) with normalized `base` (trailing `/` stripped); throws when 0 matches and target ≠ stock.
- Call sites: `build-web.mjs:547-550` only when `apiBase` truthy and original source includes `STOCK_API`; increments `rewrittenAssets`; fails at `:563-567` when `apiBase && apiBase !== STOCK_API && rewrittenAssets === 0`. `serve.mjs:117,126-130` validates stock constant exists at startup when `--api-base` differs; `:347-349` rewrites per request.
- Upstream TS mapping:
  - `src/game/online/config.ts:9` `STAGING_API` (`api-staging…`), `:10` `LIVE_API` (`https://api.d2survivors.example`, stock host in shipped bundle).
  - `onlineApi(env = import.meta.env, open = ONLINE_OPEN)` `config.ts:25-33`:
    - `DEV && MODE === 'warlock'` → null (`:26`)
    - `DEV` → `VITE_ONLINE_API || STAGING_API` (`:27`)
    - `VITE_BETA_APP === '1'` → `VITE_ONLINE_API || STAGING_API` (`:30`)
    - `VITE_PREVIEW` → `STAGING_API` (`:31`)
    - else `open || VITE_ONLINE === '1' ? LIVE_API : null` (`:32`)
  - `BuildEnv` interface `config.ts:12-22` documents `VITE_ONLINE_API` (17), `VITE_ONLINE` (16), `VITE_BETA_APP` (19), `VITE_LIVE_API` (21).
  - `onlineBuild` (`:36-39`) uses `BUILD_ID`; `betaPage` 42-44; `betaApp` 47-49; `liveCopyHere` 55-57; `liveCopyApi` 60-62 (`(env.DEV && env.VITE_LIVE_API) || LIVE_API`); `liveCopyBuild` 74-76 (`__LIVE_RELEASE__`); `SEND_PAGE_HEADER=false` 88; `onlinePage` 98-101.
  - Note: `VITE_ONLINE_API` is only honored in `DEV` and `VITE_BETA_APP === '1'`, **not** in a production bundle. Fork `build-web --api-base` works by literal rewrite of `STOCK_API` in shipped JS (wherever `config.ts` compiled, historically `site-*.js`), not by defining `VITE_ONLINE_API`. `onlineApi()` remains compile-time; runtime `window.__d2ApiBase` is consumed by fork shim/site, not by upstream `onlineApi`.
  - Related Vite define: `__BUILD__`/`__COMMIT_AT__` set by `tools/page-stamps.ts:65-71` (`pageDefines` called from `vite.config.ts:270`); `src/game/build.ts:2-11` exports `BUILD = \`Build ${__BUILD__}\``, `BUILD_ID = __BUILD__`, `COMMIT_AT`; `config.ts:66,74` uses `__LIVE_RELEASE__`; `src/provenance.ts:14,32` uses `__D2S_RELEASE__`.

### `transformSiteAsset` — transform.mjs:347-354
- Only `home-*.js` / `leaderboard-*.js`; requires **exactly one** match of compiled:
  `globalThis.location?.hostname==="d2survivors.lol"?"https://api.d2survivors.lol/v1/lb":\`${globalThis.location?.origin??""}/v1/lb\``
  replaced with `` `${globalThis.__d2ApiBase || (globalThis.location?.origin ?? "")}/v1/lb` ``.
- Applied in `build-web.mjs:622-632` only to copied site JS; throws if count ≠ 1 (not skipped). `serve.mjs` does not call it (dev server serves play/shim, not vendored site pages).
- Upstream mapping:
  - Plain website (vendored `tools/browser/site/assets/*`): `src/site/boards.ts:11` `API = hostname === 'd2survivors.example' ? 'https://api.d2survivors.example/v1/lb' : \`${origin ?? ''}/v1/lb\``; compiled into `home-*.js` and `leaderboard-*.js` (worked deminified assets show two matches: e.g. `home-ZOO2476P.js:8` variable `C`, `leaderboard-2MU7KK55.js` variable `Ut`).
  - Vite leaderboards page path: `src/landing/lbSource.ts:10` imports `{ LIVE_API, onlineApi }`, `:34-35` `sourceOf = (online, api = onlineApi()) => online ? { base: \`${api ?? LIVE_API}${ONLINE_BASE}\`, online: true } : { base: API_BASE, online: false }`; `ONLINE_BASE`/`API_BASE` from `src/leaderboard/api.ts:9,11`. On the upstream Vite build, `LIVE_API` is embedded and would be rewritten by `rewriteApiBase` if it is the stock literal; on the fork vendored plain site path, `src/site/boards.ts` expression is rewritten by `transformSiteAsset` to read `window.__d2ApiBase`. If porting to build from source, either bake `__d2ApiBase` into `lbSource.ts`/`boards.ts` or keep the site asset transform.
- Runtime `window.__d2ApiBase` consumers after build:
  - `tools/browser/shim/online.js` (`createOnline` request base comes from `ApiBase` passed by Game/setup; `resolveForkBuild` reads `__d2Build` lines 29-52; `resolveKitId` lines 54-75; headers `x-d2s-build`/`x-d2s-kit` lines 255-280).
  - `tools/browser/shim/index.js:513` `initSetup` `apiBase = target.__d2ApiBase ?? ""`; `:585` `initShim` same; `:324,337,678` `createReplayTransport` uses `apiBase` and `targetBuild`/`targetKitId` headers.
  - `tools/browser/shim/sync.js:118-144` `resolveApiBase(win)` reads `__d2ApiBase`, `resolveSignalUrl` prefers `__d2SignalUrl` else derives `ws(s)://api.host/ws-signal` from `__d2ApiBase` else same-origin; initialized with globals at `:862-863`.

### `transformPlayHtml` / `injectBuild`
- `transformPlayHtml` (transform.mjs:398-413):
  - Matches exact built tag (`GAME_SCRIPT_RE`; built `work/deminified/web/play/index.html:41`: `<script type="module" crossorigin src="../assets/game-BY9nUTq1.js"></script>`; upstream source `play/index.html:197` is `/src/main.ts` in dev).
  - Requires `<body class="...no-run...">` (`NO_RUN_BODY_RE`; source `play/index.html:39`, built line 68).
  - Replaces tag with `BOOT_HIDE_STYLE` + `<script>window.__d2GameModule = "/assets/game-<hash>.js";</script>` + `<script type="module" src="/boot.js"></script>`.
  - HUD/hidden elements remain in HTML: `#hud` `play/index.html:42-69`, `#touch` `:72-79`, `#ctrlpnl` created by `src/game/d2hud.ts:932` (`div('frame', 'ctrlpnl')`), visibility rules in `src/game/frontend/frontend.css:51-54` and `src/style.css:437-448`; `Game.ts` toggles `no-run` (`:1710,2075,2293,3885,4057` add; `:2472,3844,4654,10090` remove; `:10325` toggle).
- `injectBuild` (transform.mjs:436-444): injects `window.__d2Build = "<escaped>";` immediately before `/boot.js` tag; escapes `\`, `"`, `<`.
- How boot gate works (`tools/browser/shim/boot.js:1-17`):
  - imports `initShim` from `/shim/index.js`.
  - if `?sync=` present anywhere in search, redirects via `location.replace('/shim/sync.html?sync=<encoded>' + (mode=send|receive ? '&mode=…' : ''))` before `initShim`.
  - else `await initShim()`; false redirects `location.replace('/setup.html')`; true dynamically `import(window.__d2GameModule)`.
  - `initShim` (`tools/browser/shim/index.js:545-...`) reads OPFS active generation (`shouldGate`: !active || !manifestHash at line 50), registers `/sw.js` scope `/`, sets localStorage `d2s:files=own`, installs bridges/online/replay/touch, and returns true. Without active generation, setup is the only path.
- `window.__d2Build` / `__d2KitId` / `__d2ApiBase` / `__d2SignalUrl` are stamped by `build-web.mjs:77,102-125` runtime config tag or `serve.mjs:148-170`:
  - `build-web`: `runtimeConfigTag(apiBase, signalUrl, build, kitId)` emits `window.__d2ApiBase`, `window.__d2SignalUrl`, optional `window.__d2Build`, optional `window.__d2KitId`; `injectRuntimeConfig` anchors before `BOOT_TAG`, else setup script tags, else `</head>`; throws if none.
  - Play page in build: `transformPlayHtml` → `injectBuild` → `injectRuntimeConfig(..., build=null, kitId)` (`build-web.mjs:642-646`), so build id appears once from `injectBuild`; setup receives build inside runtime config (`transformSetupHtml` passes `build` at `:661-667`), so `initSetup` sees `targetBuild`.
  - `serve`: runtime config includes `__d2ApiBase`, `__d2SignalUrl`, optional `__d2Build` only when `--build`; play does `transformPlayHtml` + `injectBuild` if build + runtime config with build null (`serve.mjs:333-337`); setup passes build into runtime config (`:196` via `transformSetupHtml`); sync gets runtime config (`:329-332`).
  - `jsString` escapes `<` as `\u003c` (build-web:77; serve:148).
  - `window.__d2GameModule` is read only by `boot.js:16`.

---

## 8. Ko-fi removal / Reddit replacement and framara credit/licence locations

### `replaceKofiLinks` (HTML) — transform.mjs:362-373, applied `build-web.mjs:633-640` to every output `.html`
- Early return if neither `ko-fi.com` nor `i-kofi` appears.
- Replaces:
  1. `<symbol id="i-kofi" viewBox="0 0 24 24">…</symbol>` → `REDDIT_SYMBOL` (`#i-reddit`),
  2. exact `<a class="site-mark-btn site-kofi" href="https://ko-fi.com/framara" …>…</a>` → `REDDIT_BUTTON` (`site-reddit`, `data-t-label="navReddit"`, text `Reddit`),
  3. exact `<a href="https://ko-fi.com/framara" rel="noopener">Ko-fi</a>` → `<a href="https://www.reddit.com/r/diablo2survivors/" rel="noopener">Reddit</a>`.
- Throws if any `ko-fi.com` remains anywhere in the HTML; this includes an unrecognized `cta-kofi` band, text links, or custom markup. Fork avoids upstream landing HTML for this reason (see below).
- Does **not** rename CSS classes (`kofi-mark`, `kofi-panel*`), `data-t="navKofi"`, FAQ text, or `data-t-label="navKofi"` etc.; Reddit button uses hardcoded `Reddit` plus `data-t="navReddit"`, and `src/landing/siteText.ts` has no `navReddit` key (site.ts skips empty text at `src/landing/site.ts` apply logic, so text remains `Reddit`).

### `replaceKofiAssetLinks` (JS) — transform.mjs:382-390, applied in `build-web.mjs:551` (game asset loop only; not site assets, not serve)
- Early return if source does not contain `KOFI_URL` (`https://ko-fi.com/framara`).
- Replaces all exact `KOFI_URL` occurrences with `REDDIT_URL`.
- Then, only if `fileName.startsWith("wiki-")` and source contains exact `var str5 = \`a.site-play, a.cta-play\`;`, replaces with `var str5 = \`[data-d2s-no-kofi]\`;`.
- Upstream mappings:
  - `src/landing/siteText.ts:9` `KOFI` (stock URL; work/deminified `wiki-DYpOCz4l.js:13` and `Game-BTyeHgYK.js:3187` show `https://ko-fi.com/framara`), `navKofi` lines 20, 50, kofi panel copy 23-29/53-58.
  - `src/landing/chrome.ts:14` imports `KOFI`; `:18-19` `SYMBOLS` contains `<symbol id="i-kofi">…`; `:50-53,63` bar mark `mark('site-kofi', KOFI, 'kofi', 'navKofi')`; `:76-97` footer line `:89` `<a href="${KOFI}" rel="noopener">Ko-fi</a>`; `:94-97` credits/legal; `siteChrome` plugin `:119-139` replaces `<!--site:bar-->`, `<!--site:footer-->`, `<!--site:head-->`, `<!--site:seo-->`, FAQ placeholders.
  - Wiki shell/cards/prompt:
    - `src/wiki/render.ts:144-195` page shell with `<!--site:bar-->`, `<!--site:footer-->` (chrome plugin fills bar/footer/symbols); `:496,521,540` setup links only.
    - `src/wiki/wiki.ts:5-19`: imports `startSite` from `../landing/site.ts` (`:11`), `KOFI` (`:10`), removes `.site-kofi, .site-play, a[href="${KOFI}"]` only in desktop `IN_APP` (`:18-20`); no server-side removal of bar/footer Ko-fi for web.
    - `src/landing/site.ts:11` imports `startKofiPanel`, `:115-116` calls it for every site page (including wiki) → weekly Ko-fi dialog; panel `src/landing/kofiPanel.ts:9-15` (`PLAY_LINKS = 'a.site-play, a.cta-play'` line 15), `:27-31` `kofiPage` skips `/play/` and desktop, `:84-99` dialog with `#i-kofi` (`:88`), `:110-125` click capture and PLAY link handler. In the wiki chunk this compiles to `var str5 = \`a.site-play, a.cta-play\`;`, which `replaceKofiAssetLinks` neutralizes; if the minifier renames `str5` or the asset is no longer `wiki-*`, the weekly prompt returns and points at the rewritten Reddit URL.
    - `src/landing/site.ts` loads `startKofiPanel`; `src/wiki/wiki.ts` imports `startSite`, so the prompt code lives in `wiki-*.js`, not `Game-*.js`.
  - `src/game/frontend/kofiAsk.ts` (compiled into `Game-*.js`):
    - `KOFI` line 11 (stock URL; work/deminified `Game-BTyeHgYK.js:3187`); `KOFI_ASK_KEY` 14, `KOFI_ASK_GAP` 17, `KOFI_ASK_THANKED` 19, `KOFI_ASK` text 22-26, `kofiAskPress` 33-38, `kofiThanked` 41-42, `KOFI_ASK_ENDS = Date.UTC(2026, 11, 23)` 46, `kofiAskDue` 49-57 (`!inApp || now >= KOFI_ASK_ENDS`), `openKofi` 61-68 (`window.open(KOFI, '_blank')`).
    - Used by `src/game/frontend/index.ts:14,160-168` (`playOnline` gate) and referenced in `screens.ts:49`. `replaceKofiAssetLinks` swaps the URL only; it does **not** change the `KOFI_ASK_ENDS` cutoff or `IN_APP` condition, so the desktop ask is date-dead after 23 Dec 2026 unless patched in source.
  - Upstream landing `index.html:34` loads `/src/landing/landing.ts`, `:37` `<!--site:bar-->`, `:135-145` Ko-fi band (`.cta-kofi` href, `<use href="#i-kofi">`, `data-t="donate"`), `:148` `<!--site:footer-->`; `src/landing/landing.ts:18-19` `SHOW_DONATE = true`, `:49-51,88-90,238`; `src/landing/faq.ts:262-265` Ko-fi question. Fork's `build-web` does **not** use this upstream root HTML or FAQ source: it writes `tools/browser/site/index.html` (already Reddit-oriented; see below) and composes `tools/browser/site/docs/*.html`. If upstream root landing HTML is ever fed to `replaceKofiLinks`, the `.cta-kofi` link is not in the recognized set and the final `ko-fi.com` check throws.
  - `tools/browser/site` vendored pages/assets (build-web copies these after game transform):
    - `tools/browser/site/index.html`: header, Reddit contact `:37,94,102` (no Ko-fi), site credits/licence comment `:4-5`, footer content around credits `:101` currently says `© 2026 Horchata Studio`.
    - `tools/browser/site/leaderboards/index.html:4-5`, `:53` credits (`Horchata Studio`).
    - `tools/browser/site/patch-notes/index.html:4-5`, `:555` credits (`Horchata Studio`).
    - `tools/browser/site/docs/faq.html`: `i-reddit` symbol `:51`, `site-reddit` button `:63`, Reddit footer `:94`, framara meta/author `:22,35-36`, footer X/framara `:95-96`, credits `:99` (`Made by framara (@framara on X)`).
    - `tools/browser/site/docs/legal.html`: `:22,35-36,124,169,189-193` framara meta/credits/footer; `i-reddit` `:51`, `site-reddit` `:63`, Reddit footer `:188`.
    - `tools/browser/site/docs/privacy.html`: `:22,35-36,213-217` framara meta/credits/footer; `i-reddit` `:51`, `site-reddit` `:63`, Reddit footer `:212`; text mentions Reddit at `:133,192`.
    - These vendored pages already contain `i-reddit`/Reddit, so `replaceKofiLinks` early-returns on them. They are copied into output by `build-web` (`index.html` with root-sync forward, directories `leaderboards`, `patch-notes`; docs composed into wiki shell).
  - `src/site/pages.ts` (plain-site source used by `tools/site/build.ts`, whose output matches the vendored site assets/pages): `:17` `KOFI`, `:49` `T.kofi`, `:67-68` framara licence copy, `:76-97` bar/footer with Ko-fi link `:87,97`, `:184-186,253` Ko-fi home card, `:2` comment. Not consumed by `build-web` directly, but relevant if regenerating `tools/browser/site` or porting fork site build.
  - Root upstream `faq/index.html`, `legal/index.html`, `privacy/index.html`, `leaderboards/index.html`: Vite page shells / built copies (faq uses `<!--site:faq-->`, etc.; legal/privacy body text mention Ko-fi tips; no `ko-fi.com` link in legal/privacy text? There is no link, just words). `build-web` ignores these root files; it uses `tools/browser/site`.
- Where framara / licence credit appears (not rewritten by `transform.mjs`):
  - `src/provenance.ts:33` runtime `Origin.notice`: `Home: ${ORIGIN_SITE}. © 2026 framara, D2 Survivors Community Licence 1.0: see LICENSE.txt.`; `PROJECT_MARK` `:9`, `ORIGIN_SITE` `:11`.
  - `tools/provenance/notice.ts:32-43` `markHtml` injects HTML comment `:38` `<!-- D2 Survivors · … · © 2026 framara · D2 Survivors Community Licence 1.0, see LICENSE.txt -->`, `generator` meta `:39`, `d2s-origin` meta `:40`; `provenance` plugin `:47-68` emits `LICENSE.txt` (`:66`) and banners CSS/JS.
  - `src/landing/siteText.ts:37` en credits (`Made by your-name (@your-name on X)` sanitized; upstream framara), `:66` ko credits; `src/landing/chrome.ts:94-97` footer `site-credits`/`site-legal` lines from `SITE_TEXT`; `src/landing/seo.ts:28-33` author/social placeholders; `src/site/pages.ts:67-68` plain site credits/Community Licence text; `tools/code-notice.ts:8-16` `CODE_NOTICE`/`CODE_BANNER` is the framara notice on plain-site scripts; `LICENSE.txt` first lines are the framara Community Licence notice.
  - `src/landing/siteText.ts:38-43` Blizzard disclaimers/legal lines in footer; `src/game/frontend/screens.ts:105-115` `FOOTER`/`COPYRIGHT`.
  - Upstream `index.html` gets head comment/meta from provenance plugin only when built by Vite; fork `tools/browser/site` pages have their own old comments/metas (Horchata/framara mix as listed above). `build-web` does not normalize credits/licence; if fork wants one branding, edit `tools/browser/site` files and/or upstream `siteText`/`site/pages`/`provenance`/`tools/code-notice.ts` in source.

---

## 9. `transformPlayHtml` / play HTML / boot gate

- Upstream `play/index.html`:
  - `:39` `<body class="no-run">` (required by `NO_RUN_BODY_RE`).
  - `:42-69` HUD: `#hud`, `#build`, `#clock`, `#run-info`, `#boss`, `#notices`, `#asides`, `#life`, `#xp`.
  - `:72-79` `#touch`.
  - `:81-199` overlays/panels. `#ctrlpnl` is injected by `src/game/d2hud.ts:932` (`div('frame', 'ctrlpnl')`) and used by `src/style.css:1320-1896`; hidden from first paint by `BOOT_HIDE_STYLE`.
  - `:197` dev script `<script type="module" src="/src/main.ts"></script>`; built Vite output replaces with `:41` `<script type="module" crossorigin src="../assets/game-<hash>.js"></script>` and adds stylesheet `:66`.
- `BOOT_HIDE_STYLE` prevents pre-CSS/JS flash of stock HUD while `body.no-run`; `Game.ts` removes `no-run` once a run/camp/frontend is ready (`Game.ts` add/remove list in §7).
- `boot.js` gate described in §7; sync-before-gate order (`?sync=` never requires extracted files/OPFS generation), otherwise `initShim()` requires active OPFS generation (`tools/browser/shim/opfs.js`/`index.js` `readActive` + `shouldGate`), else redirect `/setup.html`.
- Build-web also injects root sync forward into landing HTML (`ROOT_SYNC_FORWARD`, build-web.mjs:64-75): `<script>if (new URLSearchParams(location.search).has("sync")) location.replace("/play/" + location.search + location.hash);</script>` inserted right after `<head>`. Only build-web does this; serve has no landing page (`/` maps play).

---

## 10. Audio AAC seam: desktop vs browser worker

### Desktop path
- `desktop/extract-worker.ts:1-44`:
  - `:11-14` imports `isMainThread`, `audioEncoder` from `../tools/encode.ts`, `extractAll/FRONT_END_STEPS/STEPS`, `errorDetail`.
  - `:17-18` argv modes `all` / `front-end` / `parts <step>`.
  - `:25-36` `extractAll(installDir, out, { steps, fresh: mode !== 'parts', onProgress → parentPort 'progress', onRead → 'at' })`.
  - `:37` success message `{ type: 'done', audio: audioEncoder()?.name ?? 'wav', steps: timings }`.
  - `:38-41` error `{ type: 'error', ...errorDetail(error) }`.
- `tools/encode.ts`:
  - `MUSIC_BITRATE = 72_000`, `SOUND_BITRATE_PER_CHANNEL = 64_000` (`:20-23`); encoders afconvert/ffmpeg (`:29-45`); `audioEncoder()` probes system command (`:52-63`); `writeAudio(pcm, base, kind)` (`:71-86`) writes WAV if no encoder else spawns convert and returns extension; `audioWritten()` (`:93-98`) waits all encodes; `serveEncodes/useEncoderThread/stopEncodes`.
- `tools/extract-audio.ts:209` writes manifest then `await audioWritten()`; `:267` calls `writeAudio(pcm, join(ctx.out, base), folder === 'music' ? 'music' : 'sound')` and stores `{ file: \`${base}.${ext}\` }` plus optional `loop`; `tools/extract-all.ts:9,179` imports and awaits `audioWritten()` after steps.

### Browser fork seam
- `tools/browser/shim/extract/extractor.worker.js`:
  - Imports `MUSIC_BITRATE, SOUND_BITRATE_PER_CHANNEL, probeAudioFormat, encodeAacM4a, encodeOpusMp4, encodeWavFallback` from `../audio-aac.js` (`:39-45`); docstring `:1-20` protocol (`done.audio: "m4a" | "wav"`).
  - `applyAudioSeam(source)` `:222-240`: requires regex `/\/\/ tools\/encode\.ts\r?\nvar MUSIC_BITRATE/` (`AUDIO_SEAM_START` `:113`) and next occurrence of `"// tools/extract-all.ts"` (`AUDIO_SEAM_END` `:114`); replaces whole compiled `tools/encode.ts` section with:
    ```
    // tools/encode.ts (browser audio seam…)
    var audioEncoder = () => __audioSeam.aac ? { name: "m4a", ext: "m4a" } : null;
    function writeAudio(pcm, base, kind) { return __audioSeam.writeAudio(pcm, base, kind); }
    async function audioWritten() { return __audioSeam.audioWritten(); }
    function serveEncodes() {}
    function useEncoderThread() {}
    function stopEncodes() {}
    ```
  - `createAudioSeam(options)` `:252-320`: `format` defaults `aac` (or `aac:false → wav`), validates aac/opus/wav; `aac = format !== "wav"`; `includeMusic`; `writeFile` required. `writeAudio(pcm, base, kind)`: if `includeMusic=false` and `kind==='music'` throws (extract-audio catch skips entry); if wav writes `encodeWav` immediately and returns `"wav"`; else computes `bitrate = audioBitrate(kind, pcm.channels)` (`:126-128`: music 72000 else 64000*channels), starts async `encodeCompressed({ samples: pcm.data, sampleRate, channels, bitrate, bitsPerSample })` (AAC or Opus chosen by format), writes `<base>.<ext>` (`ext = audioExtension(format)` = `"m4a"` unless wav), collects pending job, returns `"m4a"`. `audioWritten()` awaits pending; catches encode errors and warns.
  - Audio filtering: `createMusicFilteredWriter(writer, includeMusic)` `:201-214` drops `music/` writes; `audioManifestFilteredFs(fs)` `:183-199` strips `music` entries and ambience `song` refs from `audio.json` (`filterAudioManifest` `:151-176`); wired in `createSyncRuntime` `:1226-1238`.
  - `runExtractor` `:1255-1365`: probes before extraction via `const format = await probeAudioFormat()` `:1278-1279`; warns `AUDIO_WAV_SIZE_WARNING` (`:109-110`) if wav; creates seam `:1233`; sets host port done info `audio: audioExtension(format)` `:1297`, `warning` if wav `:1299`, and process env `D2_AUDIO: audioExtension(format)` `:1306`; lanes get `audioFormat: format, aac: format !== "wav"` in `createWorkerThreadsShim` init `:1328`.
  - `runThreadWorker` (nested lane) `:1371-1448`: format from `message.audioFormat ?? (aac false ? wav : aac)` `:1382`, creates sync runtime with format `:1390-1397`, env `D2_AUDIO` `:1398`, applies same `applyLaneSeam(applyAudioSeam(...))` `:1430` and passes seam to factory `:1445`.
  - Fetch path: `/extract-worker.cjs` (`WORKER_FILE` `:59`), `new Function(..., "__audioSeam", source)` adds seam parameter `:1356-1364` / `:1436-1444`; `applyLaneSeam` wraps lane patches around audio seam.
- `tools/browser/shim/audio-aac.js`:
  - Constants `MUSIC_BITRATE=72000`, `SOUND_BITRATE_PER_CHANNEL=64000` (`:10-11`), codecs `mp4a.40.2` / `opus` (`:13-14`), probe rates 44100 / Opus 48000, chunk 4096, queue 8 (`:15-18`).
  - `probeAudioEncoder(codec, rate)` `:33-89`: requires `AudioEncoder`, `AudioData`, `isConfigSupported`; checks config mono 64 kbps at rate; actually instantiates encoder, configures, creates 1-second f32-planar silent `AudioData` (`numberOfFrames: sampleRate`, timestamp 0), `encode`, `flush`, requires no error and at least one non-empty output chunk.
  - `probeAudioDecoder(codec, rate)` `:91-112`: requires `AudioDecoder`, `isConfigSupported`; config `{ codec, sampleRate, numberOfChannels: 2 }`, returns `supported === true` (no decode sample).
  - `probeAacEncoder` `:114-116`, `probeOpusEncoder` `:122-124`, `probeAacDecoder` `:132-134`, `probeOpusDecoder` `:140-142`; `probeAacSupport()` `:148-152` = **decoder first**, then encoder; `probeOpusSupport()` `:154-158` = decoder then encoder; `probeAudioFormat()` `:165-171` order AAC → Opus → `"wav"` (AAC requires both because Chromium/CEF can encode AAC but not decode/play it).
  - `encodeMp4Audio(codec, options)` `:287-450`: requires `AudioEncoder`, `AudioData`, `EncodedAudioChunk`; validates channels 1-8, positive sampleRate/bitrate; config `{codec, sampleRate: outputSampleRate, numberOfChannels, bitrate}`; Opus forces output 48000 and resamples planar from 22050/44100 via `resamplePlanar` (`:324-330,267-285`); AAC keeps source rate; uses vendored `mp4-muxer` `ArrayBufferTarget`/`Muxer` with `audio: { codec: codec===opus ? "opus" : "aac", numberOfChannels, sampleRate: outputSampleRate }`, `fastStart: "in-memory"` (`:333-361`); pins `Date.now = () => 0` around Muxer construction for deterministic bytes/generation manifestHash (`:335-359`); chunks PCM into `CHUNK_FRAMES=4096` f32-planar channel-major `AudioData` with microsecond timestamps, muxes chunks via `muxer.addAudioChunk(chunk, meta)`, waits queue (`waitForQueue` `:260-265`), `flush`, `finalize`, returns `new Uint8Array(target.buffer)`; `NotSupportedError` → `null`, closes encoder/AudioData (`:362-449`). `encodeAacM4a` `:458-465`, `encodeOpusMp4` `:467-475`, `encodeWavFallback` `:478-497` (44-byte RIFF header + data).

### What the fork build worker must preserve
1. **Section anchors in bundled `extract-worker.cjs`**: exact comment `// tools/encode.ts` followed by a line beginning `var MUSIC_BITRATE` (regex `AUDIO_SEAM_START`), and next marker `// tools/extract-all.ts` (`AUDIO_SEAM_END`). Renaming/reordering `tools/encode.ts` vs `tools/extract-all.ts`, stripping those labels in bundling/minification, or changing `MUSIC_BITRATE` to `const`/property access breaks `applyAudioSeam` (throws).
2. **Contract symbols inside the replaced section**: `audioEncoder`, `writeAudio(pcm, base, kind)`, `audioWritten`, `serveEncodes`, `useEncoderThread`, `stopEncodes`. `extract-worker.ts:37` calls `audioEncoder()?.name ?? 'wav'`; `extract-audio.ts:267` calls `writeAudio(...)` synchronously and expects an extension string back; `extract-all.ts:179`/`extract-audio.ts:209` await `audioWritten()`. The seam returns `{name:"m4a"}` only when `audioFormat !== 'wav'` (`extractor.worker.js:230-236`) and synchronous extension `"m4a"` or `"wav"`.
3. **Audio probe before extraction**: `probeAudioFormat()` must run where WebCodecs globals exist and require both encode and decode support; AAC-LC (`mp4a.40.2` at 44.1k) first, then Opus at 48k, then WAV. Never drop decoder probe or reorder to encoder-only; Chromium/CEF exposes AAC encoder without decoder and would produce silent `.m4a`. Preserve `AUDIO_WAV_SIZE_WARNING` in warning/log/done when wav (`extractor.worker.js:109-110,1278-1279,1299`).
4. **Opus-in-MP4 fallback**: preserve `encodeOpusMp4` path, 48 kHz resampling (`resamplePlanar`) for 22.05/44.1 kHz D2 PCM, muxer codec `"opus"` + `.m4a` extension, in-memory faststart, deterministic timestamp pinning (`Date.now = () => 0` during `new Muxer`), `EncodedAudioChunk` requirement, chunked `f32-planar` channel-major buffers, queue/flush/finalize and `NotSupportedError → null`.
5. **Bitrate/format rules**: `MUSIC_BITRATE=72000`, `SOUND_BITRATE_PER_CHANNEL=64000` per channel; `writeAudio` kind `'music'` vs `'sound'`; `audioExtension(format)` maps both aac and opus to `"m4a"`, only wav to `"wav"`; `audio.json` entries keep desktop shape `{ file: "<base>.<ext>", loop?, ... }`; `includeMusic=false` strips `music/` writes and `audio.json.music` + ambience `song` references and throws for music writes; malformed manifest left untouched.
6. **Async encode lifecycle**: `writeAudio` returns extension before encode finishes; manifests written before `audioWritten()`; `audioWritten()` must await all pending jobs (and per-lane before done), errors warn and leave missing files (writtenBytes skips ENOENT); `done.audio` from host port (`audioExtension(format)`) and `extract-worker.ts`'s `audioEncoder()?.name` both stay consistent (`m4a` / `wav`).
7. **Worker/runtime plumbing**:
   - `/extract-worker.cjs` must be fetched from root (`WORKER_FILE="/extract-worker.cjs"`).
   - Seam module URLs `../audio-aac.js` and `../vendor/mp4-muxer.js` must stay reachable under `/shim/` (build copies whole `shim/` tree; setup route only sets COOP/COEP on `/shim/extract/extractor.worker.js`, not imported modules).
   - Nested lane workers must receive `audioFormat`/`aac` and build their own `createSyncRuntime` + seam; apply `applyLaneSeam(applyAudioSeam(...))` on both main and lane paths; preserve deterministic m4a bytes for shared generation `manifestHash` and lane write flushing (`extractor.worker.js:1226-1238,1274-1300,1320-1330,1380-1445`).
   - Host `done` protocol must keep `audio: "m4a" | "wav"`, optional `warning`, `includeMusic`, `gen`; setup page waits for `done`.

---

## 11. Hidden behavior / build-serve details not covered above

### `build-web.mjs`
- Defaults `DEFAULTS` (`:50-60`): input `work/deminified/web`, output `work/build/web`, shim `tools/browser/shim`, setup `extracted/desktop/dist/setup`, extract worker `extracted/desktop/dist/extract-worker.cjs`, kit `extracted/desktop/dist/replay-kit`, lock `kit.lock.json`, pages `tools/browser/deploy/pages`, site `tools/browser/site`. `STOCK_API` `:37`, `BOOT_TAG` `:38`, `SETUP_SCRIPT_TAGS` (`setup.js` or `/setup/setup.js`) `:39-42`.
- `SETUP_BOOTSTRAP_TAG` `:43-44`: `<script type="module">import { initSetup } from "/shim/index.js?v=3"; await initSetup();</script>` inserted before setup script tag; comment/mechanism installs `window.d2desktop` before setup bundle runs (shim `initSetup` at `tools/browser/shim/index.js:493-526` builds mirror/online/setupDeps/desktop bridge/touch; game gate not consulted).
- `SETUP_SYNC_LINK` `:45-48`: `<p id="d2s-sync-link" style=…><a href="/shim/sync.html" …>Send/receive files from another device</a></p>`; `injectSyncLink` `:129-136` skips if `href="/shim/sync.html"` exists, else inserts before first of `<p class="legal"`, `</main>`, `</body>`, else appends (must be inside `<main>` or setup CSS `.stage` hides it; serve `:172-182` same).
- `normalizeApiBase` `:79-92`: empty allowed; strips trailing slashes; validates URL and `http:/https:/ws:/wss:` protocol; `signalUrlFor` `:94-100` yields `ws(s)://<host>/ws-signal` or `""`; build requires `--build` non-empty (`:473-474`), rejects output overlapping input (`:465-471`), clean recreates output (`:522-524`) deterministic sorted walk.
- `transformSetupHtml` `:138-168`: **requires** existing CSP meta tag (`:139-141`, throws if missing); rewrites relative `href/src` in `link/script/img` to `/setup/...` `:142-145`; `hardenSetupCsp` `:146-149`; requires setup script tag `:150-152`; `injectRuntimeConfig(..., build, kitId)` `:153`; sync link `:154`; injects bootstrap tag before setup script `:155-167` (throws if none); writes same transformed HTML to `/setup.html` `:668` and `/setup/index.html` `:671` so `/setup` and `/setup/` clean URLs both transformed.
- `csp.mjs`:
  - `hardenSetupCsp(policy, {apiBase})` `:6-75`: parses semicolon directives, adds `script-src 'self' 'unsafe-inline'` if missing or appends `'unsafe-inline'`; throws if existing `script-src` has nonce/hash sources (`:33-37`); ensures `style-src 'self' 'unsafe-inline'`; adds `apiBase` origin to `connect-src` if valid URL; preserves other directives/token order.
  - `gameCsp({apiBase})` `:99-112` (plus `DEFAULT_GAME_API_BASE = https://d2s-api.smurfiez.com` `:77`): reference policy matching `deploy/pages/_headers` for `/play/*`, `/shim/*`, `/leaderboards/*` (self, inline/eval/blob, Turnstile, API http + ws connect, workers, frame-src Turnstile, object none, base self). Used in tests; serve does not emit it, Pages `_headers` does.
- Site assembly (`build-web.mjs:569-640`):
  - Copies/emits `tools/browser/site/index.html` with root sync forward `ROOT_SYNC_FORWARD` `:66-75`; copies `leaderboards/`, `patch-notes/` with `copyTreeNoOverwrite` (throws if collision); optional `download/` copy `:601-603`; site `assets/` copied to output `/assets` and throws on any game asset basename collision `:589-600`; `SITE_DOCS = ["faq","privacy","legal"]` `:62` composed with `composeDocPage` `:338-366`:
    - takes doc `<main>`, `<body ...>`, `<title>`, `<meta name="description">`, throws if any missing;
    - takes wiki shell from output `wiki/index.html` (`<main>` … `</main>`, requires `<body>` and `<header class="site-bar"` in prefix), swaps title/description/body attrs, strips `aria-current="page"` and adds it to FAQ link for faq, combines shell head/header + doc main + shell footer.
  - `assertCleanSiteHtml` `:326-332` rejects Cloudflare leftovers `/cdn-cgi/`, `cloudflareinsights`, `email-decode` in site HTML/doc sources/output.
  - `injectRuntimeConfig` applied to site HTML (`index`, `leaderboards`, `patch-notes`, composed doc pages) with `build=null`, `kitId` `:617-621`; `transformSiteAsset` to copied site JS `:622-632`; `replaceKofiLinks` to every output `.html` after composition `:633-640`.
  - Site `assets` copied after game asset loop so `rewriteApiBase`/`replaceKofiAssetLinks` never touch vendored site assets.
- Kit lock (`build-web.mjs:233-305,491-510`):
  - `kitHashes(kitDir)` hashes relative sorted file names + sha256 bytes (null separators) and worker.mjs separately (`workerSha256`, `kitSha256`), walks symlinks; `verifyKitLock` requires `kit/kit.json`, `kit/tools/replay/worker.mjs`, lock JSON, compares `build`, `commit`, `workerSha256`, `kitSha256`, requires non-empty `kitId`, throws drift list.
  - Verification auto-on for default kit dir (`kit.lock.json` at repo root), explicit `lockPath`/`verifyKit`, or co-located `kit/kit.lock.json`; temp test kits without co-located lock can opt out. `kitId` from lock is stamped into every runtime config tag (`__d2KitId`) and `build.json`; used for `x-d2s-kit` headers and replay kit identity.
  - Copies replay kit to `/kit/**` and extract-worker to `/extract-worker.cjs` `:673-675`; copies `pages/_headers` and optional `_redirects` `:677-680`.
- Asset fingerprinting (`build-web.mjs:368-421,682-688`):
  - `changedFiles` = any game asset whose transformed source differs (all transforms/API/Ko-fi) plus any site JS rewritten by `transformSiteAsset` (and later fingerprinted as one batch; note wiki/game asset changed by Ko-fi pipeline included).
  - Shared deterministic suffix = first 10 hex of sha256 over `relpath\0bytes\0` for sorted changed files; renames every changed asset `basename.<suffix>.ext` (e.g. `game-BY9nUTq1.7b1f9bfd12.js`), rewrites references by basename in all output text files with extensions `.js/.mjs/.cjs/.html/.htm/.css/.json/.webmanifest/.xml/.txt/.yml/.yaml/.svg` (longest name first). Only changed assets get new suffix; unchanged upstream hashed assets keep names. This is required because `/assets/*` is served immutable by Pages `_headers`.
  - `build.json` written after fingerprinting with `{ apiBase, build, (kitId?) }` `:684-688` (not subject to reference rewrite because created after); return counts `{output, apiBase, build, kitId, rewrittenAssets, rewrittenSiteAssets, fingerprintedAssets}`.
- Build requires shim files `boot.js`, `sw.js`, `import-worker.js`, `sync.html` (`:483-486`), setup `index.html`, `extract-worker.cjs`, kit dir, `pages/_headers`, site `index.html`, `leaderboards/index.html`, `patch-notes/index.html`, `assets/` dir, docs faq/privacy/legal (`:483-520`).

### `serve.mjs`
- Startup `validateGameAssets()` `:83-132`: walks all `/assets/*.js`, applies `transformGameAsset` in memory, throws if `hasRelativeSetupLink` remains (`:111-115`), collects applied patches, checks `missingGamePatches` (`:120-125`), requires stock API constant anywhere if `apiBase && apiBase !== STOCK_API` (`:117,126-130`). Runs before listening; startup failure loud.
- CLI/options `:46-77`: `--port` default `PORT`/5299, `--web` default `work/deminified/web` else `extracted/desktop/dist/web`, `--kit`, `--build` optional, `--api-base` optional (no protocol validation; trailing slashes stripped), `--replay-fixture` requires existing dir at startup; `--data` ignored. Listens `127.0.0.1` only.
- Routing `:282-371`:
  - `/v1/replays/*` replay fixture handled before proxy (`handleReplayFixture`); `/v1/*` and `/auth/*` dev proxy to `apiBase` when set (CORS origin echo).
  - `/setup.html` and `/setup/*` via `resolveSetupRoute` from `extracted/desktop/dist/setup` (`lib/setup-routes.mjs`); `headersFor` sets COOP/COEP same-origin/require-corp only for `/setup.html`, `/setup/*`, and exact `/shim/extract/extractor.worker.js` (not imported shim modules); HTML goes through `transformSetupHtml`; `cache-control: no-store`.
  - `resolveRoute` (`lib/routes.mjs`): `/` → `play/index.html`; `/play/*`; `/assets/*`; `/download/*`; `/wiki/*`; `/extract-worker.cjs`; `/kit/*`; `/import/worker.js` → shim `import-worker.js`; `/boot.js`, `/sw.js`; `/shim/*`; `/lib/*`; root allowlist (`favicon*`, `icon-*`, `apple-touch-icon.png`, `manifest.json`, `changelog.json`, `site.json`, `robots.txt`, `sitemap.xml`, `llms.txt`, `fonts-ko|zh|zh-tw/*`). `/d2/*` is never served from disk (service worker/OPFS only).
  - `/shim/sync.html` gets runtime config injected (`:329-332`); play HTML `transformPlayHtml` + optional `injectBuild` + runtime config build=null (`:333-337`); `/assets/*.js` transformed on request (`transformGameAsset` + guard + `rewriteApiBase` only if apiBase && source includes stock) (`:338-351`). Serve does **not** call `transformSiteAsset`, `replaceKofiLinks`, `replaceKofiAssetLinks`, or fingerprinting; no landing/site pages.
  - Response headers `cache-control: no-store` plus `headersFor(pathname)`.
  - `signalUrl(req)` `:134-146`: ws(s) from `apiBase` host + `SIGNAL_PATH`, else `ws://<request host>/ws-signal`; runtime config build optional; setup transform `:187-210` does not require CSP meta/setup script tag (falls back `</head>` or prepends bootstrap), does prefix setup asset links and `hardenSetupCsp`, injects sync link, bootstrap (same tags).
  - Dev signaling WS `:373-392`: `attachSignaling(server, { origins: D2S_WEB_ORIGINS ?? "" })`; only `SIGNAL_PATH` upgrade allowed, all other upgrades answered 404 and destroyed; cleanup on close.
  - Error path 500 text/stack (`:359-369`).
- Shim interactions already covered: runtime config targets (`__d2ApiBase`, `__d2SignalUrl`, `__d2Build`, `__d2KitId`), boot gate, setup bootstrap, sync page (`?sync` receive mode, `from=play` focused send), replay bridge forcing `on: true`, `x-d2s-build`/`x-d2s-kit` headers.

### Cross-cutting checks/tests
- `tools/browser/test/transform.test.mjs` covers each transform, real deminified assets, missing/duplicate anchors, no-run body, API rewrite, build injection, passkey/electrobun execution (including native bridge result URL), setup links, mobile nav, Ko-fi HTML/JS, `missingGamePatches`.
- `tools/browser/test/build-web.test.mjs` covers runtime config, setup CSP/asset rewrite/sync link/bootstrap, root sync forward, site docs composition, site asset rewrite, fingerprinting/renames, kit lock, forbidden Cloudflare leftovers.
- `tools/browser/test/audio-aac.test.mjs` / `extractor-audio.test.mjs` cover AAC/Opus probe order, Opus resample/MP4 mux, WAV fallback, audio seam replacement, includeMusic filtering.
