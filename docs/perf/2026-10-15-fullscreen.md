# Performance: full screen in a late fight (HOR-218)

A player on X: full screen is very slow past Act III, a small square window fine.

## How it's measured

`node tools/perf/fullscreen.ts` builds the game as `npm run perf` does and drives one muted headless Chrome on the Mac's GPU (an M4, Metal through ANGLE). For each window size and density it opens `?class=sorceress&god&t=1700` (Act V, 260 s in) with `Math.random` seeded. It gives her a late build that lights the screen up: Meteor, Frozen Orb, Chain Lightning, Blizzard, Hydra 8 and Fire Wall, cast twice as fast. It stands the Director down, keeps 400 monsters closing in and measures for 5 s each:

- **free**: the page as it runs. The time between frames, and the CPU's work in a frame (the ticker's update: the game's step and Pixi's draw submission).
- **synced**: the same with a 1-pixel `readPixels` after every frame, which waits for the GPU to finish it. A frame's time is then CPU + GPU.
- **no light** and **no shadow**: synced again, with the lighting and then the unit shadows turned off.

The scene had about 310 monsters on screen, 50 to 80 missiles, 45 burning zones, 150 corpses and 165 draw calls a frame at every size.

Caveats:

- A balance harness was running beside it, with a load average of 10 to 23. Before and after were run interleaved, three rounds each, and the tables give the median of the three.
- An M4 keeps 60 fps even at 14.7 MP, so the free frame rate doesn't show the problem here. The synced time does. Most players' GPUs (Intel and AMD integrated, older discrete) fill several times slower, so the same frame costs them several times the M4's GPU time.
- `--weak N` stands in for such a GPU. It draws N faint full-screen quads over everything, from 3 s into the fight, so the GPU's time grows with the backbuffer as a slower GPU's does.

## The cause

`main.ts` drew the world at `min(devicePixelRatio, 2)`, whatever the window's size. A full screen on a high-density display is a huge backbuffer: 1920×1080 CSS at 2× is 8.3 MP, and 2560×1440 at 2× is 14.7 MP. That is 16 times a 1280×720 window. A "windowed square" of about 1000×1000 is 1 MP at 1× and 4 MP at 2×. Every frame fills every pixel several times: the floor, the glow map added over it, units, their shadows, missiles, and the light map multiplied over all of it. Late fights add the most overdraw (more effects, corpses and lights), which is why the lag starts past Act III.

Synced frame time (CPU + GPU) by backbuffer, before (median of 3):

| window | backbuffer | CPU work p50 | CPU + GPU p50 / p95 | GPU share | no light | no shadow |
|---|---:|---:|---:|---:|---:|---:|
| 1280×720 @1 | 0.9 MP | 2.0 ms | 3.9 / 5.9 ms | ~1.9 ms | 3.9 | 4.1 |
| 1920×1080 @1 | 2.1 MP | 2.1 ms | 5.1 / 6.8 ms | ~3.0 ms | 4.7 | 4.7 |
| 1920×1080 @2 | 8.3 MP | 2.0 ms | 9.3 / 11.0 ms | ~7.3 ms | 8.2 | 7.4 |
| 2560×1440 @2 | 14.7 MP | 2.0 ms | **11.9 / 14.6 ms** | **~9.9 ms** | 11.8 | 10.9 |

- **CPU work** stays at 2 ms at every size: the game step and draw submission don't grow with the window. Draw calls stayed at 160 to 170.
- **GPU time** grows with the pixels. It is 5 times as much at 14.7 MP as at 0.9 MP.
- **Lighting and shadows**: turning them off saved 0.1 to 1 ms. They are a small part of it. The lighting draws its two maps at a quarter of the screen, and shadows only draw where units are.
- **On a slower GPU** (`--weak 40`, 2560×1440 @2) the free-running game fell to **34 to 37 fps** (29 ms frames), with the CPU's work at 3 ms. That matches the report: smooth in a small window, and a slideshow full screen once a fight fills up.

**What a wide screen adds.** `Game.layout` fits the 800×600 view's short side, so a 16:9 window shows 1067×600 world units, and a 21:9 one shows 1400×600. A square window shows 800×800, about the same area as 16:9. The extra world is not where the time goes. With the scene at 2560×1440 (and 3440×1440), about 10% of the world layer's sprites were off screen: monsters spawning just past the edge and walking in. Off-screen sprites cost Pixi a little vertex work and no fill at all. Shadows are culled 320 units past the view, and scenery by cells around it.

One gap was real. **Lights weren't culled.** The fight had 93 to 114 lit missiles and fires against `MAX_LIGHTS` of 64, so lights past the edge of a wide view took slots from lights on screen.

## What changed

