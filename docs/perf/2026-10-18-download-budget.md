# What a website player downloads: 2026-10-18 (HOR-706)

The VPS is bandwidth-bound: 7.7 TB of its 20 TB month went out in about five days, about 4.5 TB a day, almost all of it first-time players downloading `d2/`. A 36-second window of Caddy's log had 748 players and 1.78 GB: sprites 1.15 GB (13k requests), music 0.22 GB (107), sounds 0.20 GB (15k), frontend 0.11 GB, scenery 0.10 GB. Art fetches took a 2 s median and a 28 s p95. A CDN (Cloudflare) is being set up in front of the site in parallel; this note is about the bytes themselves.

## How it's measured

`node tools/perf/downloads.ts` (new) builds the site as it ships (production bundle, `index.html` with the `d2/` folder hashes and WebP folders), serves it the way Caddy does (`tools/perf/serve.ts`: HTTP/2, the Caddyfile's `Cache-Control` lines, 304s, zstd for what `encode` compresses) and plays one session from an empty cache in one muted headless Chrome (`--mute-audio`, Mac GPU). Bytes are counted from the DevTools protocol's Network events (each response's `encodedDataLength`, headers included; a streamed track's `dataReceived`), and the server's own log is printed beside them as a check.

The session, on `?smoke&god` with `Math.random` seeded (seed 1), desktop 1280×800:

- **title**: the page to its title (`d2s:title`) and what loads behind it;
- **menu**: Enter, the main menu;
- **campfire**: Single Player, the campfire;
- **act1 0-1 min**: the first hero (the Amazon) lit, picked and started, the loading screen and her first minute, played in real time by the balance harness's driver (kiting, first card each time);
- **act1 rest**: the rest of Act I, through Andariel and the portal, stepped as the harness steps it but held to at most 6 times real time (`--pace 6`), so each act's art has a player's time to stream in;
- **act2 … act5**: each act from its arrival to the next one's; Act V to Baal's screen.

A session is still a little random (art arriving sooner or later shifts what comes when), so single acts move by several MB between runs; the session total moves less. Two runs of the unchanged build, with different seeds, came to 204.7 and 207.5 MB.

**Music is not measured well here.** Headless Chrome's media pipeline cancels a track's download once it has buffered enough and fetches the rest as it plays, so with acts a minute long at `--pace 6` a track's bytes depend on when the act ended (one run got all of Act II's 3.6 MB track, the next 0.1 MB). A player spends 6 to 7 minutes in an act and gets the whole track: the title's 0.9 MB, then 4.3 (Act I), 3.6, 4.2, 2.9 + 1.4 (Diablo), 3.7 + 2.4 (Baal), about 23 MB for a whole run. The tables give totals with and without music.

## Before (main at 869d00f)

| Phase | MB | requests | over the network | 304 | without `?h=` |
|---|---:|---:|---:|---:|---:|
| title | 3.24 | 296 | 296 | 0 | 0 |
| menu | 1.19 | 17 | 17 | 0 | 0 |
| campfire | 0.78 | 14 | 14 | 0 | 0 |
| Act I, first minute | 18.66 | 546 | 544 | 0 | 0 |
| Act I, the rest | 25.88 | 706 | 481 | 0 | 0 |
| Act II | 43.94 | 1064 | 658 | 0 | 0 |
| Act III | 31.38 | 897 | 519 | 0 | 0 |
| Act IV | 32.60 | 587 | 307 | 0 | 0 |
| Act V | 49.80 | 1029 | 492 | 0 | 0 |
| **session** | **207.46** | 5156 | 3328 | 0 | 0 |

A full Act I is 44.5 MB. Where it went, over the session:

- **Monster sheets: 136.4 MB (66%).** The MonsterBank is lean: of 239 looks it fetched, 3 were never worn by a monster. What's big is the art itself: 222 looks worn across the five acts. 730 of the pages (77 MB as WebP) are another page in other colours: D2 draws its variants (a Fallen and a Carver, a super unique and its kind) from one DCC through different colour maps, and the extractor wrote each as its own sheet.
- **Sounds: 20.8 MB in 1563 requests**, 14.1 MB of them the monsters' (each look's sound set comes and goes with it).
- **Music: 18.3 MB measured**, about 23 MB for a player (above).
- **Scenery 10.4, monster missiles 4.1, frontend 3.5, floor tiles 2.4, the hero's gear layers 2.4 MB.**
- **The stand-ins: 5.8 MB in Act II.** When any monster spawned before its own look was in, the game fetched every hand-tuned stand-in (`units.json`: Andariel's, Duriel's, Diablo's, Baal's sheets and nine more) to draw it as one. On a saturated link looks are late more often, so more players paid this, which saturates the link further. `/d2/sprites/units/andariel-DT.webp` (793 KB) in the log is one of them.
- **Fetched ahead, never used.** At the start of every run: Act II's lights and shrines (`scenery/act2-0`), the later acts' smiths' lines, and all of the class's skill sounds (0.9 MB) though a run starts with one skill. During every act boss fight: the next act's opening monsters (3 to 4 MB) and its first area's floor and scenery, which a hero who falls to the boss, or leaves, never sees.
- **The menus:** the title's 3.2 MB (the bundle, fonts and interface, the title art, item icons, the first area's scenery behind it), the menu's 1.2 MB (its art, the title music, every campfire hero's idle and lit loops), the campfire's 0.8 MB (the lit hero's walk). A mouse swept across the campfire lit every hero it passed, which fetched each one's walk-out (about 0.6 MB a hero).

