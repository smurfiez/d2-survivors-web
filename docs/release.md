# Releasing D2 Survivors

How work gets from a ticket to players (HOR-512). The aim is to move fast while every build players get stays stable. This page grew with the project, so parts of it are the record of one release. [Make a release](start-here/make-a-release.md) is the short version to follow first. "The user" and "the owner" are the first operator.

<!-- covers:
  tools/wiki/ask.ts
  tools/wiki/stale.ts
  tools/wiki/stamp.ts
  deploy/deploy.sh
  deploy/downloads.sh
  deploy/feeds.ts
  deploy/release-remote.sh
  deploy/rollback.sh
  deploy/migrate-releases.sh
  deploy/update-site.sh
  deploy/takedown.sh
  deploy/announce.ts
  deploy/Caddyfile.d2survivors
  tools/changelog.ts
  tools/build-id.ts
  tools/smoke.ts
  tools/smoke-journey.ts
  tools/smoke-saves.ts
  tools/replay/modesGate.ts
  tools/skill-chart/chart.ts
  tools/harness/pacing-check.ts
  tools/harness/targets.ts
  tools/harness/check.ts
  tools/harness/checkRows.ts
  tools/harness/heroes/**
  public/site.json
  public/robots.txt
  src/game/site.ts
  src/game/online/opening.ts
  src/game/previewStorage.ts
  src/landing/seo.ts
  index.html
  vite.config.ts
-->

## The two tracks

- **main is the live game.** It only takes work that is ready for players:
  - fixes and polish that passed their targeted check;
  - batches from an integration branch that passed their checks, the pre-release review and the user's playtest.

  Whatever is on main can be released at any time.
- **Integration branches carry big gameplay work.** `batch/next` gathers each release's tickets; a big gameplay change can get its own until it's ready.
  - The batch's tickets merge into the branch, not into main, so the work moves fast without touching the live game.
  - Each ticket passes its targeted check on the way in.
  - The batch reaches main in one merge, once it has passed the checks, the pre-release review and the user's playtest of its preview (or the user's go without one).

## The gates

| Gate | What runs | When |
| --- | --- | --- |
| **Checks** | `npx tsc`, `npx tsc -p desktop`, `npx vitest run`, `npx vite build`, then `rm -rf dist` | Before every commit, and again after a merge. |
| **Targeted check** | The arms the ticket names, at 2 runs a class, against the branch it merges into, left untouched. Run as `npm run balance:pacing -- --arms fresh,gearless --runs 2`. | Every ticket that touches pacing or balance. The ticket says which arms it touches, e.g. fresh Normal, gearless, continued, the fresh hard starts or the returning player (`tools/harness/targets.ts` ARMS and [The returning player](#the-returning-player) below), or the career's (`--arms career,still-hell`). `--quick` is for iterating only and never counts as the check. A mercenary's ticket plays the AFK arms with `--merc rogue` too, or his type and picks, `--merc desert:jab,holyFreeze` (HOR-1680, HOR-1683, [mercenaries.md](reference/mercenaries.md#measuring-him)). |
| **Smoke gate** | `node tools/smoke.ts --dist dist`. It plays the built site, the very files that ship: the player journey through the camp from returning players' saves, then every class, in the desktop layout (see below). | Every deploy and every preview. `deploy/deploy.sh` runs it and refuses to deploy if it fails. |
| **Modes gate** | `node tools/replay/modesGate.ts staging` (or `candidate`), [below](#the-server-and-the-apps-go-live-together-1-dec) rule 2: one run of each mode on the held server running the release's build, loot on, each accepted and its loot kept. | Every release that changes the online server, before online opens. No person plays the modes. |
| **Balance check** | `npm run balance:check` (HOR-2673, below): every class from the same fixed heroes on fixed seeds, in Node, and every build in the arena, each set against the live build's numbers. FAIL only on what's broken; what moved is listed. About 7 minutes on the Mac. | Before every release, on the batch. After the deploy, its numbers become the baseline. |
| **Playtest** | The user plays the batch's preview at `d2survivors.example/next/`. | Once per batch, before the batch goes to main. |

Agents decide within the bands. A ticket's target bands are its spec: tune to them and finish. Bring back only design choices that are the user's to make, or anything that reverses a user decision. Don't stop to ask about tuning. The matrix and the pacing check play in Node by default (HOR-515), so they take no browser slot: run as many workers as the machine has cores. Only `--browser`, the parity check's Chrome half and the smoke gate need a headless browser, two at a time on a laptop at most.

## The balance check

What a release needs to know about balance, in minutes (HOR-2673). It replaced the balance gate (HOR-2215) on 29 Oct, which replayed careers from Normal and the merge base's side for 40 minutes to an hour, failed on live's own standing still, and whose push was too noisy to judge (the owner: "old and pointless", "waaay too long").

```sh
npm run balance:check
npm run balance:check -- --save-baseline 20261030.1 --report --out <its folder>
```

The first is for the batch, before a release. The second is for after the deploy, when the build is live.

- **Two kinds of read.** The exact ones, the arena and the guard, read each class and each build: no bot and no randomness, so every change in them is the code's. The bot's runs read what only play shows (a run that breaks, a tier's clears, standing still), over every class: the same code and seeds repeat to the bit, but a code change sends every seed down another path, and one class's few runs scatter up to ×1.6 (×3.6 standing still) between seed sets of unchanged code ([the record](balance/2026-10-29-balance-check.md)).
- **The arena** (`tests/checkArenaRun.test.ts`): every build of the archetype ladder (`tools/balance/ladder.ts` `ARCHETYPES`) at Hell and Terror 4 (a tier run), its kills and boss damage a second.
- **The guard** (`tools/balance/hero-guard.ts`): the same builds' blows to die of a stage's median normal, champion and unique monster and its worst act boss, at Hell, tier 1 and tier 20: her life, Damage Reduced, resistances and Energy Shield against the monsters' own damage. It leaves out what dodges a blow (Defense, block), regeneration and leech.
- **The heroes are fixed.** `tools/harness/heroes/` holds one hero a class as two saves: Hell's start as Nightmare's Baal kept her, and the camp after Hell's Baal, from a kiting career (`matrix.ts --career`, seed 1), each in the build the live boards' players play (`check.ts` `CHECK_BUILDS`; `heroes.json` names each): the bot's own plan for the Amazon, the Necromancer and the Sorceress, which already plays theirs, and the boards' build (`builds.ts` `boards`, HOR-4794) for the others, its evolved skills' bases maxed again beside them as players do ([the record](balance/2026-10-30-boards-heroes.md)). Every check plays the same heroes, so the code is all that differs. Their saves load as a player's do, through the game's own migration. `npm run balance:check -- --heroes [--classes warlock]` makes new ones, for a new class or a save the game no longer loads; a baseline after that is played again on them.
- **The arms** (`checkRows.ts` `CHECK_ARMS`), 7 classes, kiting with the bot, wearing what she finds, seeded and pinned:
  - `start`: a new hero's first 12 minutes of Normal, 2 seeds;
  - `hell`: Hell's Act I for 10 minutes, 2 seeds;
  - `tier1` and `tier25`: Terror tier 1, the first offer, and tier 25, where the classes part, on the same hero (her save opens that tier alone, in Act I, III or V by seed), one tier each, 2 and 3 seeds;
  - `still-hell` and `still-tier1`: standing still, 3 minutes, 4 seeds: seconds alive and the runs dead within 1:30.
- **The baseline** (`tools/harness/heroes/baseline.json`) is the same check on the live build. After a deploy, the check the batch passed is saved as the baseline with the build's id (`--save-baseline <build> --report --out <its folder>`), and committed, so nothing is replayed. `tests/balanceCheck.test.ts` fails when the baseline wasn't played on the heroes there are.
- **The verdict** (`checkRows.ts` `judge`), in `<out>/check.md` (`tools/harness/reports/check-<commit>/`), the numbers in `check.json`:
  - **FAIL** is what's broken: a run that errors or sticks twice (an errored run plays once more: the game repeats a seed to the bit, the harness's flakes don't), a class that never clears tier 1 where the baseline cleared every run, a new hero still at level 2 after 12 minutes, a build whose arena kills or boss damage fell under a quarter of the baseline's.
  - **Moved** is listed, never a FAIL. The exact reads, layer by layer: every class at once (the median class) past ±5%, a class apart from that past ±8% over its builds, a build apart from its class past ±15%, so a change to every monster reads as one line. The bot over every class: Hell's kills a minute past ±10%, tier 25's past ±12%, tier 1's minutes to clear past ±15%, tier 25's past ±8%, a new hero's level past ±20%, seconds alive standing still past ±20%, tier 25's clears by 4 of 21, the runs dead within 1:30 by 7 of 28. One class's bot reads only past what seeds never did: kills a minute ×1.6, minutes to clear ×1.8, tier 25's clears all three the other way.
  - The owner reads what moved and decides; a batch that means to move balance says so on its release issue.
- **What it doesn't answer:** class balance itself (the live boards do: `npm run balance:state`), Normal to Hell as a whole (no careers), the mercenaries and the long climbs. A ticket that moves one of them measures it with the matrix ([below](#the-measuring-tools)).
- **Cost:** about 7 minutes on the Mac at `--workers 3`, under the heavy lock; new heroes about 15 minutes, once.

### The balance gate

Retired on 29 Oct (HOR-2673). The gate (HOR-2215, from 22 Oct) played each class's career from Normal's Act I to Hell's Baal, its Terror hero's push and standing still in Hell and tier 1, on the merge base and on the batch, then gave one PASS or FAIL. Its hard rows, standing still dead within 1:30, failed on live itself from its first baselines, and its push moved ±7 tiers on the same code. Its code went with HOR-2673; its arms stay in the pacing check, below.

#### The paired batch gate

The gate's last step (HOR-1145, from 19 Oct): the batch's code on the merge base's heroes, each run set against the merge base's run of the same id, with a sign test on the pairs. The balance check keeps its idea, the same heroes and seeds on both sides, with the live build's numbers saved instead of replayed.

### The measuring tools

For a ticket's targeted check, outside the release: `matrix.ts` and the pacing check (`npm run balance:pacing`) play any arm in Node (`targets.ts` `ARMS`: fresh Normal, gearless, replay, the fresh Nightmare and Hell kits, the AFK arms, continued, the Terror tiers), the career (`--arms career`) and the arms from its heroes (`still-hell`, `still-terror`, `terror-push`), which `balance:pacing` plays with no `--arms`; `npm run balance:pacing -- --arms fresh,afk-2 --runs 2`. `node tools/harness/axis.ts` plays the career's arms by build or by gear kit. The balance gate's records: [2026-10-21](balance/2026-10-21-batch-gate.md), [2026-10-22](balance/2026-10-22-batch-gate.md) and [the new gate's baselines](balance/2026-10-22-new-gate.md).

## The returning player

Retired from the gate (HOR-2215): the career buys Charsi's ranks with her own gold, as a player does, where these arms played a fixed typical save's (`targets.ts` RETURNING_RANKS, HOR-1318: every rank at its maximum, and one to three past it on most wares; HOR-1269's ten wares and HOR-2544's three for the mercenary at their maximum).

- **The arms:** `continued-returning`, `afk-hell-returning`, `afk-nightmare-returning`, `afk-2-returning` and `afk-5-returning`. Each is the arm of the same name from the fresh arm's act-start checkpoints, with `--ranks` set to RETURNING_RANKS. They're named with `--arms`.
- **What `--ranks` gives:** the ranks go on the save before each checkpoint is restored. Resurrect and the level-up allowance count as a run that began with them: the restored hero gets every Resurrect as revives, and Charsi's rerolls, skips and banishes on top of what the checkpoint left.
- **The rows:** `afk-returning`, with the old gate's limits (dead within 3:00 from Normal's Acts II and V, within 1:30 from a continued Nightmare's and Hell's Act I), and the continued arm's rows under ids ending in `-continued-returning`.

## Cain's rewarded twins

Retired from the gate (HOR-2215): the career earns Cain's quests in play and uses every reward, so his gifts are on in every gate arm. The twins (`targets.ts` `CAIN_ARMS`, HOR-1638) played the veteran with everything as `--cain full`, a synthetic record. They stay for a ticket that moves one gift against the same heroes without it.

- **The twins:** `fresh-cain`, `afk-1-cain`, `continued-cain`, `afk-2-cain`, `afk-5-cain`, `afk-nightmare-cain`, `afk-hell-cain`, `terror-1-cain` and `terror-climb-cain`. Each is its pair's arm with `--cain full` (every gift of the 24 quests used); one from act-start checkpoints also takes `--ranks` RETURNING_RANKS.
- **The pairs** (`CAIN_PAIRS`): the returning player's arm for one from checkpoints (`continued-returning` and the AFK ones), else the arm of the same name (`fresh`, `afk-1`, `terror-1`, `terror-climb`).
- **Playing them:** each pair and twin in a fresh `--out` of its own, in this order, so the tier twins start from the heroes their pairs did:
  1. the pairs `fresh,continued,terror-1,terror-climb`;
  2. the twins `fresh-cain,afk-1-cain,terror-1-cain,terror-climb-cain`;
  3. the pairs `afk-1,continued-returning,afk-hell-returning,afk-nightmare-returning,afk-2-returning,afk-5-returning`;
  4. the twins `continued-cain,afk-hell-cain,afk-nightmare-cain,afk-2-cain,afk-5-cain`.

  Then `pacing-check.ts --report --arms <the twins> --out <twins> --twins <pairs>` sets each twin against its pair, as the gate's paired step did (`pairArm`, paired by `cain.ts` `twinKey`).
- **The rows:** `afk-cain`, the continued veteran's under ids ending in `-continued-cain`, and `climb-tier-cain`.
- **Cain's quests in every check:** the report gives each quest's completion rate by arm (the report-only engine's `quests`), the clocks of its windowed quests (`questTimes`), and One Tree's shares of Mephisto's and Hell's Baal's damage with the runs that make it (`cain.ts` `oneTreeTable`, HOR-2543), careers' included. A career's runs count, so the report-only engine has nothing to report for them: what a career earned is in its record's camps (`career.camps`: Akara's rings, Cain's rewards and the quests whose gifts it used) and its Search for Cain as played (`career.search`).

## Who does what

- **Contributors** work a change on its own branch, run the checks and its targeted check, and open a pull request ([CONTRIBUTING.md](../CONTRIBUTING.md)). They don't deploy or push tags.
- **A maintainer** merges with `git merge --no-ff`, publishes previews and prepares releases, from the release machine: the one computer with `.env.deploy`, the extraction and the signing keys.
- **The operator**, who runs the servers, says when a batch may go live and runs the live scripts from their own terminal; the scripts refuse without one. No script, CI job or AI session releases on its own, however small the fix. (18 Oct: a session fixing one Discord report released and deployed 20261018.7 by itself.)

## Changelog fragments

The main menu's NEWS page reads `public/changelog.json`.

**A ticket never edits that file.** It writes its player-facing lines to a file of its own instead, `changes/<ticket>.json`:

```json
{ "lines": [{ "kind": "new", "text": "Charsi sells circlets" }, { "kind": "fix", "text": "The automap no longer covers the belt" }] }
```

- **`kind`:** `new` for a feature (shown in gold) or `fix` for anything else.
- **The lines:** one short line per change a player can see, written to [Writing's changelog checklist](writing.md#changelog-checklist): what the player meets first, one sentence of at most 140 characters, no fragments joined by a colon. `node tools/changelog.ts check` refuses a line that breaks the checklist's mechanical rules. A change no player can see needs no fragment.
- **`balance`:** a ticket that makes heroes weaker (a nerf: less damage, a cap, a limit) adds `"balance": true` beside its lines, `{ "balance": true, "lines": [...] }` (HOR-3851). Its release becomes a balance release: Terror runs from older builds played more than 2 hours after it goes live no longer count on the leaderboard ([leaderboard.md](reference/leaderboard.md#what-makes-a-run-legit)), and open tabs and desktop apps on an older build are told so (HOR-4054: the app's waiting update says it). A buff needs none: an older build isn't stronger than it. The merge's review checks it.
- **`checks`:** a ticket whose release starts what Terror runs need to rank adds `"checks": true` (HOR-5971's checkpoints: its fragment carried it, so 20261103.1, the release that first sent them, has it in `public/changelog.json`; never set by hand). The fold copies it onto that release's entry, and the build writes the release into build.json as `checks`: a tab or a desktop app older than it says its Terror runs won't rank till it reloads or restarts ([leaderboard.md](reference/leaderboard.md#checkpoints)). It changes nothing `balance` does: no grace, no board starts over, no refusal.
- **Korean and Chinese:** each line's translations go in `src/game/lang/ko.json`, `src/game/lang/zh.json` and `src/game/lang/zh-TW.json`, like any of the game's text. `tests/koreanCoverage.test.ts`, `tests/chineseCoverage.test.ts`, `tests/traditionalCoverage.test.ts` and `node tools/changelog.ts check` fail without them.
- **Why:** each branch adds its own file, so two branches never conflict over the changelog. The old way, where a branch added a `"build": "PENDING"` entry and the merge numbered it, is gone.
  - `tests/whatsNew.test.ts` refuses any changelog.json entry without a build number.
  - A branch that still has a PENDING entry should move it into a fragment. If one is merged anyway, the release folds it in with the fragments.

**The release folds them.** `deploy/deploy.sh` runs `node tools/changelog.ts release <build> --commit` before it builds, with the number the deploy will give (`node tools/build-id.ts --next`). That command:

- folds every fragment, in ticket order, into one new top entry for the build, with the moment it was released (`at`, an ISO time) `"balance": true` if any fragment had it and `"checks": true` likewise (a build deployed again keeps its first moment);
- deletes the fragments;
- commits the result as "Release <build>: the changelog from HOR-a, HOR-b".

If a line has no Korean or a fragment is malformed, it fails and changes nothing. To fold by hand, for example before building the installers, run `node tools/changelog.ts release --next --commit`. Use `--dry-run` to preview the entry.

## The site's pages

The site's pages are built by Vite (`vite.config.ts` `pages`, HOR-730), all but the download page, which Vite copies from `public/`:

| URL | Page | Source |
| --- | --- | --- |
| `/` | The landing: what D2 Survivors is, PLAY IN THE BROWSER, the desktop app's downloads (Windows, Mac, Linux as a beta), NEWS, a few of the FAQ's questions, Discord, Ko-fi and the legal line. | `index.html`, `src/landing/` |
| `/play/` | The game. | `play/index.html`, `src/main.ts` |
| `/play/setup.html` | The own-files setup (HOR-491). | `play/setup.html`, `src/game/ownFiles/setup.ts` |
| `/faq/`, `/privacy/`, `/legal/` | The FAQ, the privacy notice and the legal notice. | `faq/index.html`, `privacy/index.html`, `legal/index.html` |
| `/leaderboards/` | The Ladder, the leaderboards (HOR-2716; named Ladder by HOR-4051): Normal, Nightmare, Hell and Terror's tiers, a run's hero opened, a player's runs (`?player=`) and the statistics' charts, from the online boards behind the site's switch (`src/landing/lbSource.ts`), else `/api/leaderboard`, which nothing serves since 19 Dec 2026. | `leaderboards/index.html`, `src/landing/leaderboards.ts` |
| `/wiki/` | The wiki (HOR-3881): a page per class, skill and passive, the Terror tiers' page and its search, written from the game's code by each build (`tools/wiki/extract.ts` into the git-ignored `wiki/`, one Vite page each). | `src/wiki/`, `tools/wiki/extract.ts` |
| `/download/` | The desktop app's download page, plain HTML (HOR-718). | `public/download/index.html` |

- **Beside them at the root:** `assets/`, `d2/`, `fonts-ko/`, `changelog.json`, `manifest.json`, `site.json`, `sw.js`, `import/`, `robots.txt`, `sitemap.xml`, `llms.txt`, the icons and the installers in `download/`. The game reaches them as `../` (`src/game/d2url.ts`, `lang/index.ts`, `frontend/whatsNew.ts`), so the same build works at `/`, at `/next/` and in the desktop app, which opens `app://game/play/index.html` and builds the game's page alone (`D2_DESKTOP=1`, `desktop/build.ts`).
- **Everyone sees the landing, returning players too** (the user, 18 Oct). Neither a save nor a choice of game files sends a browser on to `play/`.
- **Old links keep working.** The landing's first script, before anything is drawn, sends any query besides tracking ones (`utm_*`, `fbclid`, `gclid`, `msclkid`, `ref`) on to `play/` with the query and hash, so `/?class=amazon&god`, the harness's and the tools' URLs, still open the game. `?home` keeps any query on the landing.
- **The PWA:** `manifest.json`'s `start_url` is `play/`.
- **Language:** the landing reads and writes the game's own setting (`d2s:lang`), so a toggle there carries into the game. Korean uses D2R's fonts from `fonts-ko/` and the game's `ko.json` for the NEWS lines.
- **No trackers on the landing.** The game's page keeps its Umami script, fetched with CORS (`crossOrigin = 'anonymous'`; its server answers `Access-Control-Allow-Origin: *`) so an error in it reaches COPY DIAGNOSTICS with its message, not as a bare "Script error." (HOR-2470); the landing has none.
- **The landing's screenshots** are real runs. They show the game's art, so they live in `public/landing/`, which git ignores and `tests/noGameFiles.test.ts` guards. `node tools/landing-shots.ts` makes them again from a dev server of the checkout, in one muted headless Chrome, as WebP: a full shot and a 720-wide thumb each. Vite copies them into `dist/landing/`, and `deploy/deploy.sh` refuses to deploy while any shot `index.html` names is missing from `public/landing/`: a new scene (the Terror tier's, HOR-4052) is shot in the main checkout with `--only <scene>` before its first release. The build names each under its content hash (`?h=`, `vite.config.ts` `landingArt`), which Caddy keeps for good. The desktop app leaves them out. The hero has no picture (firelight, smoke and embers on a canvas, `src/landing/fire.ts`), so the first screen is a few hundred KB; the shots load as the page scrolls.
- **Ko-fi** is on (`SHOW_DONATE` in `src/landing/landing.ts`, and the header bar's Ko-fi mark): tips buy nothing in the game. The website's PLAY (the landing's PLAY IN THE BROWSER, the bar's gold PLAY) shows a short Ko-fi panel first, at most once every 7 days per browser and never within 7 days of a click on any Ko-fi link (`src/landing/kofiPanel.ts`, HOR-7852, the owner's call, 13 Nov). Both its buttons go on to the game. It never shows in the desktop app or on the game's pages under `play/`. The desktop app has its own ask instead, a D2 popup on the main menu's PLAY ONLINE (`src/game/frontend/kofiAsk.ts`, HOR-8775): never on the first press, then at most once every 3 days and 30 days after a press on KO-FI; DISMISS and KO-FI both go on to PLAY ONLINE, KO-FI opening Ko-fi in the system's browser.
- **The leaderboards (HOR-2716):** `leaderboards/` reads the online boards when the site's switch says so (`src/landing/lbSource.ts`), else `/api/leaderboard` from the site's root, which nothing serves since the old service retired (19 Dec 2026, `deploy/leaderboard.md`). Its state is its query (`?board=tier-12&class=paladin&run=<id>`, `?player=<id>`; an old link's `flagged=` is read and does nothing, HOR-2866), so a board, a run or a player can be linked; Caddy serves only the one page. Without the service it draws its tabs and says the leaderboard can't be reached. Under the tabs a row of chips filters the board by class, All first, each class with its colour (HOR-3520, `leaderboards.ts` `drawFilters`; a dropdown before, which players read as no filter at all). A run opened is laid out as D2 lays out a character (`src/landing/lbHero.ts`): her gear on the inventory's paper doll, each slot its item's inventory picture with D2's item box on hover or tap, and under it her Charms window (HOR-1367, `lbHero.ts` `CHARM_FRAME`: the inventory's grid art cut to 5×3, each charm on its cells), her numbers on the character screen's boxes, her skills on the class's three tree pages (`src/landing/lbTrees.ts`, the game's own slots), her passives beside them; her mercenary under her (HOR-2716), on D2's hireling panel (`lbHero.ts` `NPC`, `hirelings.json`'s panel, slots and his type's portrait): his slots with their pictures and boxes, his rows, his two picks with their icons, his life, and beside it his type, picks and Charsi's wares for him, rounded as her box writes them (`wareText.ts` `shortNumber`, HOR-4801: the record keeps them unrounded). Its item boxes are the game's own, worded from each item's data by the game's code (`src/game/itemBoxLines.ts`), a chunk of its own the page loads with the hosted `itemstats.json` only as a run opens (`leaderboards.ts` `loadBoxes`); without them each box names its item. The art is the site's hosted `d2/` (the build writes its folders' hashes into this page as into the game's); while the switch has the hosted files off, and the player plays with no files of her own, the page asks `d2/` for nothing and draws the same boxes in plain stone, each item by its name in its colour. The statistics open on plain headline facts (the highest Terror tier with who, the most played class, the most worn unique), each class's most held build in a few words, then one chart a question (how far up Terror each class gets, what players play, which skills each class takes, which uniques are worn most, which mercenary each class hires, which skill modifiers are rarely picked or behind: HOR-3048), its answer written under its title from the data, its values on its bars, readable without a hover. Its charts are inline SVG drawn at their box's width (`src/landing/lbCharts.ts`), no library; in Korean the game's own words on a run (skills, items, stat rows) come from the game's `ko.json`, loaded only then. It's called the Ladder (래더, HOR-4051): its title, its heading, the header bar (between the wiki and the FAQ), the footer (first) and the camp's book all say so, and its description says leaderboards once, for search. Hardcore's tab of heroes by level is By level (레벨순), not Ladder. Its address stays `leaderboards/`.
- **The site's other pages:** `faq/`, `privacy/`, `legal/`, `leaderboards/` and `wiki/`, and the setup at `play/setup.html`, all wear the landing's header bar and footer, which `src/landing/chrome.ts` writes into each page at build time (`<!--site:bar-->`, `<!--site:footer-->`; the FAQ's answers from `src/landing/faq.ts`, a few of them on the landing too). Their text is in both languages; `src/landing/site.ts` keeps the language, the game's own `d2s:lang`. Caddy serves them `no-cache` like the landing. The bar (HOR-4051): the mark and the name, the pages as plain words (Wiki, Ladder, FAQ, the one you're on underlined), Discord's and Ko-fi's marks with their names as tooltips, the language as one small toggle naming the other, and a single gold PLAY to `play/`.
- **Own files (HOR-491):** the setup page is `play/setup.html`, beside the game. A first plain visit to `/play/` on a desktop browser goes there before the game loads (`src/game/ownFiles/gate.ts`); the landing never does: its PLAY IN THE BROWSER leads to `/play/`, and its SET UP YOUR FILES to the setup. A player who picked their files goes from `/play/` straight into the game. The service worker keeps its script at `/sw.js` and its scope `/` (`/next/` in the preview), so it sees every `d2/` request the pages at `play/` make (`../d2/`); its import workers stay at `/import/` (`importer.ts` `siteUrl`). Caddy sends the old `/setup.html` on to `/play/setup.html`.

### Caching: Caddy and Cloudflare

- **Caddy** (`deploy/Caddyfile.d2survivors`): `/assets/*`, hashed `/d2/*` and the landing's hashed screenshots (`/landing/*?h=`) are immutable for a year; a `/d2/` URL without its hash is revalidated every time (a CDN may keep it 10 minutes). The game's page and `build.json` are `no-store` (`@play`: `/play/`, `/play/index.html`, `/build.json`, and the same under `/next/`, HOR-2079): Chrome serves a `no-cache` page from its cache without asking when it restores a tab (a discarded tab, a restored session, Back), and on 21 October a tab opened that way three hours after a hotfix still ran the build before it (HOR-2077). The other pages are `no-cache` (`@page`): `/`, `/faq/`, `/privacy/`, `/legal/` and `/leaderboards/` with their `index.html`, everything under `/wiki/` (HOR-3881), `changelog.json` and `manifest.json`, and the same under `/next/`; so are the own-files import (`@ownfiles`: `/play/setup.html`, `/sw.js`, `/import/*`, and under `/next/`), the update feed (`/download/*.yml`, and the Windows beta app's `/download/beta/*.yml`, served from a folder of its own beside the releases: HOR-8709, [deploy/beta-app.md](../deploy/beta-app.md)), the download page, and the website's three download links' installers (`@stableinstallers`: `D2-Survivors-Setup-win-x64.exe`, `D2-Survivors-mac-arm64.dmg`, `D2-Survivors-mac-x64.dmg`, `D2-Survivors-linux-x64.AppImage`), whose names never change, so Cloudflare fetches them fresh after a release (HOR-1644). The versioned installers the app updates from stay cacheable. `/api/report` and `/api/leaderboard*` go to their services on loopback, out of the access log ([report.md](../deploy/report.md), [leaderboard.md](../deploy/leaderboard.md)); the leaderboard's retries a request that can't connect for up to 5 s, so its restarts show no gap (HOR-4117: `lb_try_duration`, `keepalive off`). `/api/replay/*` goes to the replay service on loopback with its prefix taken off (HOR-7092, the online server's replays, the VPS first: [deploy/online.md](../deploy/online.md#replays-on-the-vps)), out of the access log, its answers flushed as they come; until that service runs it answers 502.
- **The plain website (HOR-8691)** goes up with each live release: `deploy/live-release.sh`'s gate 7 runs `deploy/site.sh` from the release checkout, so the site's wiki, patch notes and run page are built from the commit players get, and it refuses while the takedown notice is live ([deploy/site.md](../deploy/site.md)).
- **The wiki (HOR-3881)** is built with the site: `vite build` runs `tools/wiki/extract.ts` first (`src/wiki/build.ts`, as does a dev server as it starts; the tools that load the game through `vite.config.ts` in middleware mode don't), so every build's wiki is that build's game; the desktop app's build carries it too, opened from the main menu's WIKI in a window of its own (HOR-8613, [desktop.md](reference/desktop.md#the-wiki)). Its pages draw D2's skill icons from the hosted `d2/` (only `ui.json` and `ui/`, under their hashes) while the switch has the hosted files on, else each icon is its element's colour and initial. The Uniques and Sets pages (`/wiki/items/uniques/`, `/wiki/items/sets/`, HOR-3885) hold none of D2's item data: the browser draws every item there from `itemstats.json`, `items.json` and `items/` (`src/wiki/items.ts`) under the same switch, or from the player's own files, else the page says it needs the game's files and links the setup. Before the first deploy with it, put the Caddyfile live with `deploy/update-site.sh` (`--dry-run` first): without the `/wiki/*` rule its pages are served with no Cache-Control, which a browser may keep a while.
- **Before the first deploy after HOR-2079,** put that Caddyfile live with `deploy/update-site.sh` (`--dry-run` first). Without it, `/play/` may be kept by a browser that restores a tab, and `build.json` by anything. `deploy/deploy.sh` checks the server's Caddyfile (read-only) and refuses until it has the `@play` rule.
- **Open tabs hear of a new build (HOR-2079):** every web build writes `build.json` beside the pages, `{ "build": "<build> ·<commit>", "balance": "<build>" }` (`vite.config.ts` `buildFile`; `balance` is the latest balance release in the changelog, HOR-3851), and the deploy refuses a `dist/build.json` that doesn't name its build. The game's page asks for it every 3 minutes, whenever it comes back to the menus or the camp, and when the tab is shown again (`src/game/frontend/webBuild.ts`, `updates.ts`). Once it names another build (a newer one, or the older one a rollback put back), the corner says **A new build is ready: click to reload**, where the desktop app says its update is ready, on the menus and in the camp, never in a run; only the click reloads. A page older than the balance release `build.json` names says **Balance changed: click to reload, or your Terror runs stop counting** instead (`webBuild.ts` `behindBalance`, HOR-3851). A page under 30 seconds old at rest that finds itself old (a shell from the browser's cache) reloads by itself, once per build. **The beta's page at `/next/` reloads by itself at rest whatever its age** (HOR-8106; `config.ts` `betaPage`, `webBuild.ts` `onNewBuild`'s `beta`): on the menus or in the camp, never in a run or the pause menu over one, once per build (the tab's `d2s-reloaded-for`, so a server that keeps answering the same can't loop it), and as soon as it's back at rest from a run. After a beta update the server refuses an older beta page's new runs and camp actions once its pages say their commit (the second step, [deploy/beta-update.md](../deploy/beta-update.md#pages-left-on-the-old-build)), so the page goes before the player meets that; until then this reload alone moves them. Live and the candidate keep the click: a live release raises `MIN_BUILD` only where it must, and a page on live that's merely behind still plays. Dev builds and browsers a tool drives never ask. The desktop app reads it with its updater's looks for the balance release alone (`desktop/updates.ts`, HOR-4054), and its waiting update says **Balance changed: click to restart, or your Terror runs stop counting**. A release from before HOR-2079 has no `build.json`, so a rollback to one leaves tabs as they are.
- **Cloudflare's cache rule** covers `/assets/*` and `/d2/*` (and `/next/assets/*`) only. It must never cache the pages: not `/`, `/index.html`, `/play/` or `changelog.json`. The landing stays uncached like the game's page, since it names its bundle and forwards old links.

### Search engines, LLMs and copies (HOR-1121)

Other sites already frame the game's `/play/` beside their own ads. The site says, everywhere a crawler or an LLM reads it, that d2survivors.example is the original:

- **The pages' tags:** `<!--site:seo-->` in the landing, the game, the FAQ, privacy, legal and leaderboards pages becomes the canonical link to the page's https://d2survivors.example/ URL, Open Graph and Twitter's card (the D2S icon, never a screenshot), and on the landing and the game the JSON-LD (WebSite, VideoGame, the author, free, the unofficial-fan-project notice). `src/landing/seo.ts` writes them at build time; the desktop app's build leaves them out.
- **At the root:** `public/robots.txt` (the pages open; `/next/`, `/candidate/`, `/d2/`, `/import/`, the installers and `/api/` closed), `public/sitemap.xml` and `public/llms.txt` (llmstxt.org: what the game is, the one official URL, the author and contacts, and that other hosts are copies).
- **In the game:** on another host, or framed by another site's page, the title and the main menu add one quiet line under the notice, "The official game is at d2survivors.example" (`src/game/official.ts`). On d2survivors.example, `/next/`, the desktop app and a development host it says nothing; `?elsewhere` on a development host shows it.
- **Indexing:** the site is open to search engines since 19 October (the user's call, lifting the 13 October noindex). Only Caddy's `@noindex` (`deploy/Caddyfile.d2survivors`) still sends `X-Robots-Tag: noindex` for `/next/`, `/d2/` and `/import/`, and `@noindexcandidate` for `/candidate/`, the release pipeline's private beta (HOR-7872: `deploy.sh --preview --to candidate`, a `/next/`-like build whose pages call the candidate's server, its storage its own, `preview.json` saying `"to": "candidate"`; Caddy's `/candidate/` block mirrors `/next/`'s). To take the whole site out of the index again, that header goes back into the site's main `header { }` block, for every path, and `deploy/update-site.sh` puts it live.
- **Framing:** Caddy sends `Content-Security-Policy: frame-ancestors 'self'` and `X-Frame-Options: SAMEORIGIN` on every page (19 October), so no other site shows the game inside its own; the framing clones get an empty frame. A site to allow goes beside `'self'`. Like every Caddy change, it goes live through `deploy/update-site.sh`.

## The smoke gate

`node tools/smoke.ts --dist dist` serves the built `dist/` the way the server does and plays it in one muted headless Chrome. It serves the extracted files at `d2/` from the build's own copy, else from `public/d2` (`--d2`), so it plays the same once the website hosts none (HOR-497's cut-off): its server is local and its URLs carry a tool's query, which play the `d2/` beside the page whatever the switch says (`src/game/site.ts`). The desktop layout (1280×720) gets a tab. Chrome driven over CDP keeps `navigator.webdriver` false, so the game's "Leave site?" guard (`src/game/leaveGuard.ts`) stands in those tabs: every page's first script keeps it from being added (`tools/smoke.ts` `NO_LEAVE_GUARD`, the player journey's pages too) and the gate takes it down before each navigation of its own, or a navigation from a run that's up waits for good on a prompt headless Chrome never shows (the boss step hung 40 minutes, 18 Nov).

Each tab first opens the landing at the build's root, with no save yet: it must stay, draw NEWS from `changelog.json`, lead PLAY IN THE BROWSER to `play/`, and fit the screen's width; the FAQ, privacy and legal pages must each draw their header bar and text and fit too, and the leaderboards their tabs (the smoke's server has no API, so the page says it can't reach it). Then it plays the player journey (below), and then runs every class on the game's page, `play/`, through this sequence:

1. A fresh Normal run starts (`?class=<class>&god&smoke&texturecheck&speed=6`), and the first card is taken if the build opens with one.
2. One minute of Act I plays, with the hero walking about. Each level-up card is taken. If none came, the gate gives one.
3. The inventory opens and closes. Esc's menu opens, and Esc goes back.
4. The act changes the way the portal changes it: the loading screen, then Act II.
5. SAVE AND EXIT, then the campfire's CONTINUE. The run should come back in Act II.

   These two steps' times say what they went on (HOR-3293): "act change 18s (screen 1.9s, 15 cards after)" is the loading screen's own seconds, apart from the level-up cards taken after it, which the step's check waits through (`tools/harness/look.ts` `screenNote`). A god-mode Druid at `?speed=6`, his summons farming Act II's richer monsters, levels about ten times in its first seconds, and his 16-18 s against the Amazon's 4-6 s read as a slow loading screen: both screens lift in about 2 s (3 s for CONTINUE). The time the run stands behind its cards is given back to the wait that takes them (`tools/harness/look.ts` `CardWait`, HOR-7934: up to 2 minutes a wait), the cards' grace included (no key picks a card for its first 1.2 s, HOR-3652), so a run that comes in with dozens of them (a Druid into Nightmare, about 35) runs out no budget on its cards. Before, each card a key took gave back 1.5 s and a key the grace refused nothing, and on 14 Nov an Amazon's cards at the Cairn Stones used up a stone's 10 s. A HUD read in play waits up to a second for the HUD a card just uncovered (`hudSettling`): its `covered` comes off at the next frame, and a druid's look on his way to Act V failed "#hud none" between the two.
6. On through Acts III and IV to Act V, each through its loading screen.
7. Baal's screen, then Charsi's wares from it and back, then on into Nightmare (as `tools/harness/after-baal.ts` plays it).
8. For the first class in each layout, the real way out of an act (HOR-698): a run of its own starts just short of Andariel's time. She must arrive drawn in her own art, not a placeholder shape, and die of an ordinary hit. The hero walks into her portal, closing Charsi's window if it opens on the way, and Act II's first minute plays: its monsters must come and the hero must move. Step 4 takes `game.travel`'s shortcut and never kills an act boss. The server stalls the first request for her walk as a saturated server does, so the game must give up on it, ask again and still draw her as herself (`--no-stall` turns that off). `--boss-all` plays this step for every class.
9. The Rogue Encampment (HOR-1134, `?camp`): PLAY leads into it as that class, drawn with no freed texture and the hero walking when walked, the other heroes round its bonfire, six, or seven with the Warlock where the extraction has `warlock.json` (the first class swaps to one and back, by a click on each). A click on Charsi opens her menu, whose Trade opens her window (HOR-6256), and Esc closes it; Deckard Cain, freed in the save, stands there, and one on him opens the Quest Log, which Esc shuts (HOR-1635); for the first class, one on the Dark Wanderer by the bonfire and his line (twice, under the warning, the first time) take the hero to Hardcore's camp through the page's reload, and the same back to Softcore's (HOR-3538); one on the waypoint opens its panel, whose Normal starts a run, in play as step 1's. In that run the hero dies for real, her life gone with an unused shrine standing (HOR-1934); the death screen's Esc leads back to the camp, a click (a tap) on its floor walks her, and the waypoint's Normal starts a new run.
10. For the first class in each layout, the Search for Cain once (HOR-1634), on `?camp&inifuss=scroll&t=205`: `?inifuss` counts for no Cain quest (`quests.ts` PLAY_PARAMS), so the gibbet's credit is only reported. A click on Akara makes the Scroll the Key; the waypoint's Normal starts a run at 3:25; Rakanishu falls, his five Cairn Stones light as the hero stands on each, and their portal leads into Tristram. She's set on each stone in the frame itself, just before the stones read her feet, and the game's own update lights it (HOR-8123): set there between frames, a preset room's blocking object under a stone pushed her off it within the frame, and the stone never lit; the monsters standing round it in the screenshots don't move her. A stone a player couldn't light that way is said beside the step ("stone 2 (60 off it) under a blocking object"), not failed; walking into the gibbet reports the Search for Cain and uses the Key up; Cain walks off, and Tristram's portal back leads to Act I with its clock where she left it (read the first frame she's back: a poll's read came after it, past the second allowed on a VM's few frames).

After the first class in each layout, whose run left a save, the landing must still show for that returning player.

### The player journey

The class runs start every hero from nothing, and the traps 20261022.3 and 20261023.1 shipped hid in the saves players already had: Akara's re-draft greyed "Not while a run is saved" (HOR-2387), her menu never opening with a ring owed and a full inventory (HOR-2391), the Esc menu dropping what Save and Exit costs (HOR-2392), and the camp frozen after a Book of Skill read from the mercenary's panel (HOR-2517). So before the classes, each tab plays the camp as returning players come to it (HOR-2395, `tools/smoke-journey.ts`), from saves built by the game's own code (`tools/smoke-saves.ts`: its heroes levelled card by card, loaded through Vite in Node in a process of its own, as the headless harness loads the game). Each reaches the built game the way a player's does:

| State | Its hero | How it comes in | What it puts to the test |
| --- | --- | --- | --- |
| A fresh save | Amazon, none | No save | Every person and panel of the camp, Akara with nothing to offer, the waypoint's Normal, SAVE AND EXIT out of Act I |
| A kept hero with a saved run | Sorceress, banked at 60, her run level 64 in Nightmare's Act III | A version 9 save in localStorage, migrated by `loadSave` (the one-hero note on arrival) | Akara's re-draft and start over both there to take (HOR-2387), the re-draft taken card by card; CONTINUE into Act III, three levels gained, SAVE AND EXIT must say on screen what leaving costs (HOR-2392) |
| A ring owed, the inventory full | Barbarian, Search for Cain done | A save code through SAVES' Import and Replace | Akara's menu open by the third click (HOR-2391), Deckard Cain's Quest Log, Charsi, Gheed and the stash with no room, a run ended by a death |
| A restarted hero | Necromancer, level 75 started over | localStorage | Akara's one greyed line, her earlier heroes, the level-75 copy swapped back in |
| A hero on the Terror ladder | Paladin, tier 13 open, best 12, tier 7 replayed last | localStorage | Every ware of Charsi's drawn (HOR-2537), her imbue and Gheed's gamble bought, the waypoint's "Replay a cleared tier" and tier 7 played, a death back to the camp |
| The desktop app's save copy | Druid, banked at 40, a Book of Skill | `d2app.saveCopy` with localStorage empty (HOR-2418) | Kashya's hire taken, the Book read from the mercenary's panel (HOR-2517), a new run and SAVE AND EXIT |

Each state's walk is by real clicks on the camp's people: Warriv, Kashya and his hire list, Akara (her word of the Search for Cain first, then her menu and its earlier heroes), Charsi (each page of her store, a rank bought), Gheed, the stash, Deckard Cain once he's free, the waypoint and each of its tabs, the camp's Esc menu, and the page hidden and shown again. The fresh save visits them all; the others what their state tests, so every one is visited in two states at least. Then each starts a run from the waypoint, plays it, and leaves it back into the camp. Besides the gate's own checks, it fails on:

- a greyed line in Akara's or Kashya's menu with no line under it saying why (or a label that says it itself, "after your first Baal kill"), a shut waypoint row with none, and any line of either not drawn inside the screen;
- a ware Charsi lists that her store's page leaves out for want of room (HOR-2537: her imbue's base or a piece of her stock, in about half the stores a rich hero opened on 20261023.1);
- the camp in play (`Game.update` running over it with no run, HOR-2517) or game time standing still in the camp or a run for 4 s, both watched every frame in the page;
- the camp left unplayable after any of it: not back in the camp, its HUD gone or its clock stopped, or the hero not walking when walked.

Each greyed line is logged with what it says. `--keep-going` plays every state after one fails, so a run shows every trap at once. On 20261022.3 it fails on HOR-2387, HOR-2391, HOR-2392 and its waypoint's shut rows saying nothing (fixed by HOR-2393); on 20261023.1, on HOR-2517's frozen camp, with the player's own error, and on HOR-2537 when Charsi's stock is big. `--saves dir` plays real saves too (default `tools/harness/reports/smoke-saves/`, git-ignored: a player's own), each a save code as SAVES exports it (`.txt`, through the import) or a stored save's JSON (`.json`, through `loadSave`), as the class whose hero is furthest along, visiting everything. The journey takes about 2.5 minutes, the two layouts side by side; `--no-journey` leaves it out, `--journey-only` plays the landing and the journey alone. It leaves each tab's storage cleared for the class runs.

At every step the gate checks five things:

- no console error, uncaught exception or failed load;
- the HUD and control panel visible whenever the run is in play;
- frames being drawn and game time moving. A level-up card that holds the run during the check is taken and the check made again, for up to a minute (the act change brings them one after another), while time standing still in play fails at once;
- nothing drawn with a freed texture (HOR-522, HOR-523). Pixi fails one frame on such a sprite, then draws it as a black box and never frees its GPU texture; `?texturecheck` logs a console error, with the stack that freed it, the first frame it happens (`src/game/textureCheck.ts`); and nothing drawn blank: an image file's texture with no pixels on the GPU though its file has some (HOR-1455, black floors and missing sprites), read back every 3 s;
- each step reaching its state in time. A step that doesn't is reported as stuck, with a screenshot in `tools/harness/reports/smoke/`.

By default the first failure ends the gate; `--keep-going` plays every class anyway, `--classes` or `--layouts` plays fewer, for trying a fix, and `--serial` plays the layouts one after the other. For a step that flakes, `--repeat N` plays each class's run N times over, and `--search-only` plays step 10 alone (no landing, no journey), from a tab with no save, as each of `--classes` (HOR-8123: `--classes amazon --search-only --repeat 20`). The whole gate takes about 13 minutes (the journey and 14 runs in 770 s on 23 Oct, HOR-2395; the runs alone took 506 s on 20 Oct, HOR-1134). It counts as one of the machine's two headless-browser slots, and if both are busy it waits for one (`--no-wait` starts at once). WebGL runs on the GPU on a Mac and on SwiftShader elsewhere (`--swiftshader` forces it). `?smoke` exposes the running game as `window.game`, as a dev build does, in any build, on the gate's own server at localhost or 127.0.0.1 only, never on the website or in the app (`src/game/site.ts` `exposesGame`, HOR-8105). The knobs it plays with (`?class=`, `?god`, `?t=`, `?speed=`, `?difficulty=`) are read on that server in any build too, and on no player's page: the website, /next/, a candidate's page and the app read none (`site.ts` `honoursKnobs`, HOR-8172, [debug.md](reference/debug.md#which-pages-read-them)).

`./deploy/deploy.sh --skip-smoke "why"` is for emergencies only, for example a hotfix while the gate itself is broken. The skip goes into:

- the deploy's output, in red;
- the build's tag message;
- the server's `deploys.log`.

## Beyond the site: the extraction and the online server

A release is smoke-tested with the main checkout's `public/d2`, which never goes up, and the online server holds a simulation for each build. Either can fall behind the code. (The old leaderboard service on the VPS, deployed apart from the site, is retired since 19 Dec 2026: [deploy/leaderboard.md](../deploy/leaderboard.md).)

### The extraction

- `public/d2` is the owner's own extraction, and it goes stale: a ticket that adds to what an extractor writes needs it extracted again before the release, or the site serves the old files. Players' own extractions (the desktop app, the website's import) run the current extractors.
- `deploy/deploy.sh` refuses a live deploy or a `--dry-run` whose `public/d2` lacks what the build reads (`tools/extract-check.ts`, HOR-2987), naming each part and the `tools/extract-one.ts` command that writes it again. A ticket that adds to an extractor adds its mark to `NEEDED` there.
- What it checks now: `items`, itemstats.json's set items (HOR-174: without them every set item drops without its stats, and the service can't check one) and items.json's charms (HOR-1367: their pictures, and Gheed's Fortune's), `missiles`, the Druid's vine pods (HOR-2965), `units`, npcs.json's Tyrael and his wings (HOR-3194, the Shattered Light: without them the site's players meet a stand-in Tyrael and no wings), and `hirelings`, hirelings.json's summon portraits (HOR-3187: without them the site's players see the mercenary's portrait alone), and since Hardcore (HOR-3538) `units`' Dark Wanderer in npcs.json (without him no one reaches Hardcore) and `town`'s graveyard in town.json (its gravestones and the yard it clears), and `monsters`, monster-catalog.json's knockback class (HOR-4876: without it the site's gear Knockback rolls by monster size, not D2's classes), `weather`, weather.json (HOR-4916: without it no rain or snow falls on the site), and `scenery`'s stamps and `tiles`' one ground for the wilds (HOR-4917: without them the site's wilds keep the old scatter and sprinkled floors), and `tiles`' dirt-edge shapes for Act I's paths (HOR-4918: without them the site's wilds lay no paths). After those two, extract `automap` again too (it reads both; unchecked, its floors' cels fall back to the plain map until it is). HOR-4916 also moves Floor tiles' and Automap's fingerprints (tiles.json's water flag), so players' own extractions redo them, in seconds; the site's tiles.json is the same without them. For HOR-4876 only `monsters` needs extracting again. Missiles' and Sounds and music's fingerprints move with it, so players' own extractions redo them, but what they write is unchanged. HOR-3898's `gear` (the Barbarian's dagger and javelin in either hand) isn't checked, the owner's call, so the main checkout extracts `gear` again by hand before the release that carries it (20261030.1), or the site keeps drawing his hand axes. In the main checkout, `node tools/extract-one.ts items "<Diablo II folder>"`, then `missiles`, `units` and `hirelings`, a few minutes each, or the whole `node tools/extract.ts`, which the batch with HOR-2747 needs anyway: it moved every part's fingerprint.
- The release with HOR-7986 (the Raven's directions) needs `classes` extracted again in the main checkout first (`node tools/extract-one.ts classes "/path/to/Diablo II"`, a minute or two): `sprites/classes/raven-HTH-NU` gets the eight directions it drew empty, or the site's ravens keep vanishing as they fly them. `extract-check.ts` doesn't check it (a sheet's pixels, not a manifest's mark). Players' own extractions redo Heroes as its fingerprint moves.
- The release with HOR-5632 and HOR-5125 needs `items` extracted again in the main checkout first (`node tools/extract-one.ts items "<Diablo II folder>"`): itemstats.json marks the indestructible items and writes Trang-Oul's Claws' and Civerb's Cudgel's always-on bonuses, which `extract-check.ts` checks. Without the second, the service would refuse a Trang-Oul's Claws that has its +25% to Poison Skill Damage. Players' own extractions redo Items, in seconds, as its fingerprint moves.
- **The next batch's release, with HOR-5878** (the class bases' StaffMods), needs `items` extracted again in the main checkout before it ships: `node tools/extract-one.ts items "/path/to/Diablo II"` (the owner's install; a minute or two) writes itemstats.json's `staffMods` and `classSkills`, which `extract-check.ts` checks, so `deploy.sh` refuses until then. Without them the site's class bases roll no StaffMods and every new item is stamped as before them. Players' own extractions redo Items, in seconds, as its fingerprint moves.
- The release with the Shattered Light (HOR-3194) needs `units` extracted again in the main checkout before it ships: `node tools/extract-one.ts units "<Diablo II folder>"` writes `sprites/npcs/tyrael3-NU` and `tyrael3-wings` with their WebP twins, which the site's build lists in `d2/files.json` with the rest of `d2/sprites/npcs/`.
- **The release with HOR-8286's blue portal** needs `scenery` extracted again in the main checkout before it ships: `node tools/extract-one.ts scenery "/path/to/Diablo II"` (seconds) writes scenery.json's `blueportal` and `blueportal.glow` and `scenery/fx/blueportal*.png` with their WebP twins, which `extract-check.ts` checks, so `deploy.sh` refuses until then. Without them the site's endgame keeps the red portal turned blue. scenery.json is in the game data's hash (`dataHash.ts`), so the site's data hash moves: the release puts the new sim pack (on live `deploy.sh` does, [below](#the-online-servers-simulations)), and players' own extractions redo Scenery and Automap, in seconds, as their fingerprints move (`tests/partsPins.test.ts`).

### The online server's simulations

Once the online server plays (HOR-6999; [deploy/online.md](../deploy/online.md#a-release-and-runs-under-way)), it refuses a run ticket on a build or game data it holds no simulation for (HOR-7464: its every replay would be an error, which is never held against a run), so the release puts them first, **before the site's deploy reaches players and before `MIN_BUILD` moves**: the build's simulation (`node tools/replay/bundle.ts put <env> --build-only`, from the release's checkout) and, where the extraction changed, the game data's sim pack (`--pack-only`). Without them every player on the new build is told to reload when a run starts. **On live, `deploy/deploy.sh` does it** for every release that plays online (HOR-7540): after the tag and before the site goes live, `node tools/replay/bundle.ts put live --id <build>` puts both, and a failure stops the deploy, the site untouched ([Opening day](#opening-day)). A preview's, on staging, stays by hand.

**D2R's Warlock** (HOR-4429): the release's extraction (`public/d2`) must be from a D2R install that has him, so its `warlock.json` installs him. From it, `bundle.ts put` puts the D2R sim pack with its mark (`sim/<data>.d2r`), and the classic pack too: the same files without his part, under the hash a classic install's game has (`simPack.ts` `withoutWarlock`; checked equal to a classic extraction's on 15 Dec). The release then runs `online/tables.ts live` beside the sim pack's put (gate 6's `deploy/downloads.sh`, and `deploy/deploy.sh`), which puts `warlock.json` beside itemstats.json and hirelings.json, the server's save actions rolling from them (no release put them before; a unique whose row live's tables lacked came out with no stats). An extraction without him would put only the classic pack, and D2R players' starts would be refused `no_simulation`: `deploy/live-release.sh`'s gate 0 (and `deploy.sh`) refuses a release whose `public/d2/warlock.json` doesn't say he's installed, before anything on live changes.

### The leaderboard guard

Retired with the old leaderboard service (19 Dec 2026, [deploy/leaderboard.md](../deploy/leaderboard.md)): it held the live database's runs to a change's rules, and with the database gone it has nothing to read. What stays of the checks that kept legit players' runs on the boards (HOR-4831):

- **Legit lives** (`tests/legitLives.test.ts`, with the checks before every commit, about 2 seconds): seeded saves of both modes, on the website and the desktop app, played as players play: a main deep in the tiers and an alt, finds passed through the shared stash, deaths (Hardcore's for good), Akara's restart, the device's clock off and put right, SEND MY RUNS off and on. Each tier sends its checkpoints on the game's schedule (`checks.ts` `checkDue`). Their runs leave by the old builds' sending code (`tests/oldBuild/`) and reach the old service's handler (`server/leaderboard.ts`); every answer must take the run whole, none `unseen`, 410 or 422. With HOR-4730's fix taken out, it fails as the player's report did (`items`). The online boards hold runs to the same legit rules (`src/game/online/boardRecord.ts`).

## Releases on the server, and rollback

The server keeps each build whole, and the served root is a link to the live one:

```
/home/deploy/d2survivors.example/
  dist -> releases/20261017.15     Caddy's root (unchanged): a symlink
  releases/20261017.11/ … 20261017.15/   the newest five builds (and the live one, if it's older), each whole: page,
                                   assets, download/
  releases/<build>.partial/        a deploy's upload until it goes live
  next/                            the preview, served at /next/
  candidate/                       the candidate's page, served at /candidate/ (deploy.sh --preview --to candidate)
  site.json                        the hosted-files switch (below)
  takedown/                        the one-page notice deploy/takedown.sh puts live in place of the site (below)
  report/server/                   the report service's code (deploy/report.md)
  deploys.log                      every deploy, rollback, migration, preview and takedown
```

Before it builds anything, a live deploy refuses to run without a person's terminal, while another deploy runs on the machine (a lock in the git folder, shared by every checkout), with uncommitted changes (outside `.claude/`, the app's local preview settings, which the build line leaves out too: HOR-6178), without `public/d2`, with a `public/d2` older than the build reads (`tools/extract-check.ts`, [above](#the-extraction)), without the landing's screenshots, while the server's Caddyfile lacks the game page's `no-store` rule (`@play`), or while the takedown notice is live. Then it runs in this order (`deploy/deploy.sh`, with the server side in `deploy/release-remote.sh`):

1. Fold the changelog (below). A commit that already has a build tag while `changes/` still has lines is refused: fold first, then build the installers again.
2. Build with the next build number (`npm run build`: `tsc`, then `vite build`), and check `dist/build.json` names it.
3. Run the smoke gate. Then take every file of Blizzard's out of the build: `d2/` and D2R's fonts (`deploy.sh` `drop_game_files`). Step 6's `--delete` takes an old release's copy out too. No server gets Diablo II's files ([cloud.md](cloud.md)).
4. Tag `build/<build>`, which only happens once the gate has passed.
5. Put the installers in `dist/download/` (below), or keep the live ones.
6. Stage `releases/<build>.partial` as a hard-linked copy of the live release (of `<build>`'s own when the same build goes up again), then `rsync --checksum` the build into it. Unchanged files stay hard links, so a release costs only what changed.
7. Swap the `dist` link in one rename. The site changes all at once, never half-uploaded.
8. Remove the releases older than the newest five, never the live one, and any upload a stopped deploy left.
9. Push the tag.
10. Check what players get: the six downloads answer, and the three update feeds name this build when it brought installers. A miss is a warning to roll back or deploy with installers.
11. Post the build's changelog lines to the Discord server's #changelog (`deploy/announce.ts`), only with `D2_DISCORD_WEBHOOK` in `.env.deploy`. A failed post never fails the deploy.

The `download/` folder lives inside each release. The deploy brings new installers only when `release/` holds the Mac, the Windows and the Linux builds (`npm run desktop:dist`, `npm run desktop:dist:win`, `npm run desktop:dist:linux`) with their `latest-mac.yml`, `latest.yml` and `latest-linux.yml`, each naming the build it deploys (not a `--trial` package's `.0`), and both `.dmg`s (Apple silicon's and Intel's, HOR-8713) are notarized; it copies the Mac's and Windows' blockmaps too (the AppImage carries its own). Otherwise a release keeps the live one's installers and update feeds, since it starts as its copy, and older builds' blockmaps carry forward. When the live site is missing any of the seven downloads (the four installers and the three feeds) and the deploy brings none, it refuses: build the installers first. The first release after HOR-1602 must bring them, as the live site has no Linux build yet. Either way, the updater's `latest*.yml` always matches the build that's live.

To roll back:

- `deploy/rollback.sh` puts the release before the live one back live in seconds.
- `deploy/rollback.sh 20261017.13` puts that release back.
- `deploy/rollback.sh --list` shows what's kept.
- `--dry-run` says what it would do.

A rollback swaps the whole site back to that build, including its update feed. Nothing is rebuilt and no tag changes.

> **Note:** a desktop app that already updated to the bad build keeps it, because electron-updater never goes back a version. The fix reaches it in the next build, so fix forward soon after rolling back.

> **A `SAVE_VERSION` bump can't be rolled back safely.** Once a build that raised `SAVE_VERSION` (`src/game/meta.ts`) has been live, rolling back to one before it means every returning player's save is read by an older build, which writes it back at its own version and drops what it doesn't know, such as an item's new fields. From builds with HOR-1252 on, the older build keeps the newer save aside whole first (`d2-survivors/save/v1/newer`), and the newer build brings back what was dropped from the items still in the save, and the items it dropped whole: a build from before set items (HOR-174) drops every one outside the Uniques tab, and the newer build puts each back where it lay (HOR-2987). Version 16's taller stash tabs (HOR-6177) are the same: a build from before reads an item on the 11th or 12th row as one with no cell and lists 110 items of a tab at most, and the newer build puts back each cell and item it couldn't hold. A build from before HOR-1252 keeps nothing. Charsi's wares need no bump: a build from HOR-2820 on keeps a ware it doesn't sell as it is, but one before it drops a newer build's wares and their ranks with no version change and no aside, so a rollback past a new ware takes what players bought of it. So fix forward past a save bump rather than rolling back, and roll back past one only to a build with HOR-1252, and only if the alternative is worse. The endgame's bump to 20 (HOR-8244) is the one made for the rollback: online the build before stops on its saves rather than writing them, and offline the endgame brings a saved run's Siege back from the aside ([saves.md](reference/saves.md)), so a rollback past it costs online play until the endgame is back, not a save. The Warlock's bump to 26 (HOR-4429 with HOR-9458) is made for it too: the build before keeps the save aside and plays without him, and the build with him brings back his hero, records and items from the aside ([saves.md](reference/saves.md)).

> **Akara's potions (HOR-3298) and a rollback past them.** A saved run's or a kept hero's belt holding an Antidote, Thawing or Akara's Healing Potion is read only by a build with HOR-3298 (`resume.ts` `readBelt`). A build before it can't read that run: it sets the saved run and the kept hero aside (`meta.ts` `unreadableRun`, `unreadableHero`), so CONTINUE and the hero's bank are gone until the newer build is back. Fix forward rather than roll back past the release that brings them.

> **The Terror waves' release (HOR-3067) and a rollback to 20261025.1.** No `SAVE_VERSION` bump, so a save reads both ways:
> - 20261025.1 drops each ladder's `waves` mark and keeps the save's own (`Save.wavesRestart`), so rolling forward restarts no ladder a second time ([saves.md](reference/saves.md#one-hero-a-class)). The tiers a hero clears on 20261025.1 meanwhile stay on her ladder and her climb record.
> - A code exported from the waves build imports on 20261025.1: it leaves each ladder's `waves` out, which that build's import refuses (`meta.ts` `codeSave`, checked against 20261025.1's `readSaveCode` on 25 Oct). That import drops the save's mark, so a code exported from 20261025.1 restarts its ladders as the waves build reads it.

> **The online server's records kept against bases (HOR-9281) and a rollback past them.** Migration 0044 (`record_bases`, `record_bases_dry`) must be applied before the `pack-stored` dial goes past 0: its dry run (1) reads and writes `record_bases_dry`, and at 2 every board row is written beside its base in `record_bases`. At 0 or 1 nothing is written in the new form, so a rollback is safe. **Once it has been at 2**, rows and records are kept as `~d…`, which a Worker from before this release can't read: its run pages, the top 20 and `publishRun` fail on them. Turning the dial back down doesn't undo that (it only stops new rows being written so), so after 2 roll forward, never back past this release ([online.md](reference/online.md#the-boards), "Kept against bases"). The `prune-verdicts` dial needs no migration, and a Worker from before reads a pruned verdict. **The prune's backfill** (the build after 20261209.1): with the dial at 1 or 2 each account also schedules its runs proven before 20261209.1, a share a pass, at their proof + 30 days (at 1 it only logs `pruneBackfill` lines, its own cursor in the object's `prune_backfill`). Read the dry run's `total` lines before 2. At 2 each run falls due 30 days after its proof, not at once (a 3 Dec export's first proofs, 23 Nov, fall due 23 Dec). A rollback is safe: 20261209.1's Worker prunes the `prune_due` rows the backfill wrote as its own, and ignores `prune_backfill`.

### The one-time migration

The server first needs to move from one `dist/` folder updated in place to the layout above. The owner's session does this, with the user aware:

1. Merge HOR-512 into main and run the checks.
2. `deploy/migrate-releases.sh --dry-run`. It prints the layout and the steps, reads the live build from the bundle, and changes nothing.
3. `deploy/migrate-releases.sh`, or `deploy/migrate-releases.sh 20261017.14` to name the build.
   - The live `dist/` becomes `releases/<build>`, hard-linked: instant, and no extra space.
   - `dist` becomes a link to it. Caddy's root, `/home/deploy/d2survivors.example/dist`, doesn't change, and Caddy follows the link.
   - The site goes missing only between two renames run back to back.
4. Check the site loads, then run `deploy/rollback.sh --list`.
5. Turn on the preview's route:
   - `deploy/update-site.sh --dry-run <rev>` shows the diff. `<rev>` is the commit whose `deploy/Caddyfile.d2survivors` is live: main before the HOR-512 merge.
   - Then `deploy/update-site.sh <rev>` applies it. It swaps only this site's block, then validates, reloads, and restores on failure.
6. Run the first deploy (`./deploy/deploy.sh`), then `deploy/rollback.sh`, then `deploy/rollback.sh <the new build>`. This tests a deploy and a rollback end to end.
7. A day later, delete the old folder with `rm -rf /home/deploy/d2survivors.example/dist.pre-releases`.

Until the migration, `deploy/deploy.sh --dry-run` still works, but a real deploy stops and asks for the migration.

## The preview at /next/

`./deploy/deploy.sh --preview` builds the current branch for `d2survivors.example/next/` and publishes it there. It's for a batch's playtest.

- **Its pages:** the landing at `/next/` and the game at `/next/play/`, as on the live site. A save sends `/next/` on to `/next/play/` too; `/next/?home` shows its landing.
- **Base path:** the preview is built with Vite's base set to `/next/` and labelled `preview/<branch>-<commit>`. The game's build label reads "Build preview <branch>" and its commit. It gets no `build/…` tag and isn't in the changelog.
- **Game files:** none go up. The preview plays from the player's own Diablo II, as the live site's pages do.
- **Its own storage:** the preview shares the live site's origin, and with it localStorage. So it keeps its own copy of the save under `d2s-next:` (`src/game/previewStorage.ts`). The first time a preview opens, the copy starts from the player's live keys: the saves first, then the rest, each as far as there's room, leaving behind the live game's kept saves (START OVER's and an import's, and what was set aside), REPORT's queue and the live server's online saves kept for COPY TO OFFLINE (`d2s:online-kept/`, HOR-8637: the beta plays another server). It's flagged copied before the first key, so it never runs again: on an iPhone's 5 MB store more than half full, a copy cut short left no flag, and every page after copied the live save back over the beta's, an import and START OVER included (HOR-8266). Nothing the preview does reaches the live game's save. The player's own extracted files are its own too (HOR-7642): a preview's import worker and service worker keep them under `d2s-next/` in the origin's private file system (`tools/web/storage.ts` `ownRoot`, by the build's `VITE_PREVIEW`), and the live site's stay at its top, so neither re-extracts the parts the other changed. The two still share the one-tab lock, so play one at a time.
- **NEWS:** the preview's NEWS shows the lines waiting in `changes/` as the next build's.
- **Gated:** it passes the smoke gate, built as it ships (`--base /next/`).
- **Built now, put up later** (HOR-7810): `--preview --keep <dir>` builds it and passes the smoke gate, then keeps it whole in `<dir>` and uploads nothing; `--preview --publish <dir>` puts a kept build up as it is, never built or gated again. Until 19 Dec 2026 the beta update (beta.sh, removed with Cloudflare's Workers, HOR-9552) kept the beta's build this way before anyone was warned ([deploy/beta-update.md](../deploy/beta-update.md)).
- **What the upload touches:** it uploads into `next/` alone, never the live `d2/` or `download/`. The live site, its update feed and its tags stay as they are. `next/preview.json` says which branch and commit it is, and `deploys.log` gets a line. While the takedown notice is live, it refuses.
- **One preview at a time:** the next one replaces it. Its bundles (`next/assets/`) go up first and without `--delete`, beside the last previews' (HOR-7641): a tab still open on an earlier preview keeps finding the bundles its page names, and a bundle that no preview of the last two days built is pruned. A bundle a page can't load (`vite:preloadError`) makes it ask `build.json` at once (`src/game/frontend/updates.ts`), so the corner offers the reload.

- **Online:** the preview plays staging's online server (`config.ts` `onlineApi`). With testers on it, a preview that changes online goes up with the beta's server update on the box, [below](#online-updates), not `--preview` alone.

The route is in `deploy/Caddyfile.d2survivors`: `handle_path /next/*` serves the `next/` folder, with its own cache headers (its pages `no-cache`, `/next/play/` and `/next/build.json` `no-store`). The preview's page asks `/next/build.json`, so an open preview tab hears of the next preview.

## Online updates

One update = one warned, announced interruption, and no run lost to it (HOR-7716, the owner's, 11 Nov): players warned 10 minutes ahead (banners at 10, 5 and 1 minutes; no new run in the last 2), online play shut once for the whole update, said with when it's back, runs under way playing on and kept, and open once at the very end, announced with the reload for the new version ([online.md, An online update](reference/online.md#an-online-update)).

- **The server** runs on our own box, the AX42 ([deploy/selfhost.md](../deploy/selfhost.md)), and one script updates it: `tools/selfhost/update-live.sh`, on the owner's word, from a person's terminal. It builds the image on the box, warns, holds, restarts the server on the new image, checks every shard's health and opens; a failure rolls back to the image before on its own. Until 19 Dec 2026 the server also ran on Cloudflare's Workers, deployed by online.sh and beta.sh; the owner had the Workers deleted that day (HOR-9552).
- **The beta** (the preview at `/next/` and the beta app, on the staging server on the box): `tools/selfhost/box-beta.sh update`, or `tools/selfhost/update-live.sh --env staging` for the short hold's rehearsal ([deploy/beta-app.md](../deploy/beta-app.md#updating-it)); its simulation by `node tools/replay/bundle.ts put staging`, then `/next/` by `deploy/deploy.sh --preview`.
- **Live**: `deploy/live-release.sh`, one command on the owner's word, through the live release's gates ([deploy/live-release.md](../deploy/live-release.md)): the checks and the installers built before anyone is warned, then `deploy/downloads.sh` and the after. Every run is `--skip-server`: the server goes by `update-live.sh`, inside the short hold (`--skip-server --stage`, then `update-live.sh --min-build <build> --installers <build>`, then `--skip-server --from 7`; [The server and the apps go live together](#the-server-and-the-apps-go-live-together-1-dec)). Its Discord messages speak of the desktop app, which updates itself (RESTART TO UPDATE), never RELOAD.

## The hosted-files switch

**Diablo II's files are never hosted.** They are Blizzard's ([LEGAL.md](../LEGAL.md)), and the website that served them came down on 20 November 2026 after a request on Activision Blizzard's behalf ([Taking the site down](takedown.md)). `deploy/deploy.sh` takes them out of every build before it uploads, whatever the switch says.

The switch is what is left of that time: one small file on the server beside `releases/`, `site.json`, which `src/game/site.ts` reads as the page starts.

- **Off is the default** (`public/site.json`, `{ "hostedFiles": false }`), and anything the page can't read counts as off. The page asks the server for no `d2/` file. A browser without the player's own files gets [the end page](reference/own-files.md#the-end-page).
- **On a local server** (localhost, 127.0.0.1, `*.localhost`, `*.test`) the page plays your own `public/d2` instead, without reading the file. `?hosted=0` shows what a player on the website gets.
- **The desktop app** never reads it: it plays from the player's own install.

The same file holds the boards' switch. With an online server, the website's leaderboards page reads its boards once the file says so:

```bash
source .env.deploy
ssh -i "$D2_DEPLOY_KEY" "$D2_DEPLOY_HOST" "echo '{ \"hostedFiles\": false, \"boards\": \"online\" }' > /home/deploy/d2survivors.example/site.json"
```

Back to the old boards:

```bash
ssh -i "$D2_DEPLOY_KEY" "$D2_DEPLOY_HOST" "echo '{ \"hostedFiles\": false }' > /home/deploy/d2survivors.example/site.json"
```

Pages opened from then on follow it; a page already open keeps what it read until it's reloaded. `curl -s https://d2survivors.example/site.json` shows what's live.

## Opening day

The day online play opens (HOR-7092, HOR-7540; [the design, section 10](design/2026-11-06-online-heroes.md#10-the-day-online-play-opens)): one release, its switches, and live's online server, in this order. **Every step is the owner's word, from their terminal; no session does any of it.** Each switch is built, tested and undone without a release:

| Switch | Where | Turned on | Undone |
| --- | --- | --- | --- |
| **PLAY ONLINE** | `src/game/online/opening.ts` `ONLINE_OPEN`, read by the release build: the website and the three installers, built from the same commit | `true` in the opening commit | at once: online shut (`npm run online:mod -- shut --env live`); a desktop app that updated keeps the build, so a rollback alone wouldn't close it |
| **Online play shut or open** | live's server, no deploy ([deploy/online.md](../deploy/online.md#shutting-online-play)) | `open` once the release is live | `shut` |
| **The boards** | `"boards": "online"` in the server's `site.json`, beside the releases: the website's leaderboards page (`src/landing/lbSource.ts`). The camp's book is an online page's alone, so it opens with PLAY ONLINE | the `echo` below | the same file without `boards` |

Opening day was 21 Nov (below); the steps here are its record. **The rehearsal** was a script, opening.sh, removed on 19 Dec 2026 with the Cloudflare deploy it played (HOR-9552); it passed on 9 Nov. The switches' tests stay (`tests/openingDay.test.ts`, `tests/onlineClient.test.ts`, `tests/onlineBoards.test.ts`).

**Before the day,** any time, each on the owner's word:

1. **Live's online server** made and deployed shut ([deploy/online.md, Live](../deploy/online.md#live)): then on Cloudflare's Workers, since 25 Nov on our own box ([deploy/selfhost.md](../deploy/selfhost.md)).
2. **The rehearsal** passed with nothing left but the opening commit.

**The day:**

3. **The opening commit:** `ONLINE_OPEN = true` in `src/game/online/opening.ts`, with the release's changelog fragment for players (offline play unchanged; online new and from zero; offline heroes never move online; the old boards retired; with Korean) and the wiki's pages it changes; and HOR-7092's opening-date tool, given the opening day's date, dates the privacy and legal pages, whose "Last updated" says [OPENING DAY] / [개장일] until then (`tests/openingDay.test.ts` fails while the switch is on and either still does).
4. **The release,** as any ([Make a release](start-here/make-a-release.md)): the three installers built from the opening commit, then `deploy/deploy.sh`. With the switch on it refuses until `https://api.d2survivors.example/health` answers as live, asks you to type `open` (the first time: the live site's `build.json` doesn't say `"online":true` yet), refuses a `VITE_ONLINE` in its environment and a `build.json` that doesn't say what the switch says, and after the tag puts the build's simulation and sim pack into live's buckets before the site goes live ([The online server's simulations](#the-online-servers-simulations)). PLAY ONLINE then shows, and says the shut line until step 5.
5. **Online opens:**
   ```bash
   npm run online:mod -- open --env live --reason "opening day"
   ```
   Then a sign-in with a real email to `hello@d2survivors.example`, a run, and the account deleted.
6. **The boards** on the website, by the file in [The hosted-files switch](#the-hosted-files-switch):
   ```bash
   ssh -i "$D2_DEPLOY_KEY" "$D2_DEPLOY_HOST" "echo '{ \"hostedFiles\": false, \"boards\": \"online\" }' > /home/deploy/d2survivors.example/site.json"
   ```
   `https://d2survivors.example/leaderboards/` shows the online boards, empty.
7. **Players told:** the owner's Discord post. **Watched** the first hours: `npm run online:mod -- players --env live`, `replays --env live`, and the online server's alerts (HOR-7538).

**If it goes wrong:** `shut` first (at once, every build), then as needed the boards' file back to `{ "hostedFiles": false }`:

```bash
ssh -i "$D2_DEPLOY_KEY" "$D2_DEPLOY_HOST" "echo '{ \"hostedFiles\": false }' > /home/deploy/d2survivors.example/site.json"
```

and the site rolled back (`deploy/rollback.sh`), which the website's players follow; a desktop app that updated keeps PLAY ONLINE and meets the shut line. Fix forward.

**The old service retired** on 19 Dec 2026 (the owner): its units stopped and disabled on the VPS, its data and backups deleted, and its process, tools, tests and `deploy/deploy.sh`'s check of its `record.ts` and `rules.ts` gone from the repo ([deploy/leaderboard.md](../deploy/leaderboard.md)). The 410 step was never used.

**Each release after** keeps `ONLINE_OPEN` true and goes up as one online update ([Online updates](#online-updates), HOR-7716): `deploy/downloads.sh` checks live answers and puts its simulation, and a `MIN_BUILD` raised goes up with the server in the same restart (`tools/selfhost/update-live.sh --min-build`), never before the installers are staged. `update-live.sh` holds online play with its line while the server changes and opens it once the server answers; a rollback that doesn't answer leaves it held for the owner ([deploy/online.md](../deploy/online.md#shutting-online-play)). **A server change to what calls must carry raises `MIN_BUILD` in that same deploy** (an open run's batches, tail, end and own save actions stay exempt), so pages on the old code are told a new build is out and to reload rather than call without it. **So does a change to what a save holds** (HOR-7765): a `SAVE_VERSION` bump, or a new field in a saved run, a bank or an item, which a page on the old build would take out of the server's save with its next batch ([deploy/online.md](../deploy/online.md#a-release-and-runs-under-way)); a `SAVE_VERSION` bump's online saves are brought up by the server itself, each on its account's next load ([deploy/online.md](../deploy/online.md#a-release-and-runs-under-way)).

## Taking the site down

If Blizzard or another rights holder asks, the project comes down within the hour: [docs/takedown.md](takedown.md) is the runbook. `deploy/takedown.sh` does the server's part in one command, from the user's terminal only, after a typed confirmation, and `--dry-run` prints every step and touches nothing. It puts a one-page notice in place of the site and stops the installers and the desktop app's update feed. It also removes the preview and the private mirror, stops and disables the leaderboard's service, and keeps the releases, unserved, for a later `deploy/rollback.sh <build>`. While the notice is live, `deploy/deploy.sh` and `--preview` refuse to run, and `deploy/rollback.sh` must name a build.

## Desktop-only releases (after the 20 Nov takedown)

**One command runs a live release whole: `deploy/live-release.sh`** ([deploy/live-release.md](../deploy/live-release.md), the runbook: its gates, their times, what players see, and each rollback). It runs `deploy/downloads.sh`, below, as its gate 6, and its dry run first as gate 2's last check. What follows is what `downloads.sh` does.

**Every build's replay kit, at the finish (HOR-9290).** Players' apps replay another build's runs only with that build's replay kit, served by live ([deploy/online.md](../deploy/online.md#players-apps-on-other-builds-replay-kits)). Putting one was a hand step after the release, and after 4 Dec nobody ran it: on 9 Dec five builds had none and about 19,000 replay jobs waited (the owner: "why that is not part of the runbook? you have forgot a million times on the same topic"). So `deploy/live-release.sh` gate 7, and its `--from 7` after the short hold, puts the kit of every build that went out since 20261120.1 (its `build/<id>` tag on origin, this release's own included) that live's `GET /v1/admin/kits` doesn't list (`tools/replay/liveKits.ts put-missing live`), each made from that build's detached worktree on T9 under the release's heavy lock. It asks live again after, and the release stops at gate 7, before the baseline and the pushes, while any build still lacks its kit: no RESULT line says done till every build's kit is served. Nobody has to remember it.

### The server and the apps go live together (1 Dec)

Two rules for every live release that changes the online server (the owner, 1 Dec, after 20261130.3):

1. **Never a new server with old apps for hours.** The server and the installers go live together: `tools/selfhost/update-live.sh` runs only once the release's apps have passed their smoke on the exact commit that ships, and the installers go live inside the same hold. Since HOR-9080 (the short hold, [live-release.md](../deploy/live-release.md#the-short-hold)) the installers are staged before it (`deploy/live-release.sh --skip-server --stage`: gate 6's upload into `releases/<build>.partial`, gate 2's smoke not played again), and the hold is one command, `update-live.sh --min-build <build> --installers <build>`: the server and `MIN_BUILD` in one restart, the installers' rename, then open, about 5 minutes held. A swap that fails puts the installers, the server and `MIN_BUILD` before back together, then opens. (Before it: `--skip-server --to 2`, `update-live.sh --keep-held`, `--skip-server --from 6` inside the hold, about 30 minutes held on 4 Dec.) If anything stops the upload, the server goes back (`d2s-online:rollback`) or `MIN_BUILD` makes old apps update before the new server opens. A server that computes anything from the app's choices (crafts from the run's picks, item rolls, seeded pools) gives old apps wrong results: on 30 Nov the server went up after gate 2, gate 6's smoke then failed, and for over an hour old apps' crafts came out as other items (a Tiara picked, a Quarterstaff given: HOR-8872).
2. **One run of each mode before online opens: the modes gate** (HOR-8981; the owner, 2 Dec: "i dont want to rely on me testing, should be the tests suite enough"). While the update holds online, `node tools/replay/modesGate.ts staging` (`npm run release:modes -- staging`) plays one run of each mode on that server running the release's server build, with the release's own game (its build's name: the tag on its commit, or `D2_BUILD_ID`), loot on, past the hold with the smoke key: Terror, Replay Terror, The Siege, Tools of the Trade (its first wave and pick, then left as The Smith comes) and a Hardcore Terror run, each left by SAVE AND EXIT. No person plays them. Each must end as the server accepts it (never refused, sped or silenced at a batch), keep in the hero's save on the server the loot its mode's rules give (loot credited and banked where it drops all run and in Tools of the Trade, The Smith's item where he fell, nothing owed before a Pit tier's boss, by the build's own Pit switch), and be proven where a replay was asked for it. It prints a PASS or FAIL line per mode and a `MODES GATE` line, and exits 1 on any failure: a mode failed keeps online held and the server goes back. Live can't be played while held (the smoke key's pass through the shut is staging's alone: `online/src/env.ts` `smokeEnv`), so the gate plays the beta's staging server on the box, on the same build, before live's window, by hand from the release's checkout with `.env.deploy` loaded (the AX42 move's dry run 3 did). Until 19 Dec 2026 the candidate's update ran it too (HOR-9552). About 20 minutes on staging (the runs' 14 minutes of play in real time, then the replays' verdicts); 30 seconds locally. Its own proof: `tools/replay/check.ts --only modesgate` passes against the server in Node, and with `--server-fault replay-pit` (30 Nov's server, REPLAY TERROR N held to the Pit's no-loot bounds) fails Replay Terror, refused, and passes the rest (`tests/modesGate.test.ts`). The suite's tests check each rule; only a run checks the modes together against the real server: on 1 Dec every Replay Terror run from 20261130.3 apps was refused at its first batch for seven hours (446 runs on 147 accounts, HOR-8883), from one line the tests never reached.

Since 20 Nov (Activision Blizzard's takedown request) `d2survivors.example` answers 404 everywhere but `/download/` (the desktop app's installers and update feed, `desktop/updates.ts`) and `/api/report` (`deploy/Caddyfile.d2survivors`). The online server (`api.d2survivors.example`, on our own box behind Cloudflare's proxy) isn't the website. So a release is the installers alone (the Mac's two, Windows' and Linux's): `deploy/deploy.sh` can't make one, since it uploads the website and then checks its pages, the old leaderboard and `site.json`, which are all gone. **`deploy/downloads.sh`** does it instead, in this order:

1. It checks the commit: clean, its changelog folded, and a build tag (`desktop:dist` makes it).
2. It checks `release/`: the three feeds (`latest-mac.yml`, `latest.yml`, `latest-linux.yml`) name this build, and every file they name is there with the size and sha512 the feed says (`node deploy/feeds.ts check release <build>`). Both `.dmg`s it names, Apple silicon's and Intel's, must be notarized.
3. It refuses while the full takedown notice is live (`deploy/takedown.sh`).
4. With `ONLINE_OPEN` on, live's `https://api.d2survivors.example/health` must answer as live. The first release with it asks you to type `open`: it reads that from the build live's feed names, since the site's `build.json` is gone.
5. It runs the smoke gate on the game this commit builds (`npm run build`, `tools/smoke.ts`), the same game the installers carry. `--skip-smoke "why"` is for emergencies only.
6. With `ONLINE_OPEN` on, it puts the build's simulation and the sim pack into live's buckets (`tools/replay/bundle.ts put live`), so live's replay box proves the first runs.
   The sim pack it puts is this checkout's `public/d2`. The installed apps play on their own extraction, whose data hash can differ: on 21 Nov the Mac's (classic and D2R alike) was `7196fe865935ef00` and every Windows app's `097cff31d28a0ad8`, and live refused their run starts (426 `build_old`, `why: 'no_simulation'`) until each had a pack. Since HOR-4429 it puts the classic one beside a D2R one. The Windows and Linux apps' extractions differ from the Mac's only in hirelings.json's sound names (`.wav` where the Mac's are `.m4a`; the owner's PC, 16 Dec, D2R and classic), and since HOR-9484 the hash leaves those names out (`hashTexts.ts`), as it does a sound mod's missing ones, so they hash as the Mac's and the release's `public/d2` puts every hash the four kinds of app send. Live's server logs the hash it refuses (`[no_simulation] build … data …`, read with `journalctl -u d2s-online` on the box); `D2S_SERVER_D2=<an app's d2 folder> node tools/replay/bundle.ts put live --pack-only` puts an app's own.
7. It uploads the build as a release of its own. `releases/<build>.partial` is staged from the live release's hard links, and this build's files go into its `download/`, with the website's stable names (`D2-Survivors-Setup-win-x64.exe`, `-mac-arm64.dmg`, `-mac-x64.dmg`, `-linux-x64.AppImage`) beside the versioned packages. The other builds' packages leave it (`release-remote.sh downloads`); their blockmaps stay. Then the `dist` link swaps in one rename, so an app never reads a half-written feed. The line in `deploys.log` says "downloads only".
8. It pushes the build's tag, then purges Cloudflare's cache of the feeds and the stable names: through the API with `D2_CF_ZONE` and `D2_CF_TOKEN` in `.env.deploy` ([takedown.md](takedown.md)), or else it prints the dashboard's Custom Purge URLs. The edge doesn't keep these files (Caddy says `no-cache`), so a purge by hand isn't urgent.
9. It checks what players get (`node deploy/feeds.ts verify`): each feed names the build, both as the apps ask and past any cache; every file a feed names answers with its size; the stable names are this build's (size and last MB); `/` answers 200 with the plain website up (HOR-8691) or 404 with it down, anything else a problem (until 1 Dec it wanted 404, and 20261130.3's gate 6 stopped on that stale warning). With `ONLINE_OPEN` on, live's health answers too.
10. It posts to Discord's #changelog (`deploy/announce.ts`, as `deploy.sh` does), only with `D2_DISCORD_WEBHOOK` in `.env.deploy`: the owner's approved patch notes with `--notes <file.md>` (a **bold** title line, then **bold** section headings and their `- ` lines), else the build's changelog lines. A failed post never fails the release. `--dry-run` says what it would post.

**The short hold's split** (HOR-9080): `--reuse-smoke` plays no smoke where one passed on this very commit and build within 6 hours (its stamp, `release/smoke-passed`, is written by a passing smoke, a dry run's too), said in the output and `deploys.log`. `--stage` runs steps 1 to 6 and step 7's upload into `releases/<build>.partial`, and stops: no swap, no tag. `--swap`, inside the hold (`update-live.sh --installers` runs it): what `--stage` left checked on the server (`release-remote.sh staged`), the rename, the tag, the purge and step 9's checks; no Discord (posted after the open, by `live-release.sh` gate 7); it exits 1 where nothing was renamed, 3 where it renamed and a check after found a problem. `--rehearsal-site <folder>` plays `--stage` and `--swap` on a scratch site on the same server (seeded from live's release by hard links, `release-remote.sh seed`, from the release before the build with one named), staging's buckets, no tag or purge: the morning's rehearsal. `--rehearsal-from <checkout>` takes another checkout's installers and build (a release's worktree), so a branch rehearses the split before it's merged; it plays no smoke or simulation.

It makes no website upload, `site.json`, wiki check, or old leaderboard check. `--dry-run` does every check and the smoke gate, then shows what the upload would add to the live `download/`, which packages would go and the swap. It puts, uploads, swaps and pushes nothing. Before the installers are built it goes on as the build the commit would be, and says what's missing.

**Rollback:** `deploy/rollback.sh` (`--dry-run` first) puts the release before back in one swap, its `download/` with it: the feeds and the installers of the build before. With the pages 404, nothing else changes. A desktop app that already updated keeps the new build (electron-updater never goes back), so online problems are shut first: `npm run online:mod -- shut --env live`.

**21 Nov, the online launch for the desktop app:**

1. **The opening commit**: `ONLINE_OPEN = true` in `src/game/online/opening.ts`, the players' changelog fragment and the opening date, as [Opening day](#opening-day) step 3 says. Then the checks.
2. **The fold and the installers** (on the owner's go for the release): `node tools/changelog.ts release --next --commit`, then `npm run desktop:dist`, `npm run desktop:dist:win` and `npm run desktop:dist:linux` from that one commit, into `release/`. The first of them tags the commit with its build.
3. **The dry run**: `deploy/downloads.sh --dry-run`. It must end "nothing put, uploaded or changed" with no check failed. Its smoke gate takes minutes.
4. **Live's online server** (the owner's terminal, if it isn't up): deployed shut ([deploy/online.md, Live](../deploy/online.md#live)). `curl -s https://api.d2survivors.example/health` says `"environment":"live"`.
5. **The release** (the owner's terminal): `deploy/downloads.sh`. Type `open` when it asks. It ends "the three installers and feeds are live, checked".
6. **Online opens** (the owner's terminal):
   ```bash
   npm run online:mod -- open --env live --reason "opening day"
   ```
   Then check it: an installed app updates to the build and shows PLAY ONLINE; a sign-in with a real email to `hello@d2survivors.example`; a run, proven (`npm run online:mod -- replays --env live`); the account deleted.
7. **After**: the branch pushed (the script pushes the tag), and the shipped tickets closed. The wiki's stamp and the skill chart don't apply.
8. **Players told:** the patch notes in #changelog (step 10 of `deploy/downloads.sh`; on 21 Nov posted by hand after the release, as it then posted nothing), and the owner's own Discord post.

Opening day's step 6 (the boards on the website) was the website's, and doesn't apply. If it goes wrong: `shut` first, then `deploy/rollback.sh` for the installers, and fix forward.

## The wiki

The wiki at `/wiki/` (HOR-3880) explains the game to players: a page per class, skill and passive, the Terror tiers, and written pages of rules (`src/wiki/pages/`). Every build writes it from the game's code (`tools/wiki/extract.ts`, [The site's pages](#the-sites-pages)), so its generated parts are always the build's game. The written rules are text, and text goes stale; these steps keep each release's wiki true.

- **Each written page names the code its rules explain and the commit it was checked against** (`covers` and `checked`, `src/wiki/pages/types.ts`). `npm run wiki:stale` lists the pages whose covered code differs from that commit, each with the files that changed.
- **The ticket's commit writes its wiki (HOR-4598).** A commit that adds or changes a changelog fragment (`changes/<ticket>.json`) changes something players see, so whoever made it says it on the wiki, in the same commit. Before a Claude session's `git commit`, the commit hook (`tools/docs/hook.ts`, through `tools/wiki/ask.ts`) refuses once a commit with a fragment and no written page (`src/wiki/pages/`), naming the pages whose `covers` the commit changes, or saying none does: a rule in code no page lists is one the stale check below never sees. Fix the page and commit it with the change, or say why it holds on a line of its own: `Wiki: items.ts still holds (only the box's wording changed)`, `Wiki: none (a desktop-app fix)`. The release's fold, which removes the fragments, isn't asked.
- **In this repository every page starts stale.** Their `checked` commits belong to the original history, which isn't here, and they were already due a reading when the project was handed on. Read each against the code it covers, then mark it.
- **Before a release, the stale pages are rewritten.** For each, read the page against its changes (`git diff <checked> -- <covered file>`), fix every rule the change made wrong or left out, then `node tools/wiki/stale.ts --mark <page file>` sets its `checked` to HEAD; commit it with the release. A page whose code changed in a way its rules don't touch is marked too.
- **`deploy/deploy.sh` refuses a live release while any page is stale** (`node tools/wiki/stale.ts --check`); a `--dry-run` only lists them. The preview doesn't check.
- **"Changed this build"** (`/wiki/changes/`) lists every line of the wiki that differs from the last release's: a skill's level line, a required level, a modifier, a Terror number, a written rule, each as it was and is now (`src/wiki/snapshot.ts`). It compares with `src/wiki/published.json`, which `node tools/wiki/stamp.ts <build>` writes after the deploy, on main; commit it. Before the first stamp the page says there's nothing to compare yet.
- **The smoke gate** opens the wiki's front page, a skill's page and the Terror page in both layouts ([The smoke gate](#the-smoke-gate)).
- **Search engines:** each build writes `wiki/sitemap.xml` with every wiki page, which `robots.txt` names beside the site's own sitemap.
- **The first release with the wiki** retires the two claude.ai pages it replaces: the skill chart and Terror Waves are republished to their same links as a short page pointing to `/wiki/skills/` and `/wiki/terror/`, the Discord's pin moves to `/wiki/` (the user's to post), and [The skill chart](#the-skill-chart)'s steps stop.

## The skill chart

The community's reference for every class's skills, evolution paths and their requirements, each skill's and passive's line at every level with its recharge and synergies, each skill's modifier options (HOR-2581) and how modifier points drop, in English and Korean, with the in-game skill tree: https://claude.ai/artifact/YOUR-SKILL-CHART, pinned in the Discord (HOR-1260). It shows the live game, so it changes only when a release that changes skills goes live, never for work still on a batch branch.

- **After every live deploy,** run `npm run skill-chart` on main. It rebuilds the page from the game's code into `tools/skill-chart/out/`, which git ignores because the art is Diablo II's, and checks it without a browser. Then it says whether the page differs from the published one, recorded in `tools/skill-chart/published.json`.
- **What's new:** the page lists, class by class, what changed since the published version: skills, passives and modifiers added, removed or renamed, required and max levels, evolutions, and the level-1, max-level and modifier lines, each as it was and is now. It compares against `tools/skill-chart/published-data.json`, the published page's text that `--stamp` writes (`snapshot.ts`). The list is left out of the page's hash, so stamping it empty is no change to republish.
- **If it says CHANGED,** publish it to the same link, so a pinned link keeps working. The first one was a claude.ai artifact, updated by a Claude session:
  1. Read the artifact first (the Artifact tool's `read`, with the link).
  2. Publish with `url` set to the link, `file_path` the page the tool names, and `files` mapping each `art/*.webp` it lists to its file in `tools/skill-chart/out/`.
  3. Run `npm run skill-chart -- --stamp <the version the publish gave>` and commit `published.json` and `published-data.json`.
- **Never a new link.** A publish without `url` makes a separate page the Discord doesn't know.
- **What it needs:** ImageMagick (`magick`) and `cwebp` for the art, and the game files in `public/d2`.

## The rhythm

- **Releases:** about one or two a day, from main: merge, run the checks, fold the changelog, build the installers (`npm run desktop:dist`, `npm run desktop:dist:win`, then `npm run desktop:dist:linux`), then `./deploy/deploy.sh`. The deploy folds the changelog itself if that hasn't been done. But the installers must be built after the fold: `desktop/dist.ts` refuses to build while fragments wait.
- **Hotfixes:** any time, through the same gates. Use a ticket branch and its targeted check if it touches pacing, then the checks, then the smoke gate in the deploy. Roll back first if players are hurting meanwhile.
- **Batches:** an integration branch gets its checks and a pre-release review of its diff (breaking changes, saves, the online server), then a preview and the user's playtest, then one merge to main and a release.
- **After a deploy:** `rm -rf dist`. Then get the changelog's release commit into `main`; the deploy pushes its tag itself. This repository's `main` takes changes only through a pull request: push the commit on a branch and merge it with a merge commit, never a squash, so the build's tag stays in `main`'s history. A direct push is refused, the one in `deploy/live-release.sh` gate 7 included. A fork without that rule can push `main`. Then `node tools/wiki/stamp.ts <build>` and commit `src/wiki/published.json` ([The wiki](#the-wiki)), and `npm run skill-chart`, republishing the chart if it changed (above), until the wiki's first release retires it.
