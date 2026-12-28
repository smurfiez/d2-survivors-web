# Performance: the MonsterBank in real play, and a faster start to a run (HOR-201)

This covers three of HOR-201's follow-ups from [2026-10-14](2026-10-14.md) (HOR-196): the MonsterBank's peak, its lookahead, and the first frame of a run. The other two need the Mac or the VPS and are still open on HOR-201: music bitrate and streaming (it needs a listening test), and server bytes per visitor (`deploy/stats.sh`).

## How it's measured

The measurements ran in a cloud session, not on the Mac:

- a 4-core Linux VM shared with other agents (load average 1 to 8);
- headless Chrome on SwiftShader, not a GPU;
- `public/d2` mirrored from the site without its WebP twins, so images are PNGs (about 16% larger than what the site serves).

Absolute times are not comparable with the 2026-10-14 Mac numbers. Before and after were measured the same way, back to back.

- **Real play** is `tools/harness/kite.ts --god --pick smart`: a full run, Act I to Baal, played as a person would. The harness waits whenever monster art is still loading, as a player's real time would let it arrive, so every look the bank asks for (the lookahead included) is in before play goes on. That is the most the lookahead can fetch.
  - The runs were a Sorceress and a Necromancer on the desktop. Each takes 2 to 3 minutes of wall clock.
  - The page's `game.bank.stats` gives the numbers. It's the new `BankTally` (`src/game/bankTally.ts`): the looks the bank fetched, those let go again with no monster ever wearing them, and the bank's peak in each act.
  - Bytes are decoded RGBA, from the look index. A stay counts each time a look comes into the bank, so a look dropped and asked for again counts twice. A second fetch is a cache hit on the web, since `d2/` URLs are immutable.
- **First frame** is a cold `?class=sorceress&god` on the perf server (`tools/perf/serve.ts`) at Fast 4G with the CPU slowed 4×.
  - `d2s:run` is the run's first frame.
  - The run is "under way" once its opening monsters are in and the world clock starts. The page now marks that moment `d2s:play`. Before this change it was read by polling `game.world.time`.
  - "Bytes before the first frame" are the responses whose requests started before `d2s:run`.
  - `npm run perf -- --only load` now reports `d2s:play` too.

## 1. The MonsterBank's peak

The 400 MB in 2026-10-14's session was the stepped clock's: each minute's monsters arrived while the last minute's were still on screen. It wasn't rerun here. In real play the bank stays close to its ~250 MB design (`LOOK_BUDGET` 225 MB of looks, plus 15 to 20 MB of monster missiles). The exception is a Necromancer, whose revived monsters hold looks from areas the act has moved on from.

Peak decoded MB in each act, real play:

| run | Act I | Act II | Act III | Act IV | Act V |
|---|---:|---:|---:|---:|---:|
| Sorceress, before | 236 | 250 | 231 | 241 | 244 |
| Sorceress, after | 225 | 242 | 231 | 240 | 246 |
| Necromancer, before | 224 | 270 | 244 | 252 | 255 |
| Necromancer, after | 231 | 298 | 250 | **319** | 272 |
| Necromancer, a third run | 224 | 296 | 242 | 274 | 251 |

The "after" builds don't change what the bank holds. The runs differ only in their randomness. The third Necromancer run recorded what the bank held at its peak:

- **Sorceress, Act II at 250 MB.** The act required 233 MB: Duriel, Kaa the Soulless and the field's next 15 seconds. Another 2 MB was still drawn, and the rest was missiles.
- **Necromancer, Act II at 296 MB.** The act required 211 MB. His revived monsters held 59 MB of looks from earlier areas (Sand Maggot 23, Swarm 17, Scarab 12, Vulture 7). Monsters backing off and bodies on the ground held another 12 MB.

At every peak the extras had already stopped: the bank's demand was exactly what the act required. So the extras are already capped, and nothing at the peak could be cut without dropping art on screen or art due within 10 seconds, which a monster would then lack. **The bank's budget is unchanged.** The Necromancer's case changes which bodies Revive can raise, and that's a design call, so it's **HOR-308**.

## 2. The MonsterBank's lookahead

The question was how many looks the bank fetched for a minute that never came.

| run | stays | decoded | unused (no monster wore it) | of which only asked for ahead |
|---|---:|---:|---:|---:|
| Sorceress, before | 241 | 3758 MB | 4, 34 MB (0.9%) | not tallied |
| Sorceress, after | 242 | 3768 MB | 5, 47 MB (1.2%) | 0 |
| Necromancer, before | 244 | 3753 MB | 14, 79 MB (2.1%) | not tallied |
| Necromancer, after | 241 | 3740 MB | 7, 68 MB (1.8%) | 1, 10 MB |