### Cache headers

Not one request the game made in the session went out without its folder's `?h=` hash: every `d2/` URL comes from `d2Url` (src/game/d2url.ts), which adds it, and the WebP twins are only ever asked for under it. Every response was a 200 from an empty cache with `public, max-age=31536000, immutable`, so a returning player revalidates nothing. The bare URLs in Caddy's log (`/d2/sprites/units/andariel-DT.webp`, `/d2/sounds/item/cap.m4a`, served `no-cache`) are not the game's. The likeliest source is `npm run fetch-d2`, which every cloud session runs to mirror `d2/` (665 MB, more with `--all`), and which asked for every file bare. Pages open from before the hashes (HOR-196), and bots, are the rest.

## What changed

1. **Monster pages that are another page in other colours load from that page** (`tools/recolor.ts`, `src/game/recolor.ts`). The website's build finds, among the indexed monster pages of the same size, those where each colour of one always meets the same colour of another, pixel by pixel. For each, it writes the base page and the palette that turns it into the variant into `d2/recolors/<look>.json`, and `index.html` lists the looks. The game then loads such a page as its base's PNG with that palette put into the PNG's PLTE and tRNS, which the browser decodes like any PNG: the same pixels to the bit (checked in the build, in `tests/recolor.test.ts`, and in Chrome against 40 variants' own WebP twins, 0 pixels different). A base loads as that PNG for its own look too, so one download serves both. Finding them reads every monster page (about 45 s), so the table is cached in `node_modules/.cache/d2-recolors` under the monster folder's hash. Without the list (the dev server, the desktop app, a preview on a server without the files) every page loads as its own file, as before, and a recolour that fails to load falls back to the page's own file.
2. **Stand-ins one at a time** (`assets.ts` loadStandIn): a monster whose look is late fetches only its own kind's stand-in, not all of `units.json`.
3. **Nothing of the next act before its boss falls** (`stage.ts`, `Game.ts`, `scenery.ts`): the next act's opening monsters, its first area's floor and scenery, and its lights and shrines start loading as the boss falls, while the portal opens and waits, or behind the loading screen. Before, the monsters came during the boss fight and the lights at the act's start.
4. **The class's skill sounds skill by skill** (`classes/art.ts`): the first tier's with the run as before, every other skill's when a card offers it or the build has it, with its art, before it can be cast.
5. **The later acts' smiths' lines with their portals**, not with every run.
6. **No music while it can't be heard** (`audio.ts`): muted, or the music slider at 0, no track streams; the wanted one starts when it can be heard again.
7. **The campfire fetches a hero's walk-out once she has been lit for 0.3 s**, not as a mouse passes over her. A pick before then fetches it at once, as a pick of an unlit hero did.
8. **`fetch-d2` asks for each file under the site's `?h=`** (read from its `index.html`), so a cloud mirror gets the immutable, CDN-cacheable copy players get.

What I left alone, and why:

