# D2's real automap: handover to the Mac, 2026-10-15 (HOR-357)

The cloud wrote the extractor and the drawing code for D2's own automap, with tests. It could not see
`MaxiMap.dc6`: it isn't in the website's `d2/` mirror, and the cloud has no MPQs. So whatever D2 does that its art
alone would show (where a cel hangs from, the scale, the blend, the palette) is a guess, and each guess is a named
constant or a single function marked **"Check on the Mac"**. This page is for the agent on the Mac, which has the MPQs:
how to run the extraction, what it should write, what to look at in the game, and what to change if it looks wrong.

The branch is `claude/hor-357-d2-automap`, on top of HOR-336's automap (`claude/hor-336-automap`, not merged yet).
HOR-336's design is `docs/design/2026-10-15-automap.md`.

## What was built

| | file | what |
|---|---|---|
| extractor | `tools/extract-automap.ts` | the new **Automap** step: reads `MaxiMap.dc6`, `AutoMap.txt`, `lvltypes.txt`, `objects.txt`, `tiles.json`, `scenery.json` and the preset rooms' DS1s; writes `automap.json` and `automap/act1.png` … `act5.png` |
| table | `tools/automap-table.ts` | AutoMap.txt read and looked up as D2 does (D2MOO's `DATATBLS_LoadAutomapTxt` and `DATATBLS_GetAutomapCellId`), the orientation → TileName map, the level type → LevelName map, the area, room and symbol lookups. Pure, tested |
| tiles | `tools/extract-tiles.ts` | `tiles.json` now keeps each slot's DT1 `file`, `main` and `sub` index, which the automap looks the tiles up by |
| pipeline | `tools/extract-all.ts`, `tools/extract-one.ts`, `desktop/verify-package.ts` | the step (reads Floor tiles and Scenery), `extract-one.ts automap`, `automap.json` counted as a manifest |
| runtime | `src/game/automapD2.ts` | the manifest, loading the pages, the tile → cel resolution, **every "Check on the Mac" constant** |
| runtime | `src/game/automap.ts` | draws the cels per chunk (one Graphics of textured quads per 16 × 16 tiles, rebuilt only when it changes), the symbols, and HOR-336's outline only on tiles without a cel |
| hooks | `src/game/ground.ts` `tileAt`, `src/game/scenery.ts` `rooms()`, `src/game/assets.ts`, `src/game/Game.ts` | which floor tile lies on a tile, which preset rooms are laid where, loading `automap.json` |
| tests | `tests/automapD2.test.ts`, `tests/automapFallback.test.ts` (+ `tests/automap-hor336.json`) | the lookup on hand-written rows, the orientation map, the cel pick, sequence ranges, tile → cel for an area built as extract-tiles builds it, preset rooms, symbols, the drawing; and the no-art automap drawing exactly what HOR-336's code drew (a golden written by HOR-336's own `automap.ts`) |

Without `automap.json` (the website, an older desktop install) the automap is HOR-336's, unchanged.

## 1. Run the extraction

The Automap step reads `tiles.json` (which needs the new per-slot `main`/`sub`) and `scenery.json` (the preset rooms'
DS1 names, there since HOR-221). So re-extract the floor tiles, then the automap:

```bash
node tools/extract-one.ts tiles "/Applications/Diablo II"
node tools/extract-one.ts automap "/Applications/Diablo II"
```

(or the whole thing: `node tools/extract.ts "/Applications/Diablo II"`). Then `npm run dev`.

**Desktop app.** `npm run desktop:dev` builds it and runs it. At launch the app compares each part's fingerprint
(HOR-219, `desktop/parts.ts`): this branch changes **Floor tiles** (extract-tiles.ts) and adds **Automap**, so an
existing data folder re-extracts just those two, over the rest. Check the setup screen shows only those two running.

## 2. What it should write

- `public/d2/automap.json`: compact JSON (one line; `jq . public/d2/automap.json` reads it). Expect tens of KB, under
  200 KB. Keys: `pages` (5), `cels` (only the cels the game can draw: tens to a couple of hundred), `areas` (one per
  `tiles.json` area, 35, each `tiles` as long as that area's `tiles.json` tiles), `rooms` (one per preset room DS1
  in `scenery.json`, about 70), `symbols`.
