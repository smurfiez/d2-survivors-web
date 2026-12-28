# The floor as D2 builds it: one ground and lvlsub.txt's stamps (HOR-4917), 2026-10-30

Step 3 of [the world plan](../design/2026-10-30-world.md#3-floor-one-ground-and-d2s-stamps-hor-4917-about-3-4-days),
following [HOR-221 and HOR-263's record](2026-10-15-terrain.md). Up close the wilds read as noise: `ground.ts` picked
every floor tile by its own hash among several materials (the Stony Field about 60% grass and 32% stones, tile by tile),
and `scenery.ts` salted trees, bushes and rocks one to a 160 px cell. D2's outdoor ground is one material, and what
differs from it comes as small clumps drawn in its editor to fit it.

## What D2 does

Read from lvlsub.txt and levels.txt (the owner's install) and from the two code reconstructions in the main checkout's
reference/ folder (1.14d's matches 1.10's here, the open question the plan left).

- **Rooms of 8×8 tiles.** An outdoor level is cut into rooms of 8×8 tiles. levels.txt `SubType` names a group of
  lvlsub.txt rows, `SubTheme` which of each row's five Prob/Trials/Max columns the level reads.
- **Each room rolls its rows.** For each row of its type, a room turns it on when a roll of 100 falls under the row's
  `Prob`. A row that's on then lays up to `Max` stamps: each time it picks one of the row's sub-DS1's substitution
  groups at random, and tries it at `Trials` random spots (every spot in a shuffled order when Trials is -1). The spots
  start a tile in from the room's top sides and keep the stamp inside the room, so a room's first row and column never
  hold one.
- **Only on untouched ground.** A spot is taken only if every cell the stamp has a floor or a wall on is still the
  level's plain ground (main and sub index 0) with no wall. Laying it copies its floors, walls and shadows over the room;
  its walls and other floors then keep later stamps off those cells. That is why the edges always meet: each stamp was
  drawn on that ground, and lands only on it.
- **Groups, not variants.** A sub-DS1 saves its groups after its objects (version 12 and up, with a substitution
  method): each a box of cells, and from version 13 a count of variants laid beside it. The rows our areas use are all
  `CheckAll` 0: D2 lays each group's own box. The variants are for rows that check every spot of a room (none here).
- **Trees and rocks are wall tiles.** In stamps (and preset rooms) they're the DT1s' wall-layer tiles, and they block
  walking where their subtile flags say so.
- **The rows** (Prob% × Max; Trials run 5-20): the Blood Moor puddles 90×8, tree stands 50×2, stones 30×2, swamp
  50×2, wild objects 20×2; the Cold Plains stones, trees and puddles 30×2 each, wild objects 20×2; the Stony Field and
  Tamoe Highland stones 100×12; the Dark Wood tree stands 100×12; the Black Marsh big swamp 90×2, small swamp 90×6,
  puddles 50×8; the Rocky Waste dunes 70×1, big rocks 80×4, small rocks 80×8, bones 80×2; the Dry Hills palms 100×4,
  rocks 80×2 and 80×4; the Far Oasis palms 100×4, prickly pears and scrub 90×4; the Lost City palms 100×4 and scrub
  90×4; the Barricade (the Frigid Highlands and Arreat Plateau) trees and rocks 75×5, small stuff 100×6, snow patches
  25×1; the snowy Barricade (the Frozen Tundra) dirt patches 50×1, snowy objects 100×6. Acts III and IV have none;
  nor do the Bloody Foothills or the Valley of Snakes.

## What changed

- **One ground.** Act I's wilds (the Blood Moor to Tamoe Highland), the Rocky Waste and Dry Hills' sand, and Act V's
  Bloody Foothills, Frigid Highlands, Arreat Plateau and Glacial Trail lie on their one base slot with D2's own rarity
  variants (`tools/extract-tiles.ts`: `A1_WILDS`, `A2_SAND`, `A5_SNOWFIELD`). The Dark Wood's leaf litter, the Stony
  Field's bedded stones, the Black Marsh's swamp tufts, the Blood Moor's bones, the desert's ripples and the snowfields'
  mud are gone from the floor: they come back as stamps. The other areas keep their floors.
- **The stamps.** `src/d2/ds1.ts` reads a sub-DS1's groups (`Ds1Group`); `tools/presets.ts` `presetStamps` cuts each
  group as it cuts a room (floors that aren't the ground, shadows at half, walls standing on their cells) and records
  which cells it covers, which it takes and which block (by the DT1 subtile flags). `tools/extract-scenery.ts` gives
  each set the rows of the levels.txt level it names (`stamps.level`), at that level's theme, on the set's own pages.
- **Shadows as one picture.** A stamp's shadow tiles are drawn into one picture (`presets.ts` `merged`), so a tree
  stand is three sprites, not seven or eight, and its shadow darkens once where two tiles overlapped. Its floor tiles
  stay tiles: whole, a stamp's floor is a box mostly empty round its diamond, and doubled the stamps' texture memory.
- **Where they lie** (`src/game/stamps.ts`, pure): the endless ground is cut into D2's 8-tile cells; each cell rolls its
  rows, then hashed tries, as D2's rooms do, off preset rooms (a tile's margin, as the scatter keeps), off what the
  `Scenery.reserved` hook keeps (HOR-4918's paths), and off one another. `scenery.ts` lays a cell whole as its
  diamond meets the laid window (`cellMeets`), takes it from the set on the ground at its middle as a room's plot, and
  works its stamps out once (`stampPlacements`, kept for 256 cells a set).
- **Two departures.**
  - A region of 4×4 cells leans every row's chance by 0.25 to 1.75 times together, so thick stretches alternate with
    open ground: D2's levels are a few dozen rooms, and its own variety comes from their presets and borders; an endless
    field of even rolls reads as a carpet.
  - The Dark Wood's blocking stamps keep off a cell's last row and column as well as its first (`lane`), so a lane two
    tiles wide runs along every cell edge. D2's own placing leaves a one-tile gap there, which its trees' blocking
    circles close.
- **Blocking.** A stamp's wall cell blocks with a floor circle as large as its blocked subtiles (`blockRadius`, at most
  56, inside its tile): the trees 49-56, the stones 13-29. The scatter's trees, bushes and rocks blocked nothing (only
  the groves, boulders and crags did); D2's do.
- **The scatter keeps D2's objects.** In a set with stamps, the scattered kinds keep only their objects.txt pieces
  (the corpses, stakes, Fallen camps, bonfires, skull piles, death poles, the containers that open for loot), at the
  rate they had among the tiles, and keep a tile clear of any stamp. Acts III and IV keep the scatter as it was.
- **New sets.** The Cold Plains (`plains`) and the Dry Hills (`hills`) take their own themes, so each now has its own
  set beside the Blood Moor's and the Rocky Waste's (`terrain.ts`).
- **Act V's two types, swapped.** levels.txt gives the Frigid Highlands and the Arreat Plateau the Barricade's type,
  drawn on dirt with snow patches, and the Frozen Tundra the snowy type, drawn on snow with dirt patches. Here the
  Bloody Foothills' dirt takes the dirt type and the snowfields' snow the snowy one: a stamp only fits the ground it was
  drawn on.

## Measures

Counted with `node tools/terrain-shots.ts <dir> --only areas --measure` (new: draw calls a frame over 60 frames on the
WebGL context, sprites in the world layer, Pixi's textures as decoded RGBA), one muted headless Chrome on the GPU at
1280×800, the run opened at each area's time with the monsters off. Before is main at d82acc21 on the main checkout's
extraction; after is this branch on its own. The scenery figure is the act's lights and shrines, the set's pages and any
room's pages in memory at the shot; the floor figure the floor atlases.

| Area | Draw calls | Sprites | Scenery MB | Floor MB |
|---|---|---|---|---|
| Blood Moor | 16 → 16 | 71 → 350 | 13.8 → 16.8 | 1.3 → 0.9 |
| Dark Wood | 16 → 16 | 62 → 338 | 10.1 → 16.6 | 0.9 → 0.9 |
| Dark Wood, beside a room | 16 → 16 | 268 → 573 | 13.1 → 34.7 | 0.9 → 0.9 |
| Rocky Waste | 24 → 24 | 27 → 249 | 12.5 → 22.2 | 0.9 → 0.9 |
| Bloody Foothills | 24 → 20 | 296 → 598 | 44.8 → 48.3 | 0.9 → 0.9 |

- **Draw calls: unchanged** in every area of Acts I, II and V (16-24 a frame before, 16-20 after): the stamps' pieces
  are on their set's pages and batch with the rest. HOR-221 counted 9-11 with the field empty; this count has the hero
  and the HUD.
- **Texture memory: +3 to +10 MB an area** while its set is in (the stamps share the set's pages: 1-3 a set, 0.4-0.9 MB
  of PNG where they were 0.2-0.7 MB). The Dark Wood beside its room counts the Stony Field's set and the room's pages still in as well. The floors are
  a little smaller (one slot, 0.9 MB an atlas).
- **Sprites: up**, 250-600 in the world layer where the scatter laid 30-300: each stamp is a sprite a floor tile and a
  wall, and one for its shadow. A first cut, laying each stamp cell's every tile and shadow piece, had the Dark Wood at
  1,512; drawing each stamp's shadows as one picture and laying only the cells that meet the window brought it to 338.
  The scatter's cells were 160 px; a stamp cell is 1,280 across.
- **Blend cost:** the Cold Plains and the Dry Hills now have sets of their own, so the border from the Blood Moor (and
  the Rocky Waste) holds both sets' pages for its few seconds, as every other area change does.
- **Lanes:** `tests/stamps.test.ts` walks the extracted Dark Wood on the floor, 1/8 of a tile at a time, with a body of
  40 (the biggest walkers' push-out): every lane along every cell edge is open, and every spot the body fits on joins
  the rest (6×6 cells of each row at 100%). Without the lane, D2's own placing closes some cell edges.
- **Shots:** `node tools/terrain-shots.ts <dir> --only areas` for the seventeen Act I, II and V areas, before and after,
  on HOR-4917 in Linear (contact sheets, before on the left).

## Re-extract

`tiles`, then `scenery`, then `automap` (it reads the other two): a few minutes together.

    NODE_ENV=production nice -n 10 node tools/extract-one.ts tiles "<Diablo II folder>"
    NODE_ENV=production nice -n 10 node tools/extract-one.ts scenery "<Diablo II folder>"
    NODE_ENV=production nice -n 10 node tools/extract-one.ts automap "<Diablo II folder>"

## Left for later

- **Paths** (HOR-4918): reserve their tiles through `Scenery.reserved` before stamps are laid.
- **Wild objects' objects.** Object.ds1's stamps carry D2 objects too (DS1 objects); only their tiles are laid.
- **Sprites.** A cell's floor tiles could be drawn into one picture each time it's laid (a render texture), which
  would bring the stamps to a few sprites a cell without the stamps' pages growing.
- **The Lost City** keeps its scatter: D2's stamps there were drawn on sand, the game's Lost City lies on cobbles.
- **Shrines on stamps of their own** (lvlsub's types 5 and 8) and waypoints: not laid.
