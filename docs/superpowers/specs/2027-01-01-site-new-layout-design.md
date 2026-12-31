# New site layout (d2survivors.lol), funneled through Vite

*2027-01-01 — approved in conversation: whole site, same look rebuilt in our own code, build route C.*

## Intent and why

The owner likes the new layout of the upstream site at https://d2survivors.lol/ and wants our
site (https://d2s.smurfiez.com/) to adopt it.

What our site does today:

- `/`, `/leaderboards/`, `/patch-notes/` and `/claim/` are served from the vendored
  `tools/browser/site/` tree — upstream's old gate-and-embers plain site, compiled bundles that
  still carry Horchata Studio's all-rights-reserved banner, hand-edited for the fork (Play link,
  GitHub releases, Reddit, Claim).
- `/wiki/`, `/faq/`, `/privacy/` and `/legal/` come out of the Vite build with a second, different
  chrome (`src/landing/chrome.ts`: logo mark, Play button, brown-gold Metamorphous/EB Garamond).
- `build-web.mjs` overwrites the Vite FAQ/privacy/legal pages with upstream's cleaned archived
  docs composed into the wiki shell, so the live `/legal/` names the upstream author
  (Francisco Martínez, Spain) instead of Smurfiez; the fork's own `legal/index.html` is never
  served.

Route C (below) removes the overlay, makes our own Vite pages the only site source, and rebuilds
the whole site in the new layout in our own code.

## What the new layout is (reference, not copied)

The new d2survivors.lol is a slate "night" theme, image-free (inline SVG + CSS only), with:

- **Palette** (values used as design tokens, not copyrightable): night `#11151b`, stone `#191f27`,
  stone-hi `#232b35`, edge `#3a4551`, lead `#07090d`, bone `#ece8dc`, text `#cfd2d0`,
  dim `#9aa5ae`, tallow `#f2d596`, tallow-hi `#fff0cb`, blood `#e2604f`; class colours:
  amazon `#f0a64b`, assassin `#c09af5`, barbarian `#f07a5e`, druid `#9fcb6a`,
  necromancer `#77d2bd`, paladin `#efdfa6`, sorceress `#7db4f7`, warlock `#ec7492`.
- **Type**: Inknut Antiqua 600 (titles), Alegreya Sans 400/700 (text), Almendra 700 (accents) —
  all SIL OFL 1.1.
- **Structure**: sticky top bar (home · nav · language); hero with title, lead, download actions
  and a masonry-arch window illustration; full-width bands with a centred max-width column:
  "How a run goes" (text, three lancet level-up cards, five-act 6-minute timeline with a boss
  key), "Eight classes" (4-column grid of lancet-icon class cards linking the wiki), "The
  deepest clears" (live from the boards' `/tiers`), "What you need / Discord / …" 3-column band;
  compact footer.

Elements we omit because they are upstream-specific: the Skullfire promo plaque, the
online-closing floor notice, Ko-fi, and every byte of their CSS/JS/HTML/SVG.

## Goals

- The whole public site (landing, wiki, FAQ, privacy, legal, leaderboards, patch notes, claim)
  shares one new bar, footer, palette, typography and layout language, built from our source.
- Fork content is adapted: **Play in the browser** is the primary action with desktop downloads
  beside it (GitHub Releases via `src/landing/downloads.ts`), Discord + Reddit (no Ko-fi), the
  live plain-text leaderboard's features and API, and the fork's own legal/privacy/FAQ content.
- Site pages stay image-free and game-art-free (inline original SVG + CSS), EN + KO on every line.
- `build-web.mjs` stops knowing about site pages: it assembles the game build and injects
  runtime config. `tools/browser/site/` (and its proprietary-banner bundles) is deleted.
- `tools/browser/deploy/pages/deploy.sh` keeps its pipeline unchanged:
  `vite build --outDir work/dist/web` → `build-web.mjs --from-source` → `wrangler pages deploy`.

## Non-goals

- No visual change to the game (`/play/`). The setup page (`/play/setup.html`) keeps its
  brown-gold body look (`src/landing/setup-look.css` pins its own variables); only its shared
  site bar/footer switch to the new chrome. There is no desktop-build variant of the chrome:
  the fork's one desktop app is the Electrobun shell (`tools/electrobun/`), which loads the
  deployed site; the companion design `2027-01-01-desktop-app-cleanup-design.md` removes the
  old upstream desktop build.

  Assumption: `docs/superpowers/specs/2027-01-01-desktop-app-cleanup-design.md` lands first;
  this design is written on its moved paths (`src/setup/`, `tools/extract/`,
  `work/dist/setup/`, no `/download/latest.yml`).