- `public/d2/automap/act1.png` … `act5.png`: one atlas, 512 wide, the same layout in each act's palette. A few KB each.
- `public/d2/tiles.json`: each area's `slots` now `{ share, file, main, sub }`.

The step's log says, for each area, how many of its tiles have cels and which, how many rooms have cels, the symbols,
and each kept cel's size and offsets (`cel:WxH@left,top`). Read it before opening the game:

- **Areas.** In D2's own table most of these arenas' open ground has no cel: D2 draws the wilderness grass, sand,
  mesa and snow as nothing, and shows paths, walls, cliffs and the like. Expect cels on Act I's trodden-path tiles
  (Cold Plains, the Moo Moo Farm: "Floor Path A–D", cels 0–3), and on some interior floors (the Arcane Sanctuary, the
  Ice Caves, Nihlathak's Temple), going by a read of the public 1.14d table while planning. Most other areas:
  `0 of N tiles have cels`. That's D2, not a bug.
- **Rooms.** Cottages, Fallen camps, ruins, Kurast huts, Act V farms and houses should have wall cels.
- **Symbols.** `{"shrine":310,"waypoint":307,"portal":null,"townPortal":null}` (D2MOO's `MAPIMGCELL_SHRINE` and
  `MAPIMGCELL_WAYPOINT`; the portals' AutoMap is 0). The game has no waypoints, so 307 is extracted but never drawn.
- **Warnings** to act on: `no AutoMap.txt level for …` (the level type map), `tiles.json from before HOR-357` (re-run
  tiles), `cels named but not in MaxiMap.dc6` (the frame numbering, see `frames.flat()` in the extractor), `set … is
  laid in …` (a scenery set laid in two level types; its rooms take the first).
- **Cel sizes.** A floor or wall cel should be about one tile on the map: about 16 × 8 at D2's 1/10 (see
  `D2_MAP_SCALE`). The offsets say where D2 hangs it (see `CEL_ANCHOR`, `CEL_PLACEMENT`).

## 3. Look at it in the game

Tab opens it. `?god&class=sorceress` skips the menus; `?t=360` starts Act II, `720` Act III, `1080` Act IV, `1450`
Act V. In the dev console `game.automap` has `open`, `seen` and `scale` (0.1 with the art, 1/6 without).

- [ ] **Act I dotted ground.** In the Cold Plains, the trodden-path tiles show D2's dots, picked at random among the
      four, not in a visible pattern. The Blood Moor's plain grass shows nothing but the outline at the explored edge.
- [ ] **Rivers and bridges.** The game's floors have none of D2's rivers, so expect none; if a preset room has water
      or a bridge, its cels should follow it.
- [ ] **Preset rooms.** A cottage or Fallen camp in Act I, a ruin in Act II, a hut in Kurast: their walls are D2's
      wall cels, along the walls you see in the world, not a tile off.
- [ ] **Act V trench, cliff and low wall cels.** The Bloody Foothills' and Frigid Highlands' farms and houses: their
      walls, low walls and edges as D2 draws them.
- [ ] **Shrine symbol.** A shrine shows D2's shrine symbol, not the blue diamond. Stand on it: the hero's cross sits on
      the symbol.
- [ ] **Waypoint symbol.** None in the game; nothing to check.
- [ ] **Red portal.** Still the game's small red oval (D2 has no automap symbol for it).
- [ ] **Blend strength.** The cels as see-through as D2's automap over the game.
- [ ] **Palette colours.** D2's automap colours (its pale grey-white walls, its dotted paths) in each act; compare
      Act I with Act V.
- [ ] **Alignment and scale.** Cels on their tiles at the automap's scale: a tile's cel on that tile, as the hero
      walks over it; no cel drifting from its tile as you walk away from the start.
- [ ] **Outline fallback.** Acts II and IV (desert, mesa) show the thin outline of the explored edge, as HOR-336 did,
      at D2's smaller scale. Where a tile has a cel, no outline is drawn on it.
- [ ] **Marks.** Chests, rare and unique gear, champions, uniques and bosses keep their marks (HOR-336), on the spot
      where the thing is.
- [ ] **Cost.** Open and closed, `automap.render` stays under a millisecond a frame (HOR-286's perf tools, or the
      Performance panel). The first open in an act builds the chunks seen so far once.
- [ ] **Without the files.** Move `public/d2/automap.json` aside: the automap is HOR-336's again (1/6 scale, outline,
      diamonds for shrines).