- **On the web (desktop browser), the lookahead wastes next to nothing.** At most one look per run was fetched only ahead and never worn. **The 25-second lookahead stays** on the web and in the desktop app.
- **Four looks were required and never worn in every run**: `griswold`, `maggotqueen1`, `fetishblow4` and `councilmember2`. They are super uniques' kind looks that come beside the super unique's own colours, 34 to 47 MB decoded a run. That is `demandType`, not the lookahead, and it's **HOR-309**.

## 3. The first frame of a run

Before, on a cold `?class=` at Fast 4G, two things shared the line with what the first frame waits for (the class's art and gear):

- **About 1 MB of the class's sounds** started with that art: all 30 of the Sorceress's skills' sounds (665 KB), her hits and her lines.
- **The shrines' effects and the red portal (about 520 KB)** loaded with the first area's scenery.

Two more shared it with the opening monsters the run then waits for:

- **About 1 MB of those monsters' sounds**, as each monster's sounds came with its look. The look manifests the opening waited on took 2 s, queued behind those sounds.
- **The run's own sounds** (level-ups, pickups, item drops, barrels and shrines), plus Act II's lights (168 KB).

### What changed

**A run's opening holds the loads it can do without** (`src/game/deferred.ts`). The `opening` queue is held from the page's start (a `?class=` link goes straight into a run) and again as each run starts (`Game.startClass`). Once the run's opening monsters are in (`Game.update`, where `d2s:play` is marked), it releases what it held, in order. Everything still loads in full. Between acts nothing is held, as before. What it holds:

- **The class's skill sounds**, except the starting skill's (`classes/art.ts`). The hero's own hits and death, her lines and her summons' sounds still come with her art, so nothing she can do in a run's first seconds is silent. The rest arrive seconds later, long before a level-up offers another skill.
- **The run's shared sounds** (`stage.ts`, `loadRunSounds`).
- **Monster and monster-missile sounds during the opening** (`monsterBank.ts`). They now follow their art instead of coming beside it. After the opening they stream as before.
- **The shrines' effects and the red portal** (`scenery.ts`, `loadSceneryMissiles`; `assets.ts`). Nothing in the first frame draws them. A missile the class has already put in `world.art.missiles` (the Sorceress's own Fire Ball) is kept, not overwritten.
- **The next act's lights** (`Scenery.setAct`). They're for when the act boss falls, minutes later.

**Scenery pages stay as they are.** Of the scenery the first frame loads, the area's own set (`moor-0.png`, 646 KB) and the act's lights (`act1-0.png`, 152 KB) are what the first frame shows. Deferring them would show the Blood Moor without its trees for a moment. Trimming a page to the props an area actually uses needs a re-extraction, which is the Mac's work.

### Before and after

Cold `?class=sorceress&god`, Fast 4G, CPU 4× slower, on this VM:

| | before | after |
|---|---:|---:|
| first frame (`d2s:run`), median | 9.5 s (6 runs: 9.3 to 9.9) | **8.5 s** (6 runs: 8.4 to 9.2), −1.0 s |
| under way (opening in), median | 15.9 s (3 runs: 15.4 to 20.2) | **13.4 s** (6 runs: 12.3 to 15.0), −2.5 s |
| bytes before the first frame | 6.6 MB, 474 requests | **4.9 MB, 337 requests** |

`npm run perf -- --only load --runs 1 --swiftshader` on the after build gave a run's first frame on Fast 4G at 8.4 s cold and under way at 13.3 s. Its title budgets failed on this VM: PNGs, SwiftShader and the shared CPU. The title's loads aren't touched here.

The pixels and sounds are the same once loaded. A sound that is played before its file is in is skipped, as before.

## Left for the Mac and the VPS (still open on HOR-201)

- **Music** (72 kbps AAC, 41 MB of a full run): a lower bitrate needs a listening test against D2, and streaming instead of preloading should be measured on the real site.
- **Server bytes**: Caddy's bytes per visitor before and after HOR-196 (`deploy/stats.sh`, plus a size field in it).
- **The first frame on the Mac's GPU, with WebP**: rerun `npm run perf -- --only load` there to get numbers comparable with 2026-10-14.

## Filed

- **HOR-308**: a Necromancer's revives push the MonsterBank to 300 to 320 MB.
- **HOR-309**: four super uniques' kind looks are fetched every run and never worn.
- **HOR-310**: scenery's 21 sounds are separate copies of files under `sounds/` (404 KB fetched twice).

HOR-309 and HOR-308 are followed up in [2026-10-15-monsterbank-waste](2026-10-15-monsterbank-waste.md).
