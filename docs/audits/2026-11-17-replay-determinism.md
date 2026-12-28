# Audit: what a page has that its replay doesn't, 2026-11-17

HOR-8157 (Urgent, beta). Honest online runs were still refused: the player's page and its replay (Node, the sim pack, no screen) played the same commands into different worlds. Each cause found before this was page-only state that reached the simulation: monster art gating a decision (HOR-7987, HOR-8130), module-level sets kept from one run to the next on one page (HOR-8116), a screen's preview moving a stat (HOR-8092), and a run's end work landing between two checkpoints with no tick (the won run's last batch the ticket names). This record sweeps `src/game` for the rest, says of each place what the page reads and what the replay reads, and gives a verdict: **safe** (the same on both), **divergent** (they can differ in an honest run; fixed here, each with a test) or **unsure** (they differ only where the page itself is broken in a way no honest run should reach; left, with why).

What the replay has, as this sweep found it: the sim pack is every JSON of the extraction and every PNG's size (`tools/replay/bundle.ts` `makePack`), so a replay's page loads every manifest, every table and every texture's size almost at once (`tools/harness/headless/env.ts`). It has every picture's numbers and, soon after a run opens, every picture. A player's page may not: the art's budget lets monster art go, a slow or failing line leaves a file late or never (`itemArt.ts` `orRetried` tries again later), a browser without DecompressionStream refuses the hero's layers. So the question for each place is never "is the art there" but "can the page lack what the replay has, at the moment it's read".

The online run is lockstep (`Game.ts` `newWorld`: `DEBUG.lockstep || !!this.onlineRun`), and every fix below changes what plays in lockstep only; offline plays as before, as HOR-8130's fix did.

## Fixed

| Where | What it read | Page | Replay | Fix | Test |
| --- | --- | --- | --- | --- | --- |
| `portal.ts` `Portal` constructor | whether the red portal's picture (`scenery/fx/redportal`) was in | no gate or swirl missiles where it hadn't loaded (`world.missiles`: the checksum doesn't read it, but its cap does decide whether a later missile is made, Conversion's swirl among them) | both | in lockstep the pieces are made from scenery.json's numbers (`knowPortalSheets`, `bareAnim`) whatever the picture does; the red oval draws them | `tests/portalLockstep.test.ts` |
| `portal.ts` `Portal.under` (so `reached`, `through`, and `actPortal.ts` `offThePile`) | the gate's footprint: the picture's 46 by 90 where it was in, a 36 by 70 oval where not | the oval | the picture | in lockstep scenery.json's frame size and origin, the same numbers the picture has | `tests/portalLockstep.test.ts`; `check.ts --only tierwin --page-refuse scenery/fx/redportal` |
| `classes/paladin.ts` Conversion's `swirl` | a missile on her hashed state (`sumState('paladin')`) only where `conversionaura`'s art was in as the monster turned | -1 where not | the missile's fields | the swirl is drawn only: kept in a WeakMap off her state | `tests/conversionSwirl.test.ts` |
| `Game.ts` `animateCast` | whether her drawn look had the cast's mode (`heroLook.anims[mode]`) | a page drawing her from her composite sheets (layers refused) has other modes | the layered look | in lockstep her class's gear manifest says (`gear.ts` `playTimings().plays`) | `tests/heroModesLockstep.test.ts` |
| `Game.ts` `kick` | whether her drawn look had KK or A1, which decides whether the kick sets her action | as above | as above | as above | `tests/heroModesLockstep.test.ts` |
| `pickups.ts` `floorLook`, `leaveOpen`; `effects.ts` `spawnCorpse`; `enemies.ts` Nihlathak's bodies | a floor pickup's fall (gold, potions, scrolls), a chest's look, a barrel's or urn's breaking: each from art `itemArt.ts` loads with a retry | a piece that failed at boot: no fall (picked up at once), no opened chest or broken barrel among the bodies (`world.corpses.length` is hashed) | all of them | in lockstep a stand-in from items.json's numbers (`itemStandIns.ts` `playedPickup`, `playedObject`) where the picture failed; Nihlathak tells barrels and urns by kind | `tests/itemArtLockstep.test.ts` |

## The won run's end

Every step between the last act's last checkpoint and the end batch's checksum, for the two wins:

**A Terror tier** (and the Cow tier, the ubers): the boss falls in a tick (`bossFell`; `event('boss')` sends a batch at that tick). Each tick after, `waitForPortal`: the act's experience and gold pulled to her (`pullActFloor`), the portal opened beside the smith (`new Portal`, `portalSpot`, `smithSpot`) and the floor's gear and chests piled round her clear of its gate (`pullEndPile`, `offThePile`). Walking up to the smith opens her window from the turn (no command; the run stands, 'town'); its buys, sales, gamble and leave are commands, and a batch taken meanwhile carries 0 ticks and the world before them (HOR-8096). Back in play, she walks into the portal: `Portal.through` in the tick takes her, and in the same tick `tierVictory`: the portal and smith go, the floor's gold and chests are carried off and the chests opened with the run's random (`takeLastPortal`, `collectFloorLoot`), the save kept (`winAtPortal`), the run banked (`bankGold`, which asks for the end: `OnlineRun.finish('won')` queues `takeEnd`), the deposit and the clear's screen. `update()` returns. The frame's tick loop stops ('dead'); `render()` draws (the interpolation is off at 'dead', and the draw only reads); then `takeEnd` runs, as a microtask after the frame: its tick (every turn played) and the world's checksum. The replay plays the same turns: the last one's `update(TICK)` runs `tierVictory` too, and its check reads the world after it.