## 4. The constants to check

All in `src/game/automapD2.ts` unless said. Each has its source in its comment.

| constant | now | source | if it looks wrong |
|---|---|---|---|
| `D2_MAP_SCALE` | 1/10 | BH (slashdiablo-maphack) `Maphack.cpp` and d2bs `Room.cpp`: an automap cell at `((x − y) × 16 / 10, (x + y) × 8 / 10)` for subtile (x, y); `ScreenToAutomap` divides by `p_D2CLIENT_Divisor` | cels look spaced apart or overlapping: compare a floor or wall cel's width (the log) with 160 × scale; 1/16 is the other divisor D2 knows |
| `CEL_ANCHOR` | (0, −40) world | inferred: D2 places a cell from a subtile position; a tile's is its top corner | every cel off by the same amount: change this (e.g. (0, 0) for the tile's middle, (−80, 0) for its left corner) |
| `CEL_PLACEMENT` | `'dc6'` | D2 draws a DC6 cel by its frame's offsets (`src/d2/dc6.ts` box) | cels land in a jumble (the offsets mean nothing): `'centre'` centres each on its tile |
| `OBJECT_SHIFT` | (1, −3) px | BH and d2bs object cells: `+1`, `−3` | the shrine symbol beside the shrine: adjust, or (0, 0) |
| `UNIT_SHIFT` | (8, −8) px | BH and d2bs `ScreenToAutomap`: `+ 8`, `− 8` against the cells | the hero's cross beside the path it walks on: try (0, 0) |
| `AUTOMAP_BLEND` | 0.5, normal | assumed: D2's automap Fade (on by default) is see-through; D2's draw modes are 25, 50, 75 % | compare with a D2 screenshot: 0.75, 0.25, or `'add'` |
| `CEL_SCALE_MODE` | `'nearest'` (was `'linear'`, see 6) | D2 draws the cels 1:1 | `'linear'` smears the dithers |
| `OUTLINE_FALLBACK` | true | the user's call | false for pure D2 (Acts II–V then show almost nothing of the ground) |
| `pickCel()` | a hash of the tile | D2 rolls the automap seed per tile (D2MOO `DATATBLS_GetAutomapCellId`) | a pattern in the dots: change the hash |
| `AUTOMAP_PALETTES` (`tools/extract-automap.ts`) | each act's `pal.dat` | D2 draws through the act's palette | colours off in some act: `'act1'` for all |
| `AUTOMAP_TILE_NAMES` (`tools/automap-table.ts`) | `fl wl wr wtlr wtll wtr wbl wbr wld wrd wle wre co sh tr rf ld rd fd fi` by orientation 0–19 | D2MOO `LevelsTbls.cpp` `gszAutomapTileNames`, `D2CMP.h` `TILETYPE_*` | walls drawn as the wrong pieces |
| `AUTOMAP_LEVEL_NAMES` (`tools/automap-table.ts`) | by lvltypes.txt `Id` | D2MOO `gszAutomapLevelNames` | the log's `no AutoMap.txt level` |
| `SHRINE_TOKENS`, `WAYPOINT_NAME`, `RED_PORTAL_TOKEN`, `TOWN_PORTAL_TOKEN` (`tools/automap-table.ts`) | the game's shrine tokens (`extract-scenery.ts` ACTS), Waypoint rows, `PP`, `TP` | objects.txt's AutoMap column | the log's symbols |
| the corner pieces (`presetCels`, `tools/automap-table.ts`) | an orientation 3 cell also looks up 4 | D2 lays a north corner's two halves in one cell (`tools/presets.ts` does the same) | doubled or missing corner cels |
| `MAXIMAP` (`tools/extract-automap.ts`) | `data\global\ui\AUTOMAP\MaxiMap.dc6`, frames numbered across directions (`frames.flat()`) | the issue | the log's `cels named but not in MaxiMap.dc6` |

## 5. Compare with real D2

1. In D2 (1.14d, 800 × 600, Automap Fade on, the default), walk the Blood Moor and the Cold Plains, and an Act V
   area with a farm, and take screenshots with Tab up: the full-screen automap.
