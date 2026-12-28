# Act I's dirt paths (HOR-4918), 2026-10-30

Step 4 of [the world plan](../design/2026-10-30-world.md#4-act-is-dirt-paths-hor-4918-about-2-3-days-after-3), on
top of [the floor stamps](2026-10-30-floor-stamps.md). D2's Act I wilderness has paths of bare earth joining the
town, the level's exits and the preset rooms; ours had none.

## What D2 does

Read from the two code reconstructions in the main checkout's reference/ folder (1.14d's matches 1.10's here) and from
Act I's DT1s in the owner's install.

- **Where they run.** Only Act I's wilderness levels, the Blood Moor to Tamoe Highland, lay paths. The level's ends
  (the Rogue camp's gate, the Monastery Gate, the exits to the next level) and the presets built with a path port
  (some Fallen camps and cottages, the river's bridge) each get a vertex, and each one is joined to a hub: the bridge
  where the level has a river, else the free cell nearest the vertices' middle. The Moo Moo Farm lays none: its level
  builder skips the step.
- **The route.** Each join is searched on the level's grid of 8×8-tile cells, a step to a side neighbour at a time
  (2 a step, the guess the shorter side plus twice the longer), never through a cell a preset holds, the cost bound
  raised by 5 until a route is found.
- **The bends.** Every cell of the route becomes a vertex at its anchor, 3 tiles in from its top sides; each inner one
  is pushed 2 or 3 tiles off it, the direction a quarter turn on from the last (east, south, west, north, from a random
  start). So a path wanders round its cells rather than running straight.
- **The line.** Vertex to vertex a line of tiles is drawn into a mask, each with the tile beside it (below where the line
  runs mostly along x, beside it where along y): two tiles wide.
- **The shapes.** Every masked tile takes a floor tile by which of its 8 neighbours are masked: a 256-entry table gives
  one of 46 sub indexes of the grass's main index 0 (`Act1/Town/Floor.dt1`), 0 leaving it grass. Sub 1 is bare earth,
  the rest dirt with grassy sides and corners. It is the familiar 47-shape set: a corner neighbour counts only with both
  its sides. Two departures in D2's table: the four sides with the two south corners lay sub 42, which has a grassy
  west side (the unused sub 27 is that shape), and a few corner-only arrangements lay a one-sided shape.

## What changed

- **Where they lie** (`src/game/paths.ts`, pure): every room plot of `presets.ts` is a node, its room or, on open
  ground, a crossing cell hashed near the plot's middle that every path to it shares. Each pair of neighbouring plots is
  joined by a hash of the pair, 55% of them (`JOIN`), so paths join up across the field in any direction, with dead ends
  and loops as D2's levels have. A path to a room runs in from the middle of the room's side facing the other plot, to
  the tile beside it, as D2's path ports do.
- **The start**: plot corners lie farthest from every crossing, and a run starts on one (world 0, 0), so at first the
  start's view held no path. As D2's paths leave from the town's gate, the start's plot crosses in the start's own cell,
  its paths run in to the start tile: in 4 of the 6 Act I sets a run opens on its path. In the other two the start's
  plot holds a room, its paths run to it (the Blood Moor's 3 tiles off, the Black Marsh's 10). At the game's zoom
  (1.33, 960 × 600 of the world at 1280 × 800) about 63% of views hold a path; 9% of the ground is path.
- **The route**, as D2's: the cells round the two plots (a ring of one), clear of every room and its tile's margin,
  searched a side step at a time, a turn costing a little more so it keeps straight runs. Every inner cell is bent 2-3
  tiles a quarter turn on from the last, and the line drawn two tiles wide. A port's run-in that would cut a room's
  corner drops the path.
- **The shapes**: our own reduction of the 8 neighbours to the 47 shapes, each given the sub index whose picture it is
  (sub 27 where D2's table has 42). Every path tile's sides and corners meet its neighbours' (`tests/paths.test.ts`).
- **Per plot**: a plot's paths are worked out from the pairs round it (a route stays within a plot of its two), into a
  mask with a tile's ring for the shapes; the last 64 plots and 256 routes are kept.
- **The floor**: `tools/extract-tiles.ts` lays the 46 shapes into Act I's wilds' and the farm's atlases as slots with
  no share, every variant of a straight run's two sides (sub 17, 20, 22, 24: 3-4 each) and one of each other shape,
  56 tiles. `ground.ts` lays a shape where the area's paths run (`pathsOf`, its set's from `terrain.ts` `pathSetOf`).
  The automap finds their cels by their DT1 index, as for any floor tile.
- **Nothing grows on a path**: `Scenery.reserved` now names the set, and keeps both its stamps and its scattered pieces
  off path tiles. Stamps still grow right up to a path's edge, as D2's do.
- **Each set its own**: a set's paths join its own rooms, so at an area's border the paths change with the rooms.
- **The farm**: the ticket's scope, though D2's farm has none. It shares the Blood Moor's set, so its paths are the
  Blood Moor's.

## Measures

Counted with `node tools/terrain-shots.ts <dir> --match a1- --measure` (one muted headless Chrome on the GPU at
1280×800, each area's time, the monsters off). Before is batch/next at 4de6774e on its own extraction (HOR-4915 to
HOR-4917 and HOR-4919 in); after is this branch, tiles and automap extracted again.

| Area | Draw calls | Sprites | Floor MB | All textures MB |
|---|---|---|---|---|
| Blood Moor | 18 → 18 | 350 → 299 | 0.9 → 3.8 | 21.0 → 24.0 |
| Cold Plains | 18 → 18 | 183 → 162 | 0.9 → 3.8 | 28.1 → 23.6 |
| Stony Field | 18 → 18 | 242 → 232 | 0.9 → 3.8 | 20.7 → 23.7 |
| Dark Wood | 18 → 18 | 338 → 239 | 0.9 → 3.8 | 28.4 → 23.8 |
| Black Marsh | 18 → 18 | 569 → 540 | 0.9 → 3.8 | 19.3 → 22.3 |
| Tamoe Highland | 18 → 18 | 328 → 293 | 0.9 → 3.8 | 20.3 → 23.2 |
| Blood Moor to Cold Plains, mid-border | 20 → 20 | 219 → 187 | 1.7 → 7.7 | 48.7 → 54.7 |

- **Draw calls: unchanged** in every Act I area (16-22 a frame, the rooms' shots too): the shapes are on the area's own
  floor page and batch with the ground.
- **Floor memory: +2.9 MB an area** (0.9 to 3.8: 68 tiles where there were 12), +6 MB while a blend holds two Act I
  floors. The all-textures column moves with the run's other art as well (the monsters' pages loaded by then).
- **Sprites: down** 10-100 a view: the floor is a sprite a tile either way, and the stamps and scattered pieces that
  would have stood on a path aren't laid.
- **Shots:** `tools/harness/reports/hor-4918-paths/` (before, after and two contact sheets, before on the left), on
  HOR-4918 in Linear. Paths show from the start in five of the six areas; the Black Marsh's start plot holds a room
  whose join finds no route round it, and its paths start further off.

## Re-extract

`tiles`, then `automap` (it reads tiles.json).

    NODE_ENV=production nice -n 10 node tools/extract-one.ts tiles "<Diablo II folder>"
    NODE_ENV=production nice -n 10 node tools/extract-one.ts automap "<Diablo II folder>"

## Left for later

- **Paths to the field's own ends**: our field has no exits or town, so no path leads off it.
- **Act II's cliffs in path variants** and Act V's road, a fixed chain of presets: not Act I's mechanism.
- **A shared shapes page**: every Act I atlas carries the same 56 shape tiles. One page for the act would save memory
  when two Act I areas are in at once (a blend).
