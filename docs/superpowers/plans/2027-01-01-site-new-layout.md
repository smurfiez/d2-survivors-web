# New Site Layout (d2survivors.lol-style, Vite-only) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans (or the workspace's Single-agent mode) to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild the fork's public site in the new d2survivors.lol layout — slate night palette, Inknut Antiqua / Alegreya Sans / Almendra, sticky bar, hero with masonry-arch window, run/acts band, eight-class grid, deepest-clears band, community band — in our own code, entirely through the Vite build, with the vendored `tools/browser/site/` overlay and `build-web`'s site composition removed.

**Architecture:** Every site route becomes a Vite input built with shared `src/landing/chrome.ts` + `site.css`; `build-web.mjs` shrinks to game assembly + runtime config/auth-script injection; `/download/latest.yml`, the vendored tree, and site-page transform code are deleted. Electrobun-only (no desktop build variant). Assumes `2027-01-01-desktop-app-cleanup.md` has landed first (`src/setup/`, `tools/extract/`, `work/dist/`).

**Tech Stack:** Vite, TypeScript, esbuild-generated assets, Vitest, node:test, Cloudflare Pages.

**Spec:** `docs/superpowers/specs/2027-01-01-site-new-layout-design.md`

## Global Constraints

- Own code only: never copy CSS/JS/HTML/SVG paths from d2survivors.lol (or the deleted vendored tree); layout/palette/typefaces reimplemented fresh. Palette tokens: night `#11151b`, stone `#191f27`, stone-hi `#232b35`, edge `#3a4551`, lead `#07090d`, bone `#ece8dc`, text `#cfd2d0`, dim `#9aa5ae`, tallow `#f2d596`, tallow-hi `#fff0cb`, blood `#e2604f`; class colours `#f0a64b #c09af5 #f07a5e #9fcb6a #77d2bd #efdfa6 #7db4f7 #ec7492`; aria/#11151b theme-color.
- Every player-facing line EN + KO (`data-in` or `data-t` + `siteText.ts`); site pages image-free, game-art-free (inline SVG + CSS only) and tracker-free.
- Fork CTAs: **Play in the browser** (`/play/`) primary; desktop app = Electrobun GitHub Releases via `src/landing/downloads.ts` (add Intel Mac link); Discord + Reddit; no Ko-fi, no Skullfire promo, no online-closing notice, no `/download/latest.yml`.
- Keep `tests/notices.test.ts` footer lines (`<p class="site-legal" data-t="legal1|2|3">` with exact strings), `tests/seo.test.ts` landing terms/JSON-LD, `#d2s-site-auth` nav link + `/shim/site-auth.js`, claim DOM ids/flow, `?sync`/deep-link forward script, `?home`.
- Old HOR-2716 `src/landing/leaderboards.ts`, `lb*.ts`, `leaderboards.css` stay (used by `src/wiki/items.ts`/tests); the live leaderboard becomes a port of the plain `src/site/leaderboard.ts` UI. Legacy `src/site/` + `tools/site/` toolchain untouched.
- Docs updated in the same commit; records never rewritten. No deploy.

## Review Focus

- `/setup` (COOP/COEP) renders the new bar and its `#d2s-site-auth` link works or is hidden on setup if blocked; runtime config sits before `</head>` on every site page.
- Leaderboard parity with today's live plain leaderboard under `window.__d2ApiBase` (Ladder, tiers, top-20 use, fallen, find, run/player sheet, `#run=`/`#player=`).
- Deepest-clears band hides quietly when `/tiers` fails and never shows an unproven run.
- Every new line has Korean; language toggle persists via `d2s:lang` and `data-in`/`data-t` both switch.
- Patch-notes build renders from `public/changelog.json` + `src/game/lang/ko.json` identically to the old `renderNoteListHtml`.
- Setup page body look unchanged (`body.landing-look` variables) after `site.css` token rewrite.

---

### Task 1: Fonts, theme tokens, shared chrome (bar/footer)