2. In the game, at 800 × 600 or with `?res=1`, open the map on the same kind of ground and compare:
   - **scale:** a cel per tile at the same size against the hero's cross;
   - **alignment:** paths and walls under the world's own;
   - **blend:** how much of the game shows through;
   - **colours:** the walls' grey-white and the paths' dots.
3. Change the constants in `automapD2.ts` (a Vite reload shows it), or the extractor's and re-run
   `node tools/extract-one.ts automap …`.

The game's arenas are open ground, not D2's levels, so the same picture can't be had: D2's automap of the Blood Moor
is mostly its border cliffs, paths and river, which this game doesn't lay. Compare what's there in both: path dots,
cottage and camp walls, a shrine.

## 6. What the Mac found (2026-10-15)

Extracted from D2 1.14d (`extract-one.ts tiles`, then `automap`); headless Chrome on the dev build.

- **The extraction.** 3,286 AutoMap.txt rows in 34 level types; `MaxiMap.dc6` is 1 direction of 1,499 frames, every
  one 16 × 32 with offsets (0, 0). 143 cels kept; `automap.json` 65 KB, each page 512 × 206 (6.5 KB). No warnings: every
  area finds its level, no cel is missing. Symbols `{"shrine":310,"waypoint":307,"portal":null,"townPortal":null}`.
- **The open floors have almost no cels**, and that's D2: of the 35 areas only the Arcane Sanctuary (337, 338), the
  Crystalline Passage and Frozen River (1349-1351) and Nihlathak's Temple (1469-1471) draw any. Act I's wilderness
  floors are grass (main 0 sub 0, no AutoMap.txt row); its trodden-path tiles (0/7, 0/8: Floor Path A-D) are left out
  of the floors as transition pieces (HOR-221's seam check), so the Cold Plains show no dots. The dots show on the
  Fallen camps' floors. 61 of 73 preset rooms have cels (1,048 cells).
- **Placement** (`D2_MAP_SCALE`, `CEL_ANCHOR`, `CEL_PLACEMENT`, `UNIT_SHIFT`): right as written. A floor cel's diamond
  is 16 × 8 in the frame's bottom rows, its left corner on the frame's left edge; drawn from the tile's top corner and
  moved by −`UNIT_SHIFT`, it fills its tile's diamond exactly (checked against the tiles' own diamonds drawn over the
  map at 8× zoom), and the hero's cross sits in the middle of the tile it stands on.
- **`OBJECT_SHIFT`**: right. On a shrine, D2's shrine symbol stands on the hero's cross, its foot at the shrine.
- **`CEL_SCALE_MODE`**: changed to `'nearest'`. Most cels are checkerboard dithers, which `'linear'` smears into a
  flat band of the ground's colour.
- **`AUTOMAP_BLEND`**: kept at 50% normal. The cels are dark in the act palettes (Act I's greys 68,64,60 and
  76,60,48; Act II's red-browns), so they're faint over lit ground at any strength: the floor-path dots can't be seen
  over grass even at 100%. Walls read at 50%. `'add'` glows on sand and snow.
- **Palettes, tile names, level names, corners, frame numbering**: as written. Wall cels lie along the right edges and
  rooms' walls close up; a north corner's two halves both map to the same cel in 1.14d's table.
- **Marks, hero, no-files fallback**: as HOR-336 left them. Without `automap.json`, scale 1/6 and no art.
- **Cost**: Act V (Frigid Highlands, 90-190 monsters), 10 s windows: frame p50 16.7 ms and p99 16.8 ms with the map
  open or closed, also at 4× CPU throttle; `automap.render` 0.01-0.06 ms a frame on average, 3.3 ms at most (the
  first open, building the chunks).
- **Desktop**: against main, only the **Floor tiles** and **Automap** parts' fingerprints change.

## Known gaps

- **Border pieces** (HOR-263) have no D2 identity in `tiles.json`, so a tile first seen while a border piece lay on it
  gets the outline. Rare, and only along a blend.
- **Shadows and roofs** have no AutoMap.txt rows; nothing is drawn for them, as in D2.
- **Blocking scenery** (trees, rocks) keeps HOR-336's faint diamonds, on tiles without a cel; D2 draws none.
- **The corner mini-map** is HOR-356.
