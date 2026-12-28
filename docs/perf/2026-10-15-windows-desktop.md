# The Windows desktop app lags more than the browser (HOR-306)

A player (15 Oct): lag and rubber banding grow over a run and with more particles, "specifically the desktop windows beta version. On browser its less prevalent." HOR-286 fixed the growth and the slow motion below 20 fps, and HOR-218 capped the backbuffer. This pass checks what's left between Electron and the browser. There's no Windows PC here, so it was checked by reading, on the Mac's Electron 44.7.1 build, and with `tools/perf/fullscreen.ts` (Act V, 400 monsters, a late Sorceress build) on an M4.

## What was there

| Setting | Before | Now |
| --- | --- | --- |
| Hardware acceleration | on; no `disableHardwareAcceleration`, `--disable-gpu*`, SwiftShader or `--use-angle` (ANGLE's default: D3D11 on Windows, Metal on a Mac) | unchanged |
| Frame-rate limits | none; no `--disable-frame-rate-limit` or vsync switches | unchanged |
| GPU on a two-GPU laptop | Chromium's default, and WebGL's `powerPreference: 'default'` | `force_high_performance_gpu` switch (`desktop/main.ts`) and `powerPreference: 'high-performance'` (`src/main.ts`) |
| `backgroundThrottling` | Electron's default (on) | off; on again while the window is minimized or hidden |
| `antialias`, `preserveDrawingBuffer` | off, off | unchanged |
| `resolution` / `autoDensity` | the screen's `devicePixelRatio` through HOR-218's cap | unchanged; 125% and 150% read right (below) |
| `disableDomainBlockingFor3DAPIs` (HOR-197) | on | kept |

- **The GPU.** Chromium's GPU process picks one GPU at startup for every page, so WebGL's `powerPreference` alone doesn't pick the discrete GPU on Windows. Windows also gives an app it doesn't know (`D2 Survivors.exe`) the power-saving GPU. Chrome may be on the discrete GPU through the user's or the driver's settings while the app isn't. This is the likeliest real difference between the two on a gaming laptop. The switch reaches the GPU process (`--force_high_performance_gpu` on the packaged app's GPU helper).
- **Throttling.** With throttling on, Chromium slows a page's timers and stops its frames whenever it thinks the window is hidden. On Windows that includes a window it wrongly takes for covered by another (native occlusion detection, with overlays). With throttling simply off, a minimized window stays "visible": in a test on this Electron, a minimized window kept 85 frames a second and `document.visibilityState` stayed `visible`, so the run would play on behind the taskbar. So the window turns throttling back on when it's minimized or hidden. The page then goes hidden, Game.ts's `visibilitychange` pauses the run, and the frames stop (tested: `hidden` on minimize, `visible` on restore). Electron re-hides a page whose `WasHidden` it swallowed, so the order of events doesn't matter.
- **The display scale.** At 1920x1080 CSS pixels @1.25 the renderer ran at 1.25 (2400x1350, 3.2 MP). At @1.5 the cap brought it to 1.47 (2828x1591, 4.5 MP). A real 1080p screen at 150% is 1280x720 CSS pixels @1.5, which is 1920x1080 and under the cap.

## Software rendering

The renderer string was already in COPY DIAGNOSTICS (HOR-197). Now a renderer that draws on the CPU gets flagged in three places: the report's renderer line starts with `SOFTWARE RENDERING`, the log gets a warning, and the Options hint line reads "Software rendering: update your graphics driver" in red instead of the controls hint. CPU renderers are SwiftShader, Windows' Basic Render Driver (WARP), llvmpipe and Apple's software renderer (`isSoftwareRenderer`). No WebGL at all also counts: Pixi then falls back to its canvas renderer. Chromium turns the GPU off for a session after its GPU process has crashed a few times. Tested with `--disable-gpu` on the Mac app: `renderer: SOFTWARE RENDERING, canvas: no WebGL context`, and the red line in Options. SwiftShader itself couldn't be forced on this Mac build (ANGLE's Vulkan backend wouldn't start).

## Draw calls (HOR-286's follow-ups)

In the Act V fight: 160 to 175 draw calls a frame at every size. Work was 1.6 to 2.2 ms a frame (p50) and CPU + GPU 4.7 to 6.3 ms (p50), at 60 fps, before and after (`powerPreference` changes nothing on a one-GPU Mac). Breaking the batches down: about 140 of about 150 batches in the world layer break on a **blend-mode switch**. Additive spell effects (`groundfirebig`/`groundfiremedium` from Fire Wall and Meteor, `shockhitsm`, `icestormfall`, imp missiles) are depth-sorted between the monsters. Every additive sprite therefore splits the normal ones around it. The number of textures (16 a batch) never broke a batch. There were no floor labels in this fight.

- **The cost on Windows.** Chrome on Windows runs WebGL through the same ANGLE on D3D11 as the app, so a draw call costs the same in both. It's part of why busy fights cost more on a PC than on a Mac, not part of why the app is worse than the browser.
- **Additive effects in one batch.** Drawing additive effects with the normal blend (premultiplied colour with zero alpha adds) would fold most of these batches into a few. It needs an alpha-zero copy of every additive sheet, so it isn't cheap. Moving the effects to a layer of their own would change how they sit among the monsters, which is not D2's look. Left for a profile on a real PC.
- **The floor labels' atlas.** It didn't matter in this fight. Left as it was.
- **Effects far off screen** are culled but still simulated. Ending them early is a gameplay change. Left as it was.
- **The HUD counters** cost about 0.1 ms a frame (HOR-286). Not worth it.

## What only a Windows PC can confirm

- Whether `force_high_performance_gpu` moves the app to the discrete GPU on an NVIDIA Optimus or AMD laptop. COPY DIAGNOSTICS' renderer line shows which GPU is in use, so a player's report shows it.
- Minimize, restore and alt-tab: the run pauses on minimize, and it doesn't throttle when the window is only unfocused or partly covered. A window fully covered by another app, with no minimize, now keeps playing, as D2 does in a window.
- Frame times and draw-call cost on D3D11 next to Chrome on the same PC, and the renderer line from the player who reported this.