**Files:**
- Create: `src/landing/fonts/inknut-antiqua-600.woff2`, `alegreya-sans-400.woff2`, `alegreya-sans-700.woff2`, `almendra-700.woff2` + their OFL 1.1 licence files (`OFL-*.txt`) vendored from Fontsource/Google Fonts (not from the upstream site)
- Modify: `src/landing/site.css`, `src/landing/chrome.ts`, `src/landing/siteText.ts`
- Test: `tests/notices.test.ts`, `tests/landingDownloads.test.ts` (must stay green)

**Interfaces:**
- Consumes: `SITE_TEXT` keys existing tests depend on (`navWiki`, `navBoards`, `navFaq`, `navDiscord`, `navReddit`, `navPlay`, `foot*`, `credits`, `legal1..3`), `chrome.ts` `siteChrome(root)` markers `<!--site:head|seo|bar|footer|faq ...-->`.
- Produces: `bar(up, path)` new markup: home wordmark, nav links relative to root (`${up}play/`, `${up}wiki/`, `${up}leaderboards/`, `${up}patch-notes/`, `${up}#download`, Discord, Reddit, `<a id="d2s-site-auth" href="${up}claim/">` with EN/KO label via `data-t`), language toggle; `footer(up)` keeps `site-links`, credits and the three `site-legal` lines. `site.css` defines slate `:root` tokens, class colours, new fonts, sticky bar, hero/band/classes/footer components, `.doc-page` and doc styles; `:root:not(:lang(ko)) [data-in='ko']` rules unchanged; `body.landing-look` setup look untouched.

- [ ] **Step 1: Vendor fonts and write the CSS/theme + chrome**

Download the four OFL woff2 files and licence texts into `src/landing/fonts/`; add `@font-face` rules. Rewrite `site.css` tokens/bar/footer/hero/bands/classes/doc/leaderboard/notes/claim foundations (keep class names used by existing wiki/doc markup: `.site-bar`, `.site-pages`, `.site-bar-in`, `.site-footer`, `.site-links`, `.site-legal`, `.site-play`, `.site-menu-toggle`, `.lang`). Rewrite `chrome.ts` bar/footer markup to new structure while keeping `data-t` keys and footer legal `<p>` lines. Add new `SITE_TEXT` strings (`navNotes`, `navDownload`, `navSignIn` etc., EN + KO).

- [ ] **Step 2: Verify existing chrome tests still pass**

Run: `npx vitest run tests/notices.test.ts tests/landingDownloads.test.ts tests/seo.test.ts tests/landing.test.ts`
Expected: PASS (landing test still reads the old page until Task 2).

- [ ] **Step 3: Commit**

```bash
git add src/landing/fonts src/landing/site.css src/landing/chrome.ts src/landing/siteText.ts
git commit -m "feat(site): slate theme, OFL fonts and new shared bar/footer"
```

---

### Task 2: New landing page

**Files:**
- Modify: `index.html` (rewritten), `src/landing/home.ts` (new entry; replaces `src/landing/landing.ts` + `landing.css`), delete `src/landing/landing.ts`, `src/landing/landing.css` (and any imports only they used; check `tests/landing.test.ts`, `tests/landingDownloads.test.ts`)
- Modify: `tests/landing.test.ts`
- Test: `tests/landing.test.ts`, `tests/seo.test.ts`, `tests/landingDownloads.test.ts`, `tests/notices.test.ts`

**Interfaces:**
- Consumes: `src/landing/downloads.ts` (`DOWNLOADS`, `OS_NAMES`, `BETA`, `desktopOs`, `otherOses`), `src/landing/site.ts` (`startSite`, `data-t` swap), `src/landing/siteText.ts`, `/tiers` API shape (`TiersResponse` from `src/leaderboard/api.ts`, shaping logic from `src/site/home.ts` deepest list), `src/site/boards.ts` `CLASS_NAMES`, `runTime`, `tierShield` only if needed (or inline text shield/tier number).
- Produces: `home.ts` starts `startSite({ text, onApply })`; sets OS download button href/sub from `DOWNLOADS`/`desktopOs`; fetches `` `${window.__d2ApiBase || location.origin}/tiers` `` (cache no-store) and renders deepest band (deepest Softcore tier + up to five deepest heroes, hidden on failure/empty); keeps first `<script>` `?sync`/deep-link forward (`?class=…` etc. → `play/`; tracking keys and `?home` stay). `index.html` keeps `<!--site:head-->`, `<!--site:seo-->`, `<!--site:bar-->`, `<!--site:footer-->`; title/description keep "free", "unofficial", "Diablo II", "survivors", "in the browser" (tests/seo).