- **Bundling sounds.** 1563 requests a session, about 13 KB each, on one HTTP/2 connection: their headers come to well under 1% of the bytes. A bundle would hold back each sound until the whole bundle is in and would undo the bank letting a look's sounds go with it. The request count is the CDN's to absorb.
- **Music streaming at its play rate.** The `<audio>` element buffers a whole track within its first minute (4.3 MB for Act I's), but a player in the act hears most of it: the tracks are 8 minutes and already 22 kHz at 71 kbit/s (HOR-201). Fetching only what's about to play would need fragmented MP4 through Media Source Extensions: a re-encode of the music and a new player. It's worth it only for players who leave in the first minutes.
- **Oversized sheets.** None: monsters load only the modes their type plays (bestiary.ts `modes`), all 8 or 16 directions are drawn, and the WebP twins are lossless at `-z 6`, within 1% of `-z 9`.
- **The gear `.bin` files** are deflated palette indices at zlib level 9: gzip and brotli make them 0.1% *bigger*. Caddy doesn't compress `application/octet-stream`, which is right for them.
- **WebP twins** were used everywhere they exist: every PNG folder of the live site's has its twins, and the session before fetched no PNG at all (after: only the recolour bases).

## After (branch hor-bytes)

| Phase | MB | requests | over the network | 304 | without `?h=` |
|---|---:|---:|---:|---:|---:|
| title | 3.24 | 296 | 296 | 0 | 0 |
| menu | 1.19 | 17 | 17 | 0 | 0 |
| campfire | 0.78 | 14 | 14 | 0 | 0 |
| Act I, first minute | 17.93 | 506 | 500 | 0 | 0 |
| Act I, the rest | 23.71 | 754 | 487 | 0 | 0 |
| Act II | 25.83 | 1121 | 591 | 0 | 0 |
| Act III | 34.05 | 1010 | 523 | 0 | 0 |
| Act IV | 19.27 | 575 | 266 | 0 | 0 |
| Act V | 38.53 | 1031 | 439 | 0 | 0 |
| **session** | **164.54** | 5324 | 3133 | 0 | 0 |

### Before and after

| Phase | before MB | of it music | without music | after MB | of it music | without music |
|---|---:|---:|---:|---:|---:|---:|
| title | 3.24 | 0.00 | 3.24 | 3.24 | 0.00 | 3.24 |
| menu | 1.19 | 0.07 | 1.13 | 1.19 | 0.07 | 1.13 |
| campfire | 0.78 | 0.00 | 0.78 | 0.78 | 0.00 | 0.78 |
| Act I, first minute | 18.66 | 4.33 | 14.33 | 17.93 | 4.33 | 13.60 |
| Act I, the rest | 25.88 | 0.00 | 25.88 | 23.71 | 0.00 | 23.71 |
| Act II | 43.94 | 3.08 | 40.86 | 25.83 | 0.07 | 25.76 |
| Act III | 31.38 | 3.83 | 27.55 | 34.05 | 2.30 | 31.76 |
| Act IV | 32.60 | 1.46 | 31.14 | 19.27 | 0.16 | 19.11 |
| Act V | 49.80 | 5.57 | 44.22 | 38.53 | 2.44 | 36.10 |
| **session** | **207.46** | 18.33 | **189.13** | **164.54** | 9.35 | **155.19** |

Without music, a whole run is **18% smaller** (189 → 155 MB), and with a player's 23 MB of music about 212 → 178 MB (-16%). Single acts move with the session's randomness (Act III's monsters came later in the after run); the session total is the figure to compare.

| What | before MB | requests | after MB | requests |
|---|---:|---:|---:|---:|
| monster sheets | 136.44 | 1099 | **108.83** | 773 |
| sounds | 20.79 | 1563 | 20.66 | 1549 |
| music (measured) | 18.27 | 7 | 9.28 | 7 |
| scenery | 10.43 | 76 | 9.91 | 74 |
| stand-ins | 5.79 | 27 | **0** | 0 |
| monster missiles | 4.12 | 71 | 4.12 | 71 |
| frontend | 3.51 | 50 | 3.51 | 50 |
| floor tiles | 2.39 | 34 | 2.39 | 34 |
| hero gear layers | 2.35 | 75 | 2.35 | 75 |
| recolour tables | — | — | 0.11 | 173 |
| the rest | 3.37 | 326 | 3.38 | 327 |

The intermediate runs, each from an empty cache: changes 2 to 7 alone, 200.2 MB; with the recolours but each base fetched twice (its WebP for itself, its PNG for its variants), 185.9; with the bases as PNG, 164.5.

The menus and the first minute hardly change: they were already lean (HOR-196, HOR-201), and the first minute's biggest piece is Act I's track. The stand-ins' 5.8 MB, gone here, came in one act of this run; how often a player paid it depended on how often a look was late, which is most often on the saturated link.

## Caddy (proposed in `deploy/` only, not applied)

`deploy/Caddyfile.d2survivors`'s rule for a `d2/` URL without `?h=` goes from `no-cache` to `public, max-age=0, s-maxage=600, must-revalidate`. Browsers still revalidate such a URL every time, as now (the game never asks for one; it guards against pairing new code with an old file). A CDN in front may keep it 10 minutes, so a burst of bare requests (a cloud mirror, a bot) reaches the VPS at most every 10 minutes per file. The hashed rule (`immutable`, a year) is unchanged and already covers everything the game requests.

To apply it, the owner runs `deploy/update-site.sh --dry-run <rev>` and then `deploy/update-site.sh <rev>`, where `<rev>` is the commit whose `deploy/Caddyfile.d2survivors` is live (docs/release.md).

## Rerunning it

```bash
node tools/perf/downloads.ts --json before.json           # builds the site itself; --dist dir measures a build
```

It waits while the machine has more than 6 headless Chrome processes, and takes about 8 minutes.