- The legacy upstream VPS plain-site toolchain (`src/site/`, `tools/site/`, `deploy/site.sh`,
  `tests/plainSite.test.ts`, `tests/siteBundle.test.ts`) is not the fork's live site and stays
  untouched.
- Old HOR-2716 Vite leaderboard modules (`src/landing/leaderboards.ts`, `src/landing/lb*.ts`,
  `src/landing/leaderboards.css`) stay in the repo: `src/wiki/items.ts` imports `lbHero.ts` and
  `lbShape.ts` for wiki item pictures, and several test files cover them. Cleanup is a follow-up.
- No Ko-fi, no ads or trackers, no screenshots or Diablo II art on site pages.
- No deploy, no release, no changelog entry (operator does deploys).

## Constraints

- `AGENTS.md` hard rules: no Blizzard files or secrets; player text via `textContent`; docs updated
  in the same commit (`npm run docs:affected`, `docs/reference/code-map.md`); EN + KO for player
  text; site code carries the Community Licence notice via the Vite provenance plugin.
- Never copy upstream files: layout/structure/palette/typefaces are reimplemented with our own
  HTML, CSS, JS and original SVG drawings.
- `tests/notices.test.ts` requires `chrome.ts`'s footer to draw the exact
  `<p class="site-legal" data-t="legal1|2|3">` lines and the legal page's Blizzard notices stay as
  they are. `tests/seo.test.ts` requires the landing's title/description and JSON-LD (free,
  unofficial, Diablo II, survivors, in the browser) and the sitemap/robots/llms files.
- Site JS reads `window.__d2ApiBase` (set per deploy by `build-web.mjs` before `</head>`); no
  stock upstream origin or hostname sniffing.
- Claim page keeps its DOM ids and scripts (`/shim/site-auth.js`, `/shim/claim.js`,
  `#d2s-site-auth` nav link) that `tools/browser/test/claim.test.mjs` and `site-auth.test.mjs`
  depend on. The shared bar carries `#d2s-site-auth` on every page; `site-auth.js` is present on
  every site page.
- Fonts: new OFL woff2 files and their licence texts live in the repo; no font fetched from a CDN.
- `/claim` responses keep `Cache-Control: no-store` (`tools/browser/deploy/pages/_headers`).

## Approaches considered (picked in conversation)

- **Scope**: landing only vs whole site → **whole site**.
- **Look**: match the new look (palette, fonts, layout) vs layout only in the old brown-gold
  theme → **same look, our code**.
- **Build route**:
  - A — one layout source in `src/site/` regenerating a static `tools/browser/site/` tree:
    rejected; keeps two chromes and the overlay.
  - B — hand-edit `tools/browser/site/` + `chrome.ts`: rejected; leaderboard/patch-notes bundles
    still need source work and the chromes diverge.
  - **C — funnel everything through Vite** (picked): rewrite the Vite site entries and chrome
    for the new layout, delete the vendored overlay, simplify `build-web.mjs`. Single source;
    the fork's Vite FAQ/privacy/legal finally go live; build-web and its tests shrink. Trade-off:
    touches `vite.config.ts`, `build-web.mjs`, `routes.mjs` and their tests.

## Design

### Pages (Vite inputs) and their sources

| Route | Entry | Script/CSS |
|---|---|---|
| `/` | `index.html` (rewritten) | `src/landing/home.ts` (+ shared `site.css`) |
| `/leaderboards/` | `leaderboards/index.html` (rewritten) | `src/landing/leaderboard.ts` — port of the live plain leaderboard (`src/site/leaderboard.ts` + `boards.ts` + its page shell), restyled |
| `/patch-notes/` | `patch-notes/index.html` (new) | `src/landing/notes.ts` (language only); release list rendered at Vite build time by a site plugin from `public/changelog.json` + `src/game/lang/ko.json` |
| `/claim/` | `claim/index.html` (new, moved from `tools/browser/site/claim/`) | `src/landing/claim.ts` + `claim.css`; keeps `/shim/claim.js` + `/shim/site-auth.js` and every id/flow |
| `/faq/` | `faq/index.html` (existing, goes live) | `src/landing/doc.ts` |
| `/privacy/`, `/legal/` | `privacy/index.html`, `legal/index.html` (existing, go live) | `src/landing/doc.ts` |
| `/wiki/**` | `src/wiki/build.ts` pages (unchanged) | restyled via shared chrome + tokens |