- [ ] **Step 1: Rewrite the test first**

`tests/landing.test.ts`: keep the forward-script tests unchanged; replace the text table test with: every `data-t="k"` in `index.html` exists in `home.ts`'s en/ko tables (or `SITE_TEXT`), every `data-in` block has a matching `data-in="ko"` sibling, `no tracker` check, primary CTA `href="./play/"`, desktop links equal `DOWNLOADS` values + `macos-x64-D2Survivors.dmg` + releases page, sections exist for run band, eight class links `wiki/skills/<class>/` (all 8), deepest band, Discord + Reddit cards, no `ko-fi.com`.

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run tests/landing.test.ts`
Expected: FAIL.

- [ ] **Step 3: Build the page and script**

Rewrite `index.html` with: hero (title, lead, actions: Play in browser + desktop OS button + "Also for" links + All releases + own-files note, original masonry-arch SVG window + light-up animation under `prefers-reduced-motion`), "How a run goes" band (three paragraphs, three original lancet level-up card SVGs, Act I–V 6-minute timeline + boss key), stone "Eight classes" band (4-col grid of 8 cards with original lancet emblem SVGs, name, tagline, class colour, links to `wiki/skills/<class>/`), "The deepest clears" band (quiet placeholder, populated from `/tiers`), stone "What you need" (own files + wiki getting-started link), Discord, Reddit cards; footer via chrome. Write `src/landing/home.ts` with EN/KO tables and behaviors. Delete `landing.ts`/`landing.css`; update any imports.

- [ ] **Step 4: Run checks**

Run: `npx vitest run tests/landing.test.ts tests/seo.test.ts tests/landingDownloads.test.ts tests/notices.test.ts && npx tsc`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add index.html src/landing/home.ts src/landing/landing.ts src/landing/landing.css tests/landing.test.ts
git commit -m "feat(site): new landing page in the slate layout"
```

---

### Task 3: Patch-notes Vite page

**Files:**
- Create: `patch-notes/index.html`, `src/landing/notes.ts` (thin `startSite` entry)
- Modify: `vite.config.ts` (add `notes` page + site notes plugin), `tools/browser/lib/changelog.mjs` (export `renderNoteListHtml` already exported; reuse)
- Test: `tests/siteNotes.test.ts`, `tools/browser/test/changelog.test.mjs` unchanged

**Interfaces:**
- Consumes: `renderNoteListHtml(entries, koMap)` from `tools/browser/lib/changelog.mjs` (or a TS port imported by both), `public/changelog.json`, `src/game/lang/ko.json`, `src/site/pages.ts` note markup classes (restyled in site.css).
- Produces: a Vite plugin (`siteNotes(root)`) that on `transformIndexHtml` for `patch-notes/index.html` replaces `<!--site:notes-->` with the rendered release list (via `patchNotesHtml`-equivalent: newest ten open, `details.note-older` folded, each release `note`/`note-head`/`note-line`). `patch-notes/index.html` has chrome markers + `<!--site:notes-->` + script `src/landing/notes.ts`.

- [ ] **Step 1: Write failing test**

`tests/siteNotes.test.ts`: import the plugin's render function, feed fixture entries + ko map, assert output contains each build, `new`/`fixed` lines, Korean lines where ko map has them, first 10 in the open list and older in `<details class="note-older">`, and escaped HTML.

- [ ] **Step 2: Run fail**

