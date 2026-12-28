# The chaos sweep, 2026-11-17

HOR-8181 (Urgent, beta). The first sweeps of the chaos harness ([replay.md](../reference/replay.md#the-chaos-harness), `tools/harness/chaos.ts`): honest online runs in a real headless Chrome (Playwright's Chromium 1243, SwiftShader, a 4-core cloud VM), the game's own online page against the Worker in Node and the replay service on this checkout, under a browser's trouble; each run's replay set against its page at its checkpoints and at every tick. Every cause found before this was page-only state reaching the simulation ([the 17 Nov audit](2026-11-17-replay-determinism.md)); the question here is what else a real browser's page does that its replay doesn't.

Base: origin/batch/next at 9fdc5a86f (the HOR-8171 merge). The extraction is the beta's (`/next/d2/`): the live site's `d2/` lacks `timings.json`, and a page there hashes the dev server's HTML in its place (refused `no_simulation` at every ticket).

## What was played

Each sweep is every class on Normal, Terror 1, Terror 50 and Terror 150 (sweep 1 stopped before Terror 150, below), a page each, each page with three of the twelve stresses (seeded, one in turn), on a desktop (a mouse). A page's first run plays 60 world seconds; CONTINUE, a REPLAY, a second offer, PLAY AGAIN or a hero switch follow where its stresses say.

### Sweep 1 (seed 1)

30 runs on 21 pages (Normal, Terror 1, Terror 50 but its Sorceress):

- **24 proven, every tick the same as the replay's** (1,176 to 2,347 ticks each), under every stress: art late, in a random order and never, a lighter start, the tab hidden 3-20 s, the CPU throttled 3-6×, frames skipped (stalls of 0.3-2.5 s), the character screen with its item previews, the mercenary's panel, the skill tree and the Esc menu, taps and clicks on the field, CONTINUE, a tier's REPLAY and a second offer.
- **1 parted: p008**, a Terror 1 Amazon of Act I on a desktop (screens, art late, the tab hidden): refused at batch 7 ("the world's checksum differs from batch 7's (monsters)"), the traces parting at tick 2320 in the monsters, persistently, the generator and the kills the same. Fixed (below).
- **4 pages played no run** (art-never on p006, p010, p013, p019): a front-end picture refused, D2's menus didn't load and the plain class select stood in (Game.ts, HOR-2524's fallback), which never opens an online page's camp. The harness's stress, not a divergence: art-never now spares `frontend/`, `ui/` and `town/`. Filed as HOR-8196 (Low), since an online tab whose menus fail stands outside its camp.
- **1 lost to the harness:** a commit made mid-sweep had the service replay HEAD while the pages played the commit before ("the run was played on build 9fdc5a86f, and this replay plays 51b2cb0e1"). The harness now notes HEAD and stops when it moves.

## p008: a tainted page held no Rakanishu

Reproduced with `--detail` (each tick's full detail on both sides, each monster's every field on the tick it's born): twice of two pages, a Terror 1 Amazon of Act I, the traces parting at the tick a Fallen pack's leader was born (ticks 2043 and 2242), the leader far off at (-2720, -2903), his mode, timing, life and place the same: `monster 98 born: (none) / questHeld=true`. He was Rakanishu, and the replay held him for the Search for Cain (`cainSearch.ts` `SearchWatch`: the Amazon's hero holds the Key to the Cairn Stones) where the page didn't.

The page counted for no quest of Cain's: a run begun on a page that doesn't count offline is tainted (`Game.ts` `tainted`, `quests.ts` `cleanPage`: a dev build, a play parameter in the address, a browser under automation), and a tainted run holds no Treehead or Rakanishu and drops no shard. The replay always counts (`play.ts` sets `harnessCounts`). The harness's page is a dev build, so its runs were tainted; a player's page is tainted by a play parameter in its address (`?t=`, `?class=`, `?god`... which `cleanPage` flags on a release build too) or a browser under automation. Such a player's honest run in an Act I of the Search's guardians parts at the guardian's spawn, or at a shard.

**Fix** (lockstep only: online runs; offline is as before): an online run is never tainted by its page (`Game.ts` `reset`, `!this.onlineRun &&`). **Test:** `check.ts --only tainted` (in `tests/replayService.test.ts`): the Amazon's hero, tier 1 rolled till an offer is Act I's, played on the harness's dev page left uncounted (`onlinePlay.ts` `counts: false`) till Rakanishu stands. Before: "Rakanishu not held; refused at act 2 tick 2279: the world's checksum differs from batch 10's (monsters); parts at tick 2223 (monsters)". After: "Rakanishu held; proven, acts 1,2; every tick's checksum the same (2099 of 2100 traced)".

### Sweep 2 (seed 2)

Pages 1-10 on 01f368ca7 (the taint fixed) with `--detail`; pages 11-28 resumed (`--from 11`) on 96f18d0b6 (the scenery fixed too), without it: a Terror Druid's full trace, about 250 MB, came back from the page as one DevTools answer too large to arrive, and the sweep waited on it (the harness now reads a trace in 4 MB slices).

Pages 1-10, 19 runs:

- **16 proven, every tick the same**: hero switches on one page (an Amazon then an Assassin, a Druid then a Necromancer, a Necromancer then a Paladin), CONTINUEs, a Terror 1 REPLAY, second offers, the character screen and item previews, a hidden tab, late and random-order art, taps.
- **2 parted: p003**, a Normal Barbarian under art-never, CONTINUE and skipped frames, and its CONTINUE: each refused at batch 2 with her place and the generator apart, the traces parting at tick 1 (the clock, the monsters, the field). Fixed (below).
- **1 never ended on the server: p002**, a desktop's Normal Assassin under a throttled CPU (3-4× for stretches): the bot played its 60 s, then SAVE AND EXIT took 90 s and the run's end never came back answered, so no replay played and nothing was proven or refused. The harness now says what state the page left from and what the run had sent; not seen again (below).

## p003: a scenery page the boot never got

With `--detail`: the replay made a chest's kickable prop (an enemy of kind `container`, `scenery.ts` `updateContainers`) at tick 1 that the page never made. Bisected in Node (`bench.ts` replaying the job with `D2S_FILE_REFUSED` set to halves of the 38 scenery files the page's seed refused): `scenery/moor-1.png` alone, the Blood Moor's second atlas page, makes the replay match the page at every one of its 2,147 ticks. Probed: with it refused, the area's cells were laid with no set at all (`cells 170, sets [null], placed 0`); with it, the Blood Moor's 396 pieces and the chest.

The page loads Act I's lights and shrines and its first area's set as it boots (`scenery.ts` `loadScenery`), before any run, outside lockstep: a load that waits on the pictures (`readAct`, `readSet`) and, when one never comes, leaves `null` in the cache. A lockstep run reused the cache (`loadAct`, `loadSet`) and laid the area with no scenery: nothing in her way, no chest, no shrine or light. The replay's page had every picture. A player meets it when a scenery page fails four times at boot (`d2Fetch.ts` `D2_TRIES`): a bad line or a blocked file, and the run's first act parts at once. Act I's own page (`scenery/act1-0.png`, its lights and shrines) does the same.

**Fix** (lockstep only): a lockstep run builds an act's, a set's or a room's numbers whenever the cache holds none (`loadAct`, `loadSet`, `loadRoom`, `isReady`), and an earlier load landing later never writes over them; offline is as before. **Test:** `check.ts --only scenerylost` (in `tests/replayService.test.ts`): a clean Barbarian on a page that never gets `moor-1.png` nor `act1-0.png`, its replays every file. Before: "refused at act 1 tick 465: the world's checksum differs from batch 1's (monsters, field; monsters 20 sent, 21 replayed ...); parts at tick 1 (clock, monsters, field)"; `act1-0.png` alone, "refused at act 1 tick 818 ... (clock, heroes, build, monsters, field)". After: "proven, acts 1; every tick's checksum the same (1857 of 1860 traced)".

### Sweep 2, pages 11-28 (with both fixes)

29 runs, Terror 1 to Terror 150, every one **proven and the same as its replay at every tick** (1,149 to 2,431 ticks each): Terror 150 offers, CONTINUEs and REPLAYs for every class, second offers, a lighter start, art never, late and in a random order, a hidden tab, a throttled CPU, skipped frames, screens, taps and clicks. p011, the Terror 1 Druid whose trace the first part waited on, among them.

## The two sweeps by stress

Runs that played each stress, those proven and the same at every tick, and those that parted (a run plays three stresses, so the rows overlap):

| Stress | Runs | Proven, every tick the same | Parted |
| --- | --- | --- | --- |
| art-late | 25 | 22 | 1 (p008, the taint) |
| art-order | 20 | 18 | 0 |
| art-never | 20 | 14 | 2 (p003, the scenery) |
| lighter | 18 | 17 | 0 |
| hide | 14 | 11 | 1 (p008) |
| slow | 20 | 18 | 0 |
| skip | 17 | 13 | 2 (p003) |
| screens | 12 | 10 | 1 (p008) |
| pages | 23 | 22 | 0 |
| continue | 24 | 21 | 2 (p003's CONTINUE and its first run) |
| replay | 21 | 21 | 0 |
| input | 20 | 20 | 0 |

78 runs in all (30 and 48), on Normal (19), Terror 1 (24), Terror 50 (20) and Terror 150 (15): 69 proven with every tick the same, 3 parted from their replays (two causes, both fixed), 4 played no run (the menus' art refused, HOR-8196), 1 lost to a commit, 1 never ended (p002). The rows short of their runs are those six, and p008's and p003's.

The stresses the partings came with weren't their causes: p008's was the harness's dev page (any stress), p003's the art never coming (its CONTINUE parted the same way, its skipped frames played no part).

## What the sweeps didn't reach

- **PLAY AGAIN after a death.** No bot died in 78 runs of 60 world seconds (Terror 150 included: the fixed heroes kite well), so every `again` was a hero switch. A longer run at Terror 150, or the AFK bot, would bring one.
- **p002's end that never came.** A desktop Assassin under a throttled CPU: SAVE AND EXIT, then 90 s of waiting and no answer to the run's end, so nothing was proven or refused. Not seen in the other 77 runs, 20 of them with the CPU throttled. The harness now says the state the page left from and what the run had sent, for the next one.
- **The Terror tiers' bosses and wins, Act changes and the camp's smith.** 60 s runs end before a tier's boss; check.ts's `tierwin`, `tiersmith` and `onward` play those in Node.
- **The Hardcore mode.** Every page plays Softcore.

## Fixed

| Where | What the page read | Fix | Test |
| --- | --- | --- | --- |
| `Game.ts` `reset` (`tainted`) | whether the page counts for Cain's quests (`quests.ts` `cleanPage`: a dev build, a play parameter in its address, a browser under automation); the replay always counts | an online run is never tainted by its page | `check.ts --only tainted` |
| `scenery.ts` `loadAct`, `loadSet`, `loadRoom`, `isReady` | the act's and the first area's scenery the boot loaded outside lockstep, null where a picture never came | a lockstep run builds the numbers whenever the cache holds none | `check.ts --only scenerylost` |

Both in `tests/replayService.test.ts`, and `tests/chaos.test.ts` plays the harness's `--short` (a Sorceress under art in a random order, a hidden tab, skipped frames, screens and taps) in the suite.