- Site entries are excluded from the desktop build as today (`D2_DESKTOP=1`).
- The old landing (`src/landing/landing.ts`, `landing.css`) is deleted/rewritten into
  `home.ts` + shared `site.css`. The old `index.html` deep-link forward script (`?sync` /
  query params → `/play/`) and `<!--site:*-->` markers stay.
- `leaderboards/index.html` no longer imports `src/landing/leaderboards.ts` (kept for wiki + tests).
  The ported leaderboard keeps parity with the live plain page: Ladder, tiers, top-20 use, hall of
  the fallen, find player, player/run sheet (text paper doll, item words), Softcore/Hardcore
  views and `#run=` / `#player=` hashes; API calls use `` `${window.__d2ApiBase || location.origin}/v1/lb` ``
  via the existing `src/leaderboard/api.ts` types/boards helpers. The item-words table is generated
  at Vite build time by a plugin calling `tools/site/words.ts` (`itemWords` + `withModules`) into
  `assets/item-words-<hash>.json`, and the page carries `data-words` like today's page.
- Patch notes rendering reuses `renderNoteListHtml` from `tools/browser/lib/changelog.mjs`
  (or the same implementation moved to TS and imported by both) so wording tests in
  `tools/browser/test/changelog.test.mjs` keep passing. `patchNotesHtml` and the template anchor
  check in `build-web.mjs` are removed.
- Patch notes nav link drops the `?v=2` query (no cached legacy page exists on Pages after the
  switch; keep if harmless).

### Shared chrome, theme, fonts

- `src/landing/chrome.ts`: `bar()` and `footer()` rewritten to the new markup: home wordmark; nav
  Play · Wiki · Leaderboard · Patch notes · Download (`#download`) · Discord · Reddit · Sign in
  (`id="d2s-site-auth"`, `href="/claim/"`) + EN/한국어 toggle; every bar link is written relative
  to the page (`${up}…`) so the same bar works from the landing, the docs, the wiki and the setup
  page; footer keeps its links (Play,
  Ladder, FAQ, Wiki, Set up your files, Privacy, Legal, Discord, Reddit, GitHub, LICENSE, email),
  credits, and the three `site-legal` lines with their existing `data-t` keys unchanged. No Ko-fi.
- `src/landing/site.css`: new tokens (`:root` palette, class colours, spacing scale), new
  `@font-face` rules (Inknut Antiqua 600, Alegreya Sans 400/700, Almendra 700), sticky bar,
  hero, hero window, bands/`home-h`/`band-lead`, cards figure, acts timeline, classes grid with
  lancet cards, deepest-clears band, 3-column band, compact footer, and restyled `.doc-page`,
  leaderboard, notes and claim components. `data-in` / `data-t` language rules preserved.
- `src/landing/siteText.ts`: new strings the bar/nav/keyboard menu need (`navNotes`, `navClaim`
  / Sign in, etc.), EN + KO; `site.ts` behavior (language switch, `d2s:lang`, no-context-menu,
  Korean fonts, mobile menu) preserved; mobile nav adapted to the new bar.
- Wiki: `src/wiki/wiki.css` and rendered wiki pieces already use variables (`--edge`, `--dim`,
  `--gold*` etc.); map remaining hard-coded brown/gold values onto the new tokens so wiki pages
  match the slate theme. `src/wiki/items.ts` item art paths stay.
- Landing content (all EN + KO, `data-in`/`data-t`):
  - Hero: title "D2 Survivors"; lead (browser or desktop, from your own D2/D2R files); primary
    button **Play in the browser** → `/play/`; desktop button OS-aware (`downloads.ts`:
    `desktopOs`, `DOWNLOADS`, `OS_NAMES`, `BETA`, `otherOses`) → GitHub Releases latest assets,
    with macOS (Intel) link (`macos-x64-D2Survivors.dmg`) and "All releases"; own-files note.
  - "How a run goes" band: five acts × 6 min, boss each act, level-up draws three cards,
    chests/evolve, Nightmare/Hell/Terror, heroes/gear/gold persist; three-card figure and
    Act I–V timeline with boss key.
  - "Eight classes" band: Amazon, Assassin, Barbarian, Druid, Necromancer, Paladin, Sorceress,
    Warlock; cards link `wiki/skills/<class>/` (all eight pages exist); one tagline each.
  - "The deepest clears" band: live from `/tiers` via `window.__d2ApiBase`, same response shaping
    as `src/site/home.ts` (deepest Softcore tier + deepest hero per class, up to five); hidden
    quietly when the server does not answer.
  - "What you need" (own files; link to wiki getting-started), Discord card, Reddit card.
  - Hero-window, card, and class-emblem SVGs are original drawings by us (lancet-shaped emblem
    frame shared); light-up animation respects `prefers-reduced-motion`.