Run: `npx vitest run tests/siteNotes.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement page, entry and plugin**

Create page/entry, register page in `vite.config.ts` (`pages` map, website only), implement `siteNotes` plugin calling the shared renderer; remove reliance on `patchNotesHtml` template anchors.

- [ ] **Step 4: Run checks**

Run: `npx vitest run tests/siteNotes.test.ts && npx tsc`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add patch-notes/index.html src/landing/notes.ts vite.config.ts tests/siteNotes.test.ts tools/browser/lib/changelog.mjs
git commit -m "feat(site): build patch notes page through Vite"
```

---

### Task 4: Leaderboard Vite page (port of the live plain leaderboard)

**Files:**
- Create: `leaderboards/index.html` (rewritten), `src/landing/leaderboard.ts` (port of `src/site/leaderboard.ts` + `src/site/boards.ts` helpers + page shell needs), `src/landing/leaderboard.css` (or section in `site.css`)
- Modify: `vite.config.ts` (item-words plugin), `src/site/boards.ts`/`src/site/leaderboard.ts` untouched as upstream source (port copies what is needed; no import from `src/site/*` into site pages so tests/siteBundle legacy stays)
- Test: `tests/siteLeaderboard.test.ts` (pure helpers + page HTML ids), existing leaderboard tests untouched

**Interfaces:**
- Consumes: `src/leaderboard/api.ts` types, `src/leaderboard/rules.ts` (`CLASSES`, `MERC_SLOTS`, `SKILL_MOD_NAMES`, `LbClass`), `src/leaderboard/forge.ts`/`pack.ts`, `tools/site/words.ts` `itemWords` + `tools/wiki/load.ts` `withModules`, `tools/site/words.ts` type `ItemWords`, `CLASS_NAMES`/`get`/`HC_PREFIX`/`runTime`/`tierShield`/`Both` from `src/site/boards.ts` (port helpers into `src/landing/leaderboard.ts` or a local `src/landing/lbPlain.ts`; do not import `src/site/leaderboard.ts` from Vite).
- Produces: page `leaderboards/index.html` with chrome markers + `<div id="boards" data-words="...">` (or equivalent anchor the port uses); Vite plugin emits `assets/item-words-<hash>.json` from `withModules(itemWords)` and injects its path; all API calls use `` `${window.__d2ApiBase || location.origin}/v1/lb` ``; features: Softcore/Hardcore, Ladder, tiers, top-20 use, hall of the fallen, find player, player card, run sheet text paper doll with item words, `#run=`/`#player=`/`?mode=&view=&class=&tier=` state, text-only (no D2 art), player text via `textContent`.

- [ ] **Step 1: Write failing test**

`tests/siteLeaderboard.test.ts`: pure helpers from the port (tier label/shield text, run formatting, API URL builder using `__d2ApiBase`), DOM id contract asserted from `leaderboards/index.html` (`modes`, `tabs`, `tiers`, `find`, `found`), and item-words plugin output path regex `assets/item-words-[0-9a-f]{8}.json`.

- [ ] **Step 2: Run fail**

Run: `npx vitest run tests/siteLeaderboard.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement port and page**

Port `src/site/leaderboard.ts` (render/interaction logic) into `src/landing/leaderboard.ts` with new class names, `leaderboards/index.html` head marker + script; add item-words plugin in `vite.config.ts`; style via `site.css`.

- [ ] **Step 4: Run checks**

Run: `npx vitest run tests/siteLeaderboard.test.ts && npx tsc`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add leaderboards/index.html src/landing/leaderboard.ts src/landing/leaderboard.css vite.config.ts tests/siteLeaderboard.test.ts src/landing/site.css
git commit -m "feat(site): port plain leaderboard to the Vite site"
```

---

### Task 5: Claim Vite page

**Files:**
- Create: `claim/index.html` (moved from `tools/browser/site/claim/index.html`, restyled shell), `src/landing/claim.ts`, `src/landing/claim.css`
- Modify: `vite.config.ts` (claim entry + raw `/shim/claim.js` script injection for the page)
- Test: `tests/claimPage.test.ts`; `tools/browser/test/claim.test.mjs` stays

