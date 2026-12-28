# Performance: the MonsterBank's unworn looks and a Necromancer's revives (HOR-309, HOR-308)

These follow up [2026-10-15-monsterbank-first-frame](2026-10-15-monsterbank-first-frame.md) (HOR-201). That doc's numbers come from the bank's tally (`src/game/bankTally.ts`, `game.bank.stats`). This branch, `claude/hor-309-monsterbank-waste`, is stacked on HOR-201's (`claude/hor-201-monsterbank-first-frame`).

## How it's measured

The same way as HOR-201's real play: `tools/harness/kite.ts --god --pick smart`, a full run from Act I to Baal on the dev server, with `--probe 'JSON.stringify(game.world.monsters.stats)'`. It ran in a cloud session: a 4-core VM shared with other agents' browsers, headless Chrome on SwiftShader, and `public/d2` without its WebP twins.

"Before" is HOR-201's head (`e1a8fa4`), served from a copy of that commit. "After" is this branch. Each run's randomness differs, so the bank's peaks move by 10 to 50 MB from run to run without any change (HOR-201's three Necromancer runs peaked at 270, 298 and 296 MB in Act II).

## HOR-309: looks no monster wears

`demandType` (`monsterBank.ts`) asked for more than the game spawns:

- **A super unique's kind look whenever its type listed no minions.** The idea was that its minions are more of its kind. But superuniques.txt gives Griswold, Coldworm the Burrower, Wyand Voidbringer, Toorc Icefist, Maffer Dragonhand and Threash Socket no minions (MinGrp/MaxGrp 0). So `griswold`, `maggotqueen1` and `councilmember2` were fetched beside their own colours and never drawn. (Toorc's and Maffer's council looks are the Travincal field's anyway.)
- **Every minion type a monster lists.** `stage.ts` spawns only one:
  - a pack leader's party is the first of its minion types not of its own kind;
  - a unique's or super unique's minions are its first minion type, else more of its kind.

  So Witch Doctor Endugu brought his `fetishblow4` look but only ever Flayers (`fetish4`). The Flayer Shamans of the jungle did the same with `fetishblow2/3`, though only where the phase has no blowgun Flayers of its own. Threash Socket (a Siege Beast with no minions) brought `imp3`, and Shenk brought `minion1`, which the field wears anyway.

**What changed.** `demandType` now takes how the monster comes (`Coming`):

- `leads: 'pack'`, the default: a field pack's leader brings its party (`partyKind`), when its party isn't empty.
- `leads: n`: a unique or super unique with up to `n` minions brings `uniqueMinionKind`, and its kind's look only when that is its own kind (Geleb Flamefinger's two council members). `eventDemand` takes `n` from superuniques.txt, or from the event or the monster's party for a unique.
- `leads: 'alone'`: an act boss, a ring or swarm, and whatever is raised, laid or summoned bring no minions.

`stage.ts` spawns with the same `partyKind` and `uniqueMinionKind` (`bestiary.ts`), so the two can't drift apart. A super unique whose own colours weren't extracted still brings its kind's look, which `spawnEnemy` falls back to. Spawning is unchanged.

**The check.** `tests/monsterDemand.test.ts` goes over every stage (five acts and the Cow Level) on all three difficulties. It needs the extracted catalog, so it's skipped in CI. For each event, phase monster and act boss, the looks asked for must equal the looks worn. The worn looks come from a model of what `stage.ts` and `enemies.ts` spawn: the monster's own look (a super unique's colours, else its kind's), what it spawns and summons, and its party or minions. "Equal" means nothing is missing (no monster without its look) and nothing is extra. With the old `demandType` the test fails on Griswold. Fixture tests cover the same rules without the catalog: Griswold and Wyand, Geleb, an unextracted super unique, Endugu, a pack leader with and without a party, and one that comes alone.

**Before and after.** In real play:

| run | stays | decoded | unused (no monster wore it) | of which the act required | of which only asked for ahead |
|---|---:|---:|---:|---:|---:|
| Sorceress, before (HOR-201's "after" run) | 242 | 3768 MB | 5, 47 MB | 5, 47 MB | 0 |
| Sorceress, after | 238 | 3731 MB | 1, 13 MB | 1, 13 MB | 0 |
| Necromancer, before | 245 | 3766 MB | 11, 120 MB | 5, 46 MB | 6, 74 MB |
| Necromancer, after | 240 | 3722 MB | 8, 53 MB | 4, 2 MB | 4, 51 MB |

- **Before**, the act-required looks no monster wore were `griswold`, `maggotqueen1`, `fetishblow4` and `councilmember2` in every run, and `imp3` (Threash Socket) in the Necromancer's. That's 46 MB decoded a run.
- **After**, none of them are fetched. The Sorceress's one unworn look was `fallenshaman5`, a monster of the Throne of Destruction's 18-second phase whose pack never came up in the roll that run. The Necromancer's four required-but-unworn looks were `boneprison1`-`4` (2 MB): Diablo's Bone Prison, which he never cast before he fell. That's the act boss's demand, and it's right to have them in.
- The "ahead" looks were asked for only by the lookahead, so they vary from run to run. HOR-201 covers them.

Peak decoded MB in each act:

| run | Act I | Act II | Act III | Act IV | Act V |
|---|---:|---:|---:|---:|---:|
| Sorceress, before (HOR-201's "after" run) | 225 | 242 | 231 | 240 | 246 |
| Sorceress, after | 225 | 240 | 234 | 245 | 242 |
| Necromancer, before | 231 | 277 | 244 | 280 | 263 |
| Necromancer, after | 224 | 271 | 237 | 274 | 269 |

The unworn looks were small and came and went, so they rarely sat at a peak. The peaks moved within the runs' own spread.

## HOR-308: a Necromancer's revives

The tally now also records `holdPeaks`: the most decoded bytes the bank held at once in each act only for revived (or converted) monsters, looks the field no longer asks for. In the Necromancer's run it was **0, 72, 71, 81 and 82 MB** in Acts I to V. That's the revived army HOR-201 found at the Act II peak (59 MB then: Sand Maggot, Swarm, Scarab, Vulture). It is why his peaks run 25 to 70 MB above a Sorceress's.

**What was tried.** A change that alters nothing in play: a hold lasts while a revived monster still draws the look (rising, fighting or falling), not for the fixed 183 s it was raised for. A revive killed early would then let its look go at the next collect. Revive's choice of body stays D2's: the nearest corpse, of any kind.

**What it measured.** In a full Necromancer run, 25 holds ended this way, **8.9 seconds early in all** (0.36 s each on average). Revived monsters have twice their life plus Skeleton Mastery, and they almost always live out their 180 s. So the time-based hold already lets the look go when its monster does, give or take the 3 s it allows for the fall. There's no measurable saving, so **the change was dropped**. The hold stays as it was, and only the `holdPeaks` tally was kept.

**What's left would change play.** The 70-80 MB is revived monsters on screen, fighting. Cutting it would mean:

- capping how many distinct looks revived monsters may hold, or
- having Revive prefer bodies whose look the field already holds.

Either changes which bodies Revive raises. D2 raises the corpse nearest the cursor, whatever its kind. On the desktop and the web the ~300 MB peak is accepted: it's the summoner's own army. HOR-308 goes back to the Backlog with that note.

## HOR-308, again: what's cut without changing play

Back from the Backlog to find what can go with play and pixels unchanged. Same harness (`kite.ts --god --pick smart`, full runs), on the Mac this time, two runs at a time, "before" served from a copy of `a32781d`.

**What the bank held at the peaks.** A probe sampled the bank every 250 ms. At a Necromancer's 298 MB in Act II (Duriel's fight, a run with shared pages), the act required 211 MB. Looks held only for revived monsters added 59 MB (`sandraider7` 19, `swarm1` 17, `pantherwoman3` 8, `slinger6` 8, `sandleaper3` 4, `zombie5` 3). Bodies and stragglers of looks the field had let go added 26 MB. Those looks were already cut to what a revived monster plays. Atlas pages are 88% frames, so repacking would save next to nothing.

**What changed.**

- **Pages are shared by content** (`sprites.ts`). D2's variants of a monster that differ only in level are extracted as the same pixels under each look's name: Sand Maggots 1-3, Scarabs 1-3, Vultures 1-3, Unravelers 1-3, the Fallen 1-3, the council and Wyand Voidbringer. Even within a look, a Swarm's walk is its idle. That's 659 of the 2225 monster pages, 1.9 of the 6.6 GB they decode to. A page used to be keyed by its file, so each copy was decoded and held on its own. Now it's keyed by the file's size and SHA-256, so a page several looks share is decoded and held once. Pixi's `Assets.load` gave way to the same steps done in `sprites.ts`: fetch, `createImageBitmap`, a premultiplied-on-upload `ImageSource`. So the textures are the same. Without WebCrypto (the dev server opened over plain http from another machine) each file is its own page again.
- **A held look's rise goes once nothing is rising** (`monsterBank.ts` `keepOnly`). Revive and Conversion raise only from looks the field still asks for. So once a look is held for its revived monsters alone, no more of it can rise. Its S1 stays only while a sprite still shows one of its frames. That's 8 MB for a Venom Lord, 3 to 4 MB for a council member, Sand Maggot or Vulture, and nothing for most looks, whose demand has no S1.

Which bodies Revive raises, how many, how long they last and what they look like are all unchanged.

**Before and after.** Peak decoded MB, real play:

| run | peak | Act I | Act II | Act III | Act IV | Act V |
|---|---:|---:|---:|---:|---:|---:|
| Necromancer, before | 303 | 231 | 303 | 243 | 280 | 259 |
| Necromancer, before | 288 | 236 | 288 | 242 | 281 | 254 |
| Necromancer, after | 276 | 229 | 276 | 216 | 240 | 254 |
| Necromancer, after | 276 | 224 | 276 | 218 | 250 | 247 |
| Sorceress, before | 247 | 225 | 247 | 221 | 238 | 226 |
| Sorceress, before | 247 | 238 | 247 | 233 | 241 | 236 |
| Sorceress, after | 242 | 219 | 232 | 215 | 226 | 242 |
| Sorceress, after | 242 | 219 | 234 | 214 | 220 | 242 |

Runs differ by 10 to 50 MB on their randomness alone. Six more Necromancer runs with only the shared pages peaked at 268 to 298. So the probe also measured each run against itself. Every 250 ms it added up what the same looks would take with a page per file, and compared that with what the bank holds.

- At each act's sampled peak, sharing saved a Necromancer **0 to 16 MB**, and 44 MB once (Act IV, 285 down to 241). It saved a Sorceress 4 to 36 MB.
- Away from the peaks it saved more: up to 28 to 58 MB at some moment in every act.
- What his revived monsters held beyond the rest of the bank came down from 53 and 62 MB to 45 and 45 in Act II. Over the whole run it went from 80 to 80 and from 92 to 64.

**What's left** is the revived army on screen: 45 to 80 MB of looks no other monster wears. Cutting it changes play, so it's proposed here, not done:

- **Cap distinct revive looks**, say at four, with Revive skipping a body whose look would go past the cap. That changes which corpse rises. D2 raises the nearest.
- **Load a revived look's death (DT) only near its end.** DT is a third of a held look (Sand Raider 6.5 of 19 MB, Swarm 7.5 of 17). A revived monster lives its 180 s, so DT could come back 10 to 20 s before. But one killed early would fall before its death is in. It would have to wait a moment on its feet, or fade without falling.

Bodies of looks the field has let go (up to 26 MB at a Necromancer's peak, as his army cuts down stragglers) hold their whole death for the one frame each shows once fallen. Copying that frame out (`createImageBitmap` of its rectangle) would free them without changing a pixel. That isn't revive work. It's every class's, so it's filed on its own: **HOR-367**.

## Filed

- **HOR-366**: the extractor writes the shared pages once. Sharing in memory doesn't stop a player downloading each copy under its own URL: 93 of the monsters' 311 MB of WebP.
- **HOR-367**: a fallen body holds its look's whole death for the one frame it shows.

- **HOR-321**: leaders bring only their first minion type (D2's `minion2`: Flayer Shamans' blowgun Flayers, Endugu). This is a D2-faithfulness check. HOR-309 made the bank ask for what's spawned. It didn't change what spawns. Answered in [2026-10-15-second-minion](../balance/2026-10-15-second-minion.md): D2 alternates a field leader's party between the two, and a unique's minions are minion1 only.

## HOR-367: a fallen body lies as a still

**What changed.** Once a body of a look the field no longer asks for has fallen (its sprite shows its death's last frame, which it shows until it's gone), `MonsterBank.collect` gives it a still. `cutOutFrame` (`sprites.ts`) copies that frame's trimmed rectangle off its atlas page (`createImageBitmap(page, x, y, w, h)`) onto a page of its own, with the same `orig` and `trim`. The body's `Corpse.anim` becomes a one-picture animation of the same shape: every direction's every frame is the copy. So its death times the same, and `CORPSE_FRESH`, `CORPSE_STAY` and the fade don't move. Nothing draws the death any more, so `keepOnly` lets it go, and the look with it once nothing else holds it.

- A still is a few KB; all of them together peaked at 3 to 5.5 MB a run. A death is 2 to 10 MB. A still goes with its body.
- Bodies of looks the field still wears keep their death, as Revive, a shaman's raising and the Druid's vines take only those.
- A fallen act boss's body is cut the same way, so Diablo's death goes once he's down.

**The check.** In a headless Chrome game (Necromancer, 8 minutes), every swap was drawn twice with the game's renderer (`renderer.extract.pixels`): the frame the body showed, and its still. 244 of 244 were the same pixels, bounds, `orig` and `trim`, and every body lying as a still showed it at the end. Shadows are cast from the sprite's texture (`shadowFrame`), so they're the same too. `tests/bodyStill.test.ts` covers the bank's side: a falling body keeps its death; a fallen one is cut, and its look's pages close; the still goes with the body; a look the field still wears isn't cut.

**Before and after.** Peak decoded MB, `kite.ts --god --pick smart`, full runs on the Mac, two at a time. "Before" is `02bbdae`, served from a copy of the commit.

| run | peak | Act I | Act II | Act III | Act IV | Act V |
|---|---:|---:|---:|---:|---:|---:|
| Necromancer, before | 285 | 218 | 243 | 232 | 285 | 245 |
| Necromancer, before | 264 | 218 | 264 | 228 | 242 | 242 |
| Necromancer, after | 266 | 218 | 266 | 216 | 240 | 240 |
| Necromancer, after | 243 | 218 | 243 | 206 | 241 | 240 |
| Necromancer, after | 284 | 218 | 284 | 220 | 240 | 240 |
| Necromancer, after | 262 | 229 | 262 | 235 | 255 | 230 |
| Sorceress, before | 242 | 225 | 234 | 215 | 234 | 242 |
| Sorceress, before | 238 | 219 | 234 | 215 | 238 | 236 |
| Sorceress, after | 234 | 219 | 232 | 202 | 217 | 234 |
| Sorceress, after | 242 | 219 | 234 | 217 | 217 | 242 |

Runs differ by 10 to 50 MB on their randomness alone, so the last two of each class also measured themselves. At every collect a probe added up what the bank would hold if each body lying as a still held its look's death as before, less the stills. It takes the look index's DT bytes, so a death whose pages another look shares counts in full: it's an upper bound.

| run | peak as before | peak held | most saved at once, Acts I-V |
|---|---:|---:|---|
| Necromancer | 284 | 284 | 30, 22, 27, 35, 34 |
| Necromancer | 263 | 262 | 28, 25, 23, 26, 20 |
| Sorceress | 241 | 234 | 27, 31, 33, 36, 39 |
| Sorceress | 242 | 242 | 28, 27, 27, 32, 39 |

So bodies' deaths came to 20 to 39 MB at some moment in every act, and that's freed now. At an act's peak it's less, 0 to 22 MB: a Sorceress's Act I went from 241 to 219, a Necromancer's Act IV from 253 to 240 and from 263 to 255. A Necromancer's run peak, Duriel's fight in Act II, didn't move. What the bank holds there is the act's own field and boss and his revived army, not bodies of looks gone.

## HOR-366: a page of the same pixels is one file

**What changed.** `tools/extract-monsters.ts` hashes each page before it's written: its size, then its palette indices and palette (an opaque page, written as a palette PNG), or its RGBA (a see-through one). A page equal to one already written isn't written again. The look's sheet names the first one's file, so `scarab2.json`'s pages are `scarab1-*.png`. The extractor then removes whatever else is in `sprites/monsters/` (the copies from an extraction before it, or a look gone since) with its WebP twin. That matters for the desktop app, which re-extracts the Monsters part in place (HOR-219): the part's fingerprint changes with the extractor's code, and its stale copies go. The runtime needs nothing new: pages are shared by URL, and still by content (HOR-308), so an extraction from before (the live site's until the deploy, an older desktop folder) plays the same.

**Re-extracted.** On the Mac, `node tools/extract-one.ts monsters`, then `node tools/webp.ts` and `--verify`:

| | pages | PNG | WebP |
|---|---:|---:|---:|
| before | 2225 | 373.1 MB | 311.0 MB |
| after | 1566 | 263.7 MB | 218.2 MB |

That's 659 files and 92.8 MB of WebP a player no longer downloads (109.4 MB of PNG on a desktop's disk). 136 of the 356 looks' sheets now name another look's pages. Every page of every sheet is byte for byte the file it named before, PNG and WebP, and every layout is the same. `monsters.json` and `monster-catalog.json` are unchanged. In headless Chrome, the gallery drew 12 of the looks that now share (Scarabs, the Fallen, a Swarm's walk, the council, Vultures, Imps, Wyand Voidbringer's colours...) to the same pixels on the old extraction and the new.