**Baal** (END THE RUN): the same to the portal; `victory` in the tick takes the portal (`takeLastPortal`) and shows Baal's screen. CHARSI'S WARES, each buy, the way back and END THE RUN are commands: `endAfterBaal` ends the act's log with them in its tail before it banks the run and asks for the end, so the end batch's checksum is the world after the tail, and the replay plays the tail with a check after each command (`play.ts` `replayTail`).

Nothing between them changes the world without a tick or a logged command. `check.ts --only tierwin` plays it online both ways (the game's page and the replay service, every tick's checksum traced on both sides): a Sorceress's tier 1, its smith walked up to and a gamble there, then into the portal: won, ranked, proven, every one of its 7,619 ticks the same. (`baalwares` and `baalend` hold Baal's, HOR-7988 and HOR-7725.)

What that end does read of the page is the red portal, and the floor's art. On a page whose `redportal` picture hadn't come, its gate was the 36 by 70 oval where the replay's was the 46 by 90 picture: a hero standing still on its gate between the two outlines went through on the replay's side and not on the page's (or the other way round, PORTAL_DWELL later), and a pile spot `offThePile` tried in that band was refused on one side alone. The replay's page has the picture whenever the player's doesn't (its pack holds every picture's size), so the page is the side that can lack it. Played with the page refusing it (`check.ts --only tierwin --page-refuse scenery/fx/redportal`, before the fix): still proven, every one of 8,158 ticks the same, because this bot calls the portal and walks to its foot, which both outlines take (`REACH`), and none of its pile's spots fell in the band. So the end-to-end case shows the end path clean but can't show the portal's parting; `tests/portalLockstep.test.ts` plays the spot that parts (18 units right of its foot, 80 up: through on the picture's side, never on the oval's). Whether this was the refused won run's cause needs that run's trace: its first parted tick at or after the portal's opening, in `floor` or in her place, would say so.

## Safe

**Art read by what plays, already by the numbers in lockstep:**
- `enemies.ts` `modeAnim`, `combat.ts` `endBody`, `effects.ts` `spawnCorpse` (monsters), `enemies.ts` `dress` (`timedAlong`): `timings.ts` `timedAnim` times by timings.json in lockstep, and falls back to the art only for a look timings.json doesn't have. Every one of monsters.json's 357 looks has its timings (checked on the 17 Nov extraction).
- `enemies.ts` `spawnEnemy`'s look and `playedLook`: a super unique whose own colours aren't in plays its kind's look on the page and its own in the replay. Every super unique's look has the same timings as its kind's (checked): safe.
- The summons, traps, Hydras, golems, revived and converted monsters, Bone Prison, Lure, vines, the Valkyrie and the Decoy: `classes/art.ts` `summonLook`, `classLook`, `missileLook`, `monsterLook` (HOR-7090, HOR-7987, HOR-8130).
- Her block's, flinch's and kick's lengths and her stride (`Game.ts` `playTimed`); a Druid's form (`playedForm`); the treasure thief's arrival (`thiefArtIn`); Diablo's Armageddon (`enemies.ts`); skills firing (`updateSkills`' ready, `|| this.bank.lockstep`); the field's spawns (`monsterBank.ts` `artIn`, `kept`); scenery (`SceneryAssets.lockstep`); a floor item's landing length (`Pickup.flippy.frames`).
- Monsters' walk and stand frames (`enemies.ts` walk and stand, `companions.ts` Lure, `barbarian.ts` Taunt, `thief.ts` draw): they set `direction`, `animTime`, the texture and the tint, which the checksum leaves out (`checksum.ts` DRAWN).
- `spawnMissile` adds a missile only where its art is in, and its fallbacks `flash`: `world.missiles` and `world.flashes` are drawn only, the checksum reads neither (it reads projectiles, monster missiles, zones and timers). The one missile kept on hashed state was Conversion's swirl (fixed).
- `effects.ts` `shoot`: its art sets the sprite alone.

**Sprites:**
- `sprite.destroyed` as a thing's end (shrines, scenery's containers, wells, the Amazon's, companions, traps, Hydras): only the simulation, or the act's layer going on both sides, destroys them; `render()` never does.
- `amazon.ts` Slow Missiles reads a monster missile's `sprite.visible`, set from missiles.json's numbers (`monsterMissiles.ts`).
- A body's sprite position (`effects.ts` updateCorpses, Nihlathak's): the draw moves sprites between two ticks (`interpolate.ts`), and puts them back before each tick (`beforeTick`); bodies never move.
- What a press landed on reads labels and sprites (`floorItemAt`, `shrines.indexAt`, `Portal.under`): the turn carries it (`Intent.hit`, HOR-7757).
- `world.screen` (the screen's own size, written each frame by `layout`): read by the drawing (cull, critters, shadows, lights, the automap); what plays reads `world.view`, the run's view the log carries.

**Clocks:**
- Item ids (`items.ts` `newId`): an online run's from the ticket's time (`useIdClock`); only a `?lockstep` run that isn't online reads the machine's clock.
- `stage.ts` the act's start hold (`performance.now`): it steps nothing and no log holds it.
- The pad's skill pick, the deposit's count and the glow's and wings' clocks: they draw, or send a logged command.
- A frame's length sets how many ticks play (`frameTicks`); each tick is `update(TICK)`. Gear landing on the character screen's frames waits for ticks in lockstep (`landItems`).

**Module-level state:**
- Reset as each run starts: the difficulty (`useDifficulty`), the generator (`useSimRandom`), the id clock (`useIdClock`), lockstep (`timeLockstep`).
- Per world: every system's WeakMap by world, monster, hero or projectile.
- Scoped by try/finally: combat.ts's shown notes, left-hand blows, strikes, weapon recipes, the id maker, the generator's stand.
- `classes/barbarian.ts` and `classes/druid.ts` `current`, the field the cooldowns read (Frenzy's stacks, Werebear's Thick Hide): it points at the last world whose field was asked for, so a new run's first frames read the last run's until one of the class's skills is cast. What plays reads it there only through Mana Burn's set-back (`skills.ts`), which needs mana burnt in that tick, before any monster has come; the HUD's and screens' readers draw only.
- `effects.ts` `fanning`: no skill modifier has Fan today, so it's never set. (A throw inside a Fan's volley would leave it set for the page's later runs; worth a try/finally when Fan comes.)
- `terrorBalance.ts`'s cache: a tier run is always a continued Hell run, so every page works out the same numbers.
- `quests.ts` `reportTallies`, `deathCause.ts`'s last striker (every hit names its striker first), `skills.ts` `weaponSources` (measured once the game has loaded, HOR-8116): the same on every page, or read by no rule.
- Caches of fixed data (the tables, the item pools, the sheets) and hooks registered once at load.

**Screens:**
- An item's preview puts her fields, her strike's numbers, her gear's life and every class's off-hero state back (`heroStats.ts` `withGear`, `offHero.ts`, HOR-8092). Not registered there: the Barbarian's `strengthGiven` (it follows her level, which a preview doesn't move) and the order of her absorbing layers (`absorbs.ts`; a preview's passives never drop a learned one).
- The character screen's gear lands on ticks in lockstep; Options' AUTO STATS, PULL LOOT and LOOT FILTER are commands.

## Unsure (left)

- **A page without items.json at all** (`art.items` null): every gear drop lies without a fall and no item has a picture. A stand-in needs the manifest's numbers, which that page never got; the run would be unplayable to look at. The pieces it loads with a retry are fixed above.
- **A page without its class's gear manifest** (gear.json or gear/<class>.json refused): `playTimings` is null and her block, flinch, kick and cast modes fall back to her drawn look. The manifest is what she's drawn from; a page without it draws her from her composite sheets, and a release with a broken manifest would fail every page alike.
- **The end batch taken while the page is hidden at the end's tick** goes with the world as it hid (`hid`, HOR-7503); covered by `check.ts --only slow`.

## How it was checked

- `check.ts --only tierwin` (new): the win's end online, both ways, every tick traced. `--page-refuse <regex>` (new, `env.ts` `D2S_FILE_REFUSED`) has the live game's pages never get the files it matches while the replays get them all.
- `tools/harness/headless/replay.ts --record` then `--log` with `D2S_ART_WITHHELD` on either side: Barbarian, Sorceress, Paladin and Amazon, 2 minutes each, the same checksums at every boundary before and after the fixes (the bot moves all the time, so it seldom casts standing, and its runs found none of the above).
- The two sweeps' notes (art, sprites and clocks; module-level state) were each read against the code before a verdict here.
- `npx vitest run` with the extraction in `public/d2` (so the headless replay suites ran): 1,013 of 1,038 files passed. Of the rest, `releaseLayout`, `leaderboardChainReport`, `leaderboardDb` and `tempDir` (its child's folder gone before the parent looks) fail the same on origin/batch/next in this container; `ladder`, `replayCost`, `legitFuzz`, `onlineItemCheck` and `weather` passed alone with a longer timeout; `endLootReplay` passed alone; `replay.test.ts`'s `--check` passed 3 of 5 times alone, the base 3 of 3, each failure "the run never started" (its boot's wait counts the page's virtual sleeps, which race past real work on a busy machine, HOR-2673).