**Interfaces:**
- Consumes: `/shim/claim.js`, `/shim/site-auth.js` (injected by build-web in Task 6), DOM ids `#claim-flow`, `#d2s-site-auth`, `#claim-challenge-box`, `#claim-nonce-code`, `#claim-step-status`, etc. from the moved page.
- Produces: `claim/index.html` with new chrome markers, `<div id="claim-flow">`, CSS in `src/landing/claim.css`, script importing `startSite` (or chrome's site script); Vite plugin injects `<script type="module" src="/shim/claim.js"></script>` post-HTML-transform without bundling.

- [ ] **Step 1: Write failing test**

`tests/claimPage.test.ts`: reads `claim/index.html` and asserts `#claim-flow`, chrome bar markers, no inline `<style>` block, and lists required claim ids; asserts page references `src/landing/claim.ts`.

- [ ] **Step 2: Run fail**

Run: `npx vitest run tests/claimPage.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement**

Move page markup from the vendored claim page into `claim/index.html` with chrome markers; move inline `<style>` rules into `src/landing/claim.css` restyled to slate tokens; `src/landing/claim.ts` starts site chrome (`startSite`) and styles; add Vite entry + shim script plugin.

- [ ] **Step 4: Run checks**

Run: `npx vitest run tests/claimPage.test.ts && node --test tools/browser/test/claim.test.mjs && npx tsc`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add claim/index.html src/landing/claim.ts src/landing/claim.css vite.config.ts tests/claimPage.test.ts
git commit -m "feat(site): claim page as a Vite entry"
```

---

### Task 6: Wiki/docs restyle, `build-web.mjs` route-C cleanup, delete vendored site

**Files:**
- Modify: `src/wiki/wiki.css` (map remaining hard-coded brown/gold to slate tokens; check `src/wiki/render.ts` inline styles), `faq/index.html`, `privacy/index.html`, `legal/index.html` (only markers/theme-color/`site:seo` if needed), `tools/browser/lib/build-web.mjs`, `tools/browser/lib/routes.mjs`, `tools/browser/serve.mjs`, `tools/browser/lib/transform.mjs`, `README.md`/`tools/browser/README.md`
- Delete: `tools/browser/site/` (whole tree), `tools/browser/site/download/latest.yml` (with it); remove `stampLatestYml`/`toLatestYmlVersion` and their tests; remove `patchNotesHtml`/`transformSiteAsset`/`replaceKofiLinks`/`replaceKofiAssetLinks` and their exports/tests
- Modify tests: `tools/browser/test/build-web.test.mjs`, `transform.test.mjs`, `routes.test.mjs`, `changelog.test.mjs` (if helpers moved), `tests/plainSite.test.ts`/`tests/siteBundle.test.ts` only if imports changed (legacy stays)

**Interfaces:**
- Consumes: Vite output as `input` with site pages already built (`index.html`, `leaderboards/index.html`, `patch-notes/index.html`, `claim/index.html`, `faq/`, `privacy/`, `legal/`, `wiki/**/index.html`, `play/`, `setup/`).
- Produces: `build-web.mjs` without `siteDir`/site copy/composeDocPage/SITE_DOCS/transformSiteAsset/replaceKofi*/patchNotesHtml/stampLatestYml; after copying input and game transforms it injects runtime config (`injectRuntimeConfig`) + `<script type="module" src="/shim/site-auth.js"></script>` before `</head>` on every site page (path list: `index.html`, `leaderboards/index.html`, `patch-notes/index.html`, `claim/index.html`, `faq/index.html`, `privacy/index.html`, `legal/index.html`, `wiki/**/index.html`, `setup.html`, `setup/index.html`), keeps `injectRootSyncForward` on `index.html`; no Ko-fi pass; `routes.mjs` resolves `/claim`, `/assets`, site pages from `webDir`; `serve.mjs` drops `siteDir`. `vite.config.ts` `pages` gains `claim` and `patch-notes`; site pages excluded nowhere (no desktop build).

- [ ] **Step 1: Update the failure tests first**

`tools/browser/test/build-web.test.mjs`: rewrite the site-page test to a Vite-like fixture (no `fx.site`; site pages inside `fx.web`, e.g. `index.html`, `leaderboards/index.html`, `patch-notes/index.html`, `claim/index.html`, `faq/index.html`, `wiki/index.html`) and assert: site HTML preserved verbatim except runtime config + site-auth script before `</head>`, `?sync` forward script on `index.html`, no `siteDir` option, no latest.yml copy, no transform rewrite of `assets/home-*.js`; update `transform.test.mjs`/`routes.test.mjs` for removed functions and `/claim` served from `webDir`.

- [ ] **Step 2: Run them to verify they fail**

Run: `node --test tools/browser/test/build-web.test.mjs tools/browser/test/routes.test.mjs tools/browser/test/transform.test.mjs`
Expected: FAIL.

- [ ] **Step 3: Rewrite build-web and routing**

Implement the Interfaces above; delete the vendored tree; simplify `transform.mjs`; update `vite.config.ts` page list (site pages unconditional), `deploy.sh`/`_redirects` only if a path changed (no change expected); restyle wiki.css and doc pages.

- [ ] **Step 4: Run checks**

Run: `npx tsc && npx vitest run tests/landing.test.ts tests/seo.test.ts tests/notices.test.ts tests/siteNotes.test.ts tests/siteLeaderboard.test.ts tests/claimPage.test.ts tests/plainSite.test.ts && node --test tools/browser/test/*.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -A tools/browser src/wiki src/landing faq privacy legal vite.config.ts tests tools/browser/test tools/browser/README.md README.md
git commit -m "feat(site): build the whole site through Vite and drop the vendored site tree"
```

---

### Task 7: Living docs and final verification

**Files:**
- Modify: `LEGAL.md` (fonts paragraph), `docs/reference/code-map.md`, `docs/reference/provenance.md` (if affected), `tools/browser/README.md`, `docs/cloud.md`, `deploy/site.md` only if `docs:affected` lists it, plus whatever `npm run docs:affected` reports.

**Interfaces:**
- Consumes: Tasks 1–6.

- [ ] **Step 1: Update docs**

Document new site entries/files (`src/landing/home.ts`, `leaderboard.ts`, `notes.ts`, `claim.ts`, `fonts/*`, vite plugins), removed vendored tree/build-web behavior, new fonts in LEGAL.md, no `/download/latest.yml`, no Ko-fi, no Electron references in living docs. Run `node tools/docs.ts check && npm run docs:affected` and update listed living docs.

- [ ] **Step 2: Production dry build**

Run: `npx vite build --outDir work/dist/web` then `node tools/browser/lib/build-web.mjs --from-source --input work/dist/web --api-base https://d2s-api.smurfiez.com --build "$(node -e "console.log(require('./replay.lock.json').build)")"` (requires `work/dist/extract-worker.cjs`/`work/dist/setup` from `node tools/browser/lib/build-setup-assets.mjs` and `../d2-replay/dist/browser-worker.js`).
Expected: build succeeds; `work/build/web/index.html` has the new landing, runtime config + `/shim/site-auth.js` before `</head>`; `setup.html`/`setup/index.html` have config + auth; `leaderboards/index.html`, `patch-notes/index.html`, `claim/index.html`, `faq/`, `privacy/`, `legal/`, `wiki/` exist with `assets/site-*.css`; no `download/latest.yml`; no `/cdn-cgi/`.

- [ ] **Step 3: Full checks**

Run: `npx tsc && npx tsc -p online && npx tsc -p online/test`; `npx vitest run --maxWorkers 2`; `node --test tools/browser/test/*.test.mjs tools/electrobun/test/*.test.mjs tools/leaderboard/test/*.test.mjs reddit/test/*.test.mjs`; `node tools/docs.ts check`.
Expected: PASS. Report any skipped prerequisite honestly.

- [ ] **Step 4: Commit**

```bash
git add -A LEGAL.md docs tools/browser/README.md
git commit -m "docs: update living docs for the new Vite-built site layout"
```