- Fonts: woff2 latin subsets for the three families plus their OFL 1.1 licence texts vendored
  under `src/landing/fonts/` (from Google Fonts / Fontsource packages, not from the upstream
  site). Update `LEGAL.md`'s open-fonts paragraph (Metamorphous and EB Garamond stay for setup
  and old pages) and mention the new licences.

### `build-web.mjs` (route C)

- Remove `siteDir` (default, option, validation, doc comment) and everything that copies or
  composes the vendored tree: root `index.html` overwrite, `leaderboards`/`patch-notes`/`claim`
  copy, `assets` copy, `composeDocPage`, `SITE_DOCS`.
- Retire `/download/latest.yml`: its only source is the vendored site tree being deleted, and
  the old desktop updater that read it is removed under the companion cleanup design. Electrobun
  ships through GitHub Releases; legacy `/download/*` redirects keep pointing there.
  `stampLatestYml`/`toLatestYmlVersion` and their tests go with it.
- Remove site-page transforms no longer needed: `transformSiteAsset` call/loop (Vite bundles read
  `window.__d2ApiBase` directly), `replaceKofiLinks` / `replaceKofiAssetLinks` once output is
  verified Ko-fi-free (the fork's wiki render has none), `patchNotesHtml` usage,
  `stampLatestYml`; keep `validateChangelog` only where still needed (or let the site plugin own
  it).
- Site runtime injection over the Vite output tree: insert the runtime config tag before
  `</head>` and `<script type="module" src="/shim/site-auth.js"></script>` into every site page
  (`index.html`, `leaderboards/`, `patch-notes/`, `claim/`, `faq/`, `privacy/`, `legal/`,
  `wiki/**/index.html`, and the built setup page — every page whose bar carries
  `#d2s-site-auth`), keeping `injectRootSyncForward` for `index.html`. The setup page is built
  from `src/setup/` (moved under the companion cleanup design) into
  `work/dist/setup/`; its COOP/COEP headers must not block the auth fetch: verify one signed-in
  and one signed-out load of the built setup page; if the API call is blocked under its headers,
  hide the auth link on setup instead. `play/index.html` and `shim/*` keep their existing paths.
- Delete `tools/browser/site/` from the repo.
- `tools/browser/lib/routes.mjs` + `serve.mjs`: drop `siteDir`; `/claim` and site assets resolve
  from `webDir` (Vite output). Dev harness serves the built `work/dist/web`.
- `vite.config.ts`: add `patch-notes` and `claim` to the `pages` map; add site plugins for
  patch-notes rendering, item-words asset, and injecting `/shim/*.js` script tags as external
  raw tags (so Vite does not try to resolve them). Provenance banner stays as is.

### Tests and docs

- Update: `tests/landing.test.ts` (new home: forward script, every `data-t`/`data-in` line has
  EN+KO, no trackers), `tests/notices.test.ts` (footer lines still drawn by `siteChrome`),
  `tests/seo.test.ts` (landing terms/JSON-LD), `tools/browser/test/build-web.test.mjs` (fixture
  without `siteDir`, site pages in the Vite input tree; runtime config + auth script injection;
  no copy/overwrite), `tools/browser/test/transform.test.mjs` (removed transforms),
  `tools/browser/test/routes.test.mjs` (`/claim` from `webDir`), `claim.test.mjs` if it reads
  page HTML.
- New tests: patch-notes HTML from changelog + ko map; item-words asset output; home
  deepest-clears shaping helper; leaderboard page pure helpers (from the port); claim page ids.
- Docs: `tools/browser/README.md` (site assembly, dev harness), `docs/reference/code-map.md`
  (new/removed files), `LEGAL.md` (fonts), `deploy/site.md` only if `docs:affected` lists it,
  plus anything `npm run docs:affected` reports. This spec is the design record.
- Verification: `npx tsc`, `npx tsc -p desktop`, `npx tsc -p online`, `npx tsc -p online/test`;
  focused vitest then the full suite; `node --test tools/browser/test/*.test.mjs`; a local
  production build (`npx vite build --outDir work/dist/web` +
  `node tools/browser/lib/build-web.mjs --from-source --input work/dist/web --api-base https://d2s-api.smurfiez.com --build <replay.lock build> --verify-lock`)
  with output HTML/asset inspection (and a local preview look if feasible). No deploy.

## What is left to the builder

Exact CSS sizes/spacing/responsive breakpoints, the SVG drawings and class emblem designs, Korean
translations of new lines, file-by-file edits and test details, and keeping the setup page look
intact after the shared `site.css` token change.
