# The world's draw calls, and what the lag reports share (HOR-711, 3 Nov)

About 150 lag, low-FPS and stutter reports since 17 Oct, in every language. This pass read 38 of them with diagnostics (29 Oct to 3 Nov, newest first), profiled dense fights on the Mac, and cut the world's draw calls by about five times, with the same picture.

## Short answer

- **What the reports share:** the website on Windows, on NVIDIA RTX cards, through Chrome's Direct3D 11 (21 of 21 Windows web reports; five more are Brave with the renderer hidden). The game's own work stays small (CPU p95 2-12 ms) while the frame's p95 is 42-543 ms. The heavy cases are all long sessions (45-230 minutes up), and stalls come faster as a session goes on: one player's sends read 74 stalls at 99 minutes, 98 at 110 and 107 at 116. Short sessions on the same cards are clean.
- **Two players say a 1 px window resize makes it smooth again** (HOR-5997, HOR-6109). The desktop app, on D3D11on12 since HOR-727, has few stalls (10 in 431 minutes).
- **No class or skill stands out:** Amazon 10 reports (bow or javelin), Sorceress 9 (Hydra in 6), Barbarian, Necromancer and Paladin 4 each. The render scale stepping down to 0.75 doesn't stop the stalls, so it isn't fill.
- **Fixed here, the draw count:** in a Terror 40 fight the world drew 104-147 batches a frame, nearly every one cut by a switch between added art (missiles, flames, lit parts) and normal art. Now 13-21, every pixel the same.
- **Not fixed here:** the long-session slowdown on Chrome's Direct3D 11. It's the GPU process's own memory growing (HOR-727, HOR-849, [2026-10-18-windows.md](2026-10-18-windows.md)), which this Mac can't reproduce. The resize the players found is the next lead (below).

## The reports

| | |
|---|---|
| Platform | Windows web 21 (Chrome, Edge, Brave, Vivaldi), desktop app 3, other platforms 10 |
| GPU (Windows web) | NVIDIA RTX 2060 to 5070 Ti and 4090, every one through ANGLE Direct3D 11; no AMD, no integrated |
| Builds | heavy stalls on every build from 20261029.4 to 20261103.1; no jump at 20261101.1 |
| Worst | HOR-5547 (35% of the time stalled, 26 a minute at 99 min), HOR-5166 (4,419 stalls, 1,949 s in 226 min), HOR-5875 (3,711, 2,260 s in 209 min) |
| Clean | HOR-6212 (4 min up), HOR-5271 (an RTX 4090, 38 min, one stall), HOR-6109 after a resize |

The freed-texture render error (`addressModeU`) is in 8 reports, all on 20261030.2; the stalls stayed after it was fixed.

## The draw count

**Measured:** the dev build in the app's browser pane on an M4 (ANGLE Metal), 1024×768 at 1×, `?terror=40&act=4&god&slots=10&power=30`, a level-up's cards stubbed out and the kit set over the console. The WebGL context's `drawElements` and `blendFunc` counted per frame. Each pair of rows is the same fight with the layer's batcher swapped live.

| fight | batcher | draws a frame (p50 / p95) | blend switches a frame |
|---|---|---:|---:|
| bow Amazon (Multiple Shot, Strafe, Guided, Freezing and Immolation Arrow, Valkyrie), 120-184 monsters, 30-67 missiles | Pixi's | 104-122 / 119-141 | 91-109 |
| | the world's | 19-22 / 21-23 | 2 |
| lightning Sorceress (Charged Bolt, Lightning, Chain Lightning, Nova, Thunder Storm, Hydra, Static Field), 106-108 monsters | Pixi's | 131-134 / 146-148 | 112-128 |
| | the world's | 13-14 / 14-15 | 2 |

Most of the switches came from the monsters' missiles (an Act IV crowd's fire bolts: 96 added sprites among 424 normal ones in one frame), then the monsters' own added frames, then the hero's.

**The same picture:** four frames rendered with each batcher, the game held between them, read back with `readPixels`: 0 pixels differ, with 320 added sprites in the layer. REPORT's screenshot (an extract into a transparent texture) also matched to the pixel and the alpha. Under the Cow tier's hue filter the layer goes back to Pixi's batches by itself (105 draws with either batcher, 0 pixels differ).

**GPU time on the M4** (`EXT_disjoint_timer_query_webgl2` around the stage's render): 0.31-0.34 ms a frame with Pixi's batches, 0.36-0.38 with the world's. The M4 never had a problem here. What 120 fewer draws and blend switches save is the per-draw work in the browser's GPU process and the driver under it, which is where the reports' frames go. On this Mac that process is shared with the whole Claude app, and its CPU time read as noise either way, so the Windows side still wants a measure on a Windows PC (below).

## How

`src/game/worldBatch.ts`. Pixi adds premultiplied art with (ONE, ONE): the screen's colour plus the sprite's. Its normal blend is (ONE, ONE_MINUS_SRC_ALPHA): the sprite's colour plus the screen's times one less the sprite's alpha. With that alpha zero the two are the same sum. So the world layer's batcher reads an added sprite as normal when it lays batches out, flags its four vertices, and the batch shader gives a flagged vertex an alpha of zero. Only the alpha written differs, and the canvas is opaque. A sprite whose alpha is read later (a filter or mask on it or a container above it, or a filter over the whole field) keeps Pixi's add.

## What's left (HOR-711)

1. **The resize.** Two players say a 1 px resize makes a slowed session smooth again. A resize gives the canvas a new backbuffer and resets the render scale. If that clears the Direct3D 11 slowdown, the game can do the same itself once frames drift (a few stalls a minute after the first half hour, on a Direct3D 11 renderer). This needs the owner's Windows PC: a long `tools/perf/longrun.ts` run in Chrome on D3D11, a resize at the slow point, and the GPU process's memory and the frame's p95 before and after.
2. **The draw count on Windows:** the same fight in Chrome on D3D11 with this branch and without it (`tools/perf/fireKit.ts`'s draw counter), to put a number on what the cut saves on the players' backend.
3. **The other leads stand:** `critCue`'s Graphics built per crit (strikes.ts), and the lights' two render-to-texture passes a frame (lighting.ts).