1. **The backbuffer is capped at 4.5 MP** (`src/game/renderScale.ts` `cappedResolution`, `MAX_PIXELS`).
   - The resolution comes down until the backbuffer fits, never below 1 device pixel per CSS pixel. 1920×1080 @2 draws at 1.47, and 2560×1440 @2 at 1.10.
   - Windows already under it keep their density: 1280×720 at 2× and a 1000×1000 square at 2×.
   - D2's art is nearest-filtered, and the camera already draws a D2 pixel 1.8 (1080p) to 2.4 (1440p) CSS pixels across. Under the cap, a D2 pixel is still at least 2.5 backbuffer pixels across on any 16:9 screen it touches. The browser stretches the canvas the rest of the way.
   - Why 4.5 MP: 3.7 MP took 6.7 ms synced, 4.5 MP 8.8 ms and 5.8 MP 9.3 ms (single runs, noisy). Past about 5 MP the GPU time climbs with nothing to show for it in nearest-filtered art. 4.5 MP is about the "windowed square" that played fine at 2×.
2. **Adaptive resolution** (`AdaptiveScale`, `RenderScale` in the same file; `main.ts`, `Game.ts`).
   - **Measuring.** It times every frame, but judges them only while a run is in play. The menus, the character screen and the skill list are cheap, so they only show the screen's refresh.
   - **Step down.** After 2 s of frames over budget, it steps down `LADDER` (2, 1.75, 1.5, 1.25, 1, 0.85, 0.75). It goes as many rungs as the pixels would have to come down to fit the budget, if all of the time were theirs. The budget is 1.2 × 60 fps's frame, or 1.2 × the screen's own refresh when that's slower (a 30 Hz screen).
   - **Floor.** It never steps below 1.5 backbuffer pixels per D2 pixel, nor below 0.75.
   - **No gain.** If a step down doesn't make frames at least 10% faster, the time isn't the pixels' (it's the CPU's). The step is taken back, and steps down wait a minute.
   - **Step up.** After 20 s on time it tries the rung above. If that proves too much it comes back down, and the wait doubles each time, up to 4 minutes.
   - **Hysteresis.** It only steps down after 2 s over budget. It only steps up after a long run on time, and a failed try lengthens the next wait. Hitches (gaps of 100 ms or more: a load, a hidden tab) are left out.
   - **Window changes.** A new window size or density (going full screen, moving to another monitor) starts again from the new window's cap, keeping the refresh it has learned.
   - **Dev knob.** `?res=1.5` holds the resolution fixed, for comparison. `game.renderScale.changes` lists the last changes.
3. **Lights past the screen's edge are skipped** before they count against `MAX_LIGHTS` (`src/game/lighting.ts`). A light whose ellipse can't reach the screen isn't drawn. The 64 slots go to lights the player can see.
4. **`tools/perf/fullscreen.ts`**: the measurement above. Its options are `--sizes`, `--runs`, `--t`, `--query`, `--weak`, `--settle` and `--probe`.

The desktop app runs the same `main.ts`.

## After

The same scenes, interleaved with the before runs (median of 3):

| window | before backbuffer | after backbuffer | before CPU + GPU p50 / p95 | after CPU + GPU p50 / p95 | CPU work p50, before / after |
|---|---:|---:|---:|---:|---:|
| 1280×720 @1 | 0.9 MP (1×) | 0.9 MP (1×) | 3.9 / 5.9 ms | 3.8 / 5.4 ms | 2.0 / 1.9 ms |
| 1920×1080 @1 | 2.1 MP (1×) | 2.1 MP (1×) | 5.1 / 6.8 ms | 4.6 / 6.2 ms | 2.1 / 1.9 ms |
| 1920×1080 @2 | 8.3 MP (2×) | 4.5 MP (1.47×) | 9.3 / 11.0 ms | **6.9 / 9.7 ms** (−26%) | 2.0 / 2.1 ms |
| 2560×1440 @2 | 14.7 MP (2×) | 4.5 MP (1.10×) | 11.9 / 14.6 ms | **6.7 / 9.0 ms** (−44%) | 2.0 / 2.2 ms |

The GPU's share at 2560×1440 @2 fell from about 10 ms to about 4.5 ms a frame. Every run held 60 fps on the M4 free-running.

On a slower GPU (`--weak`, 2 runs each, free-running):

| | before | after |
|---|---|---|
| `--weak 40`, 1920×1080 @2 | 58 to 60 fps (2×, 8.3 MP) | 60 fps (1.47×) |
| `--weak 40`, 2560×1440 @2 | **34.5 / 37.3 fps**, 27 to 29 ms frames (2×) | **60 / 60 fps** (1.10×, the cap alone) |
| `--weak 200`, 2560×1440 @2, held at the cap (`?res=1.1`) | | 32 fps, 31 ms frames |
| `--weak 200`, 2560×1440 @2, adaptive | | **60 fps**: stepped 1.10 → 0.85 two seconds into the load, then 0.85 → 0.75 |

## Follow-ups

- Real numbers from a player's machine would settle the cap. A `?perf` overlay showing the frame time and `game.renderScale.resolution` would let players report them.
- `MAX_LIGHTS` (64) is reached in late fights even with off-screen lights skipped: 93 to 114 lit sources against 64 slots. Raising it costs little (two quarter-size maps). It's a look change, so it was left alone here.
