# The Windows desktop app's performance (HOR-466)

Two Windows players at the r/diablo2 AMA (16 Oct), both on the desktop app, both fine in the browser:

- One player's frame rate fell from 120 fps to 5 as bosses came and the ground changed, in the desktop version alone.
- Another found memory growing: unplayable by Act II in a window, and stuttering badly by Act V in full screen.

The user: the Mac app plays perfectly on the Mac mini. There's no Windows PC here. So this pass reviews the code paths that differ on Windows, measures the desktop app against the website on this Mac, takes what measures, and says what to ask the players.

## Short answer

- **On this Mac the desktop app plays exactly like the website.** It does so on the Mac's own data folder and on a Windows-like one, PNGs with WAV audio. Over four full runs, Act I to Baal in real time (the app on each data folder, the changed app on the Windows-like one, the website), frames were 85 fps (the display's refresh) with p95 12.7 to 13.4 ms. In each run 1 or 2 frames went over 100 ms, none of them at an act boss's arrival, an area's border or an act change. Each act change took 1.68-1.71 s behind the loading screen in all four. Memory in the renderer and the GPU process is the same as the website's. The JS heap stays flat. The main process holds 30 to 50 MB more, with no growth.
- **Nothing found here explains a desktop-only drop to 5 fps or a desktop-only leak.** The likeliest causes are an older build (the website is always the newest; the app wasn't, before HOR-396), the GPU or software rendering on that PC, or Windows' own file and GPU costs. The new COPY DIAGNOSTICS lines (below) tell these apart.
- **What changed:** app:// reads files in 1 MB chunks, asked of the disk off the main thread. Two acts' monster pages came in 30% sooner, for 23% less main-process CPU. COPY DIAGNOSTICS gets a **stalls** line on the website and the app, and a **desktop** line in the app: each process's memory and peak, GPU fallback, GPU process crashes, and the audio format.
- **Not done, because they measured worse or nothing:** WebP in the desktop extraction (it costs 65% more decode CPU for a third fewer bytes), cache headers for app:// (no cache applies to it), and preloading the next act or releasing the last one's textures (both are already done, and measured).

## Builds: could the reports predate the fixes?

| fix | first build | what it changed for the desktop app |
|---|---|---|
| updater (HOR-186) | 20261014.4 | builds 20261014.1-3 never update themselves |
| HOR-218, backbuffer cap | 20261015.18 | full screen on a big or high-density screen |
| HOR-286, long runs | 20261015.36 | every off-screen sprite was drawn, so frames grew slower over a run: "unbearable by Act II" |
| HOR-306, GPU and throttling | 20261015.38 | the integrated GPU on two-GPU laptops; throttled when Windows took the window for covered |
| HOR-396, updates | 20261016.20 | before it, a downloaded update went in only when the app quit, and was looked for at launch and every 4 hours |

**Yes, they could.** The website is always the newest build. Before HOR-396 a player who kept the app open, or whose silent update didn't install, played an older build than the website they compared it with. The second report fits a build before .36 exactly: lag growing with the run, worse by Act II. The live feed offers Windows 20261017.2 today, the same as the Mac. Their build number (bottom left of the menu) settles it.

## What differs on Windows, ranked

The game itself is the same code in both. The desktop app differs in how it gets its files (`desktop/main.ts serve`), what the player's own extraction wrote, and Electron's switches. Each risk is listed with what would confirm it.

1. **An older build** (above). *Confirms:* the build number, and the `build:` line of COPY DIAGNOSTICS.
2. **The GPU: software rendering, or the GPU process crashing under the load of a boss's art.** The app forces the high-performance GPU (HOR-306), and `disableDomainBlockingFor3DAPIs` (HOR-197) lets the page get WebGL back after a GPU reset. But after a few GPU-process crashes Chromium turns the GPU off for the session, and WebGL then draws on the CPU, or not at all. A drop from 120 to 5 fps is the size of that difference. An act boss's arrival and an area's border are when the most new textures go up (up to 64 MB a page). That is where a starved or failing driver would show. *Confirms:* `renderer:` (which GPU; `SOFTWARE RENDERING`); `display: lost N times`; the new `desktop:` line's `GPU webgl …` (enabled, or `unavailable_software`) and `processes gone: GPU crashed …`; the `stalls:` line with `act boss up, art loading`. Chrome on the same PC uses the same ANGLE on Direct3D 11, so a GPU fault that only the app shows points at the GPU it picked (the forced high-performance one) or at its driver profile.
3. **Windows' cost per file: Defender's real-time scan, and Node's file reads.** The app reads every file from the data folder through the main process: a run fetched 5,087 files, 345 MB (WAV: 445 MB). There is no HTTP cache for app://, so a look dropped and asked for again is read again. The website gets the same files from Chrome's cache, which Defender also scans. On Windows each open goes through the file-system filters, and Node's reads go through a 4-thread pool. The main process's own share is small (12 s of CPU over a 34-minute run, against the renderer's 576 s). Slow reads would show as art arriving late, not as slow frames. *Confirms:* `stalls:` with `art loading`; a long loading screen between acts; whether adding `%APPDATA%\D2 Survivors` to Defender's exclusions changes it.
4. **WAV audio on Windows** (no afconvert there: `D2_AUDIO=wav`). Music is 269 MB instead of 28, and sounds 95 MB instead of 28. Measured here, it's bytes on disk and nothing more. Music streams through `<audio>`: eight tracks read through at 16× left the renderer where it started (267 → 251 MB). Every sound decodes to the same 400 MB of buffers either way, and the WAV bytes go once decoded. *Confirms:* the `desktop:` line's `audio wav`.
5. **The updater downloading mid-run.** Since HOR-396 the app looks every 30 minutes and on focus. A new build (32 builds on 16 Oct) downloads a 114 MB unsigned installer in the background, and Defender scans it. That's a burst of disk and CPU during play on a slower PC. *Confirms:* "Downloading update" in the bottom-left corner as it stutters.
6. **Memory across acts.** It doesn't grow on this Mac (tables below). Textures and the MonsterBank fall at each act's start: Act I's art goes as Act II's comes. The renderer holds each monster page twice, as a decoded bitmap (Pixi's, kept for a lost context, HOR-197) and on the GPU. That's the same on the website. On an integrated GPU both copies are system RAM. *Confirms:* the `desktop:` line's memory and peaks by process. A leak shows as one process's peak far above the others' and growing between copies.
7. **ANGLE on Direct3D 11.** It's the same in Chrome on Windows, so it can't make the app worse than the browser by itself. Draw calls and blend switches are HOR-306's notes.

## Measured on this Mac

An M4 Mac mini (10 cores, 16 GB) on an 85 Hz 3840×1600 display, Electron 44.7.1 (Chromium 152). Another agent's balance harness ran beside it throughout, so the times are noisy and the comparisons are within this session.

`tools/perf/desktop.ts` plays one run in real time with the balance harness's driver (god mode, the smart Sorceress, kiting). It goes from Act I through Baal at 1280×800 @1, seeded, muted, and records:

- every frame;
- the moments that load: act changes, act bosses, super uniques, area borders;
- every 10 s, each process's memory (macOS phys_footprint, which counts the GPU's unified memory), the JS heap, Pixi's textures and the MonsterBank;
- for the app, also the main process's V8 heap, its external memory and its open files.

There are three targets:

- **app, Mac data:** the desktop app on a clone of the Mac's own extraction (PNG at zlib level 1, AAC);
- **app, Windows-like data:** the same with its Sounds and music part re-extracted by the app with `D2_AUDIO=wav`, as a PC writes it;
- **website in the app's Electron:** `tools/perf/web-shell.cjs`, the same window and switches, the site as Caddy serves it (`serve.ts`: WebP, hashed URLs, the browser's cache). Only how the files come differs.

Each page is the same build with the dev build's `window.game` hook.

### Frames

| | fps | p50 / p95 / p99 ms | frames over 50 / 100 ms in the run | worst at an act boss's arrival (8 s) | worst at an area border | each act change behind the loading screen |
|---|---:|---|---:|---|---|---|
| app, Mac data (34 min, to Baal's death) | 84.9 | 11.8 / 12.7 / 12.9 | 3 / 2 | 42.5 ms (Duriel) | 40 ms (Cold Plains) | 1.68-1.69 s |
| app, Windows-like data (33 min to Baal) | 85.0 | 11.8 / 13.0 / 13.7 | 1 / 1 | 40.1 ms (Diablo) | 16.2 ms | 1.68-1.69 s |
| website in Electron (35 min, to Baal's death) | 84.9 | 11.8 / 13.4 / 13.7 | 4 / 1 | 53.4 ms (Mephisto) | 26 ms | 1.68-1.71 s |

None of the frames over 100 ms came at an act boss, a border or an act change. Each run had one in Act I, outside every moment's window. The app's Mac-data run also had one at Coldworm the Burrower's arrival (309 ms, once).

### Memory (MB; phys_footprint by process)

| | main | renderer | GPU | all | JS heap, lowest in the minute | textures | MonsterBank (peak) |
|---|---:|---:|---:|---:|---:|---:|---:|
| **app, Mac data**: Act I start | 94 | 383 | 256 | 740 | 62 | 39 | 32 |
| Act II start | 75 | 622 | 390 | 1102 | 72 | 116 | 92 (219) |
| Act III start | 95 | 671 | 410 | 1191 | 68 | 110 | 115 (223) |
| Act IV start | 92 | 747 | 502 | 1356 | 74 | 174 | 147 (223) |
| Act V start | 100 | 831 | 441 | 1387 | 81 | 144 | 170 (223) |
| end | 71 | 655 | 429 | 1170 | 69 | 177 | 158 (231) |
| **app, Windows-like data**: Act I start | 103 | 393 | 252 | 755 | 66 | 39 | 32 |
| Act II start | 83 | 601 | 356 | 1055 | 68 | 105 | 92 (219) |
| Act III start | 74 | 889 | 408 | 1386 | 67 | 138 | 115 (228) |
| Act IV start | 110 | 1079 | 433 | 1637 | 80 | 111 | 147 (228) |
| Act V start | 99 | 1059 | 456 | 1629 | 89 | 116 | 95 (228) |
| **website in Electron**: Act I start | 49 | 380 | 252 | 698 | 64 | 39 | 32 |
| Act II start | 45 | 597 | 412 | 1074 | 73 | 117 | 92 (208) |
| Act III start | 46 | 620 | 398 | 1085 | 70 | 98 | 115 (221) |
| Act IV start | 47 | 762 | 489 | 1319 | 76 | 179 | 147 (221) |
| Act V start | 47 | 828 | 459 | 1356 | 70 | 131 | 170 (221) |
| end | 45 | 677 | 462 | 1204 | 69 | 211 | 158 (221) |

- **No leak in any of them.** The JS heap stays at 60-90 MB. Textures and the bank stay inside the bank's budget (225 MB of looks, HOR-201) and fall back at act starts.
- **The renderer and the GPU process are the website's own in the app with the Mac's data.** The main process holds 30-50 MB more: the protocol handler, with Node's heap at 6-8 MB and 4-30 MB of file buffers waiting for its GC. Its open files stayed at 137-138 all run, so no stream is left open.
- **The first Windows-like run's renderer sat 200-330 MB higher from mid Act II on.** The audio experiments under risk 4 (WAV music, every sound decoded) don't reproduce it, and a second run on the same data didn't either ("After", below). It was that run's, not WAV's. That run also paused from Baal's fight on with its window hidden. A renderer near 1 GB on a PC with 8 GB and an integrated GPU would be worth watching all the same. The `desktop:` line's page memory and peak show it from a player.
- **CPU over a run:** main process 12 s (app) against 5 s browser + 5 s network service (website); renderer about 490-580 s and GPU 350-410 s in all three.

### Load bursts, app:// against HTTP/2

The same page (the title) and the same files: Act I's and Act II's monster looks, 552 files, 76 MB, fetched at once as the MonsterBank does.

| | burst | main process (browser) CPU | network service CPU | renderer CPU | worst frame meanwhile |
|---|---:|---:|---:|---:|---:|
| app://, as before | 126-168 ms | 0.29-0.43 s | — | 0.17-0.24 s | 12.5 ms |
| HTTP/2 from serve.ts, headless Chrome | 153-674 ms | 0.10-0.12 s | 0.22-0.72 s | 0.28-0.37 s | 16.8 ms |
| app://, decoded as well | 373-391 ms | 0.46-0.54 s | — | 1.13-1.23 s | 12.8 ms |
| HTTP/2, the website's WebP, decoded | 477-1025 ms | 0.14-0.15 s | 0.35-0.75 s | **1.95-2.00 s** | 16.8 ms |

- **app:// is no slower than the network on this Mac**, and no frame waited for it.
- **Lossless WebP costs 65% more decode CPU** than the desktop's PNGs for the same pages, for 34% fewer bytes (50 MB against 76). The website wants the bytes. The desktop reads from its own disk, so WebP twins in the desktop extraction would make every act's loads heavier. They also need cwebp: libwebp is BSD and could be bundled, but there's nothing to gain. **Not done.**
- **Cache headers for app://** would change nothing. Chromium's HTTP cache is the network service's, and app:// is answered by Electron's own loader. `fetch()` responses aren't kept in Blink's memory cache. The one consumer that keeps media, `<audio>`, kept nothing (WAV music, above). **Not done.**
- **Preloading the next act, releasing the last one's textures:** both are there already. The MonsterBank asks 25 s ahead and for the next act's opening once the act boss is up. Areas preload 20 s ahead. `Director.nextAct`, `Scenery.setAct` and `Ground` free the last act's art (HOR-197). The tables show it: no act change stalled, and the textures fall at each act's start. **Nothing to add.**

### The protocol handler

The handler's own cost, with every alternative in a hidden window on the same files (five rounds each, main-process CPU by `process.cpuUsage`). Two acts' monster pages, 552 files, 76 MB:

| app:// answered with | burst (median) | main process CPU (median) |
|---|---:|---:|
| `statSync` + a 64 KB `createReadStream` (as it was) | 159 ms | 368 ms |
| async `stat` + 1 MB reads | **103 ms** | **279 ms** |
| `readFile` whole into the Response | 128 ms | 284 ms |
| `net.fetch(file://…)` | 242 ms | 939 ms |

With Act I-II's monster sounds too (1,184 files, 98 MB, WAV), the 64 KB stream took 252 ms / 625 ms and 1 MB reads 197 ms / 532 ms. Small files gain little: each is one read either way.

**Changed (`desktop/main.ts serve`):** the stat is asked off the main thread (`fs/promises`), and files are read in 1 MB chunks. Ranges still stream as before, so music plays as it did. In the app itself, interleaved before and after, 3 launches × 4 bursts of the same 552 monster pages (each launch's first burst left out): **158 → 110 ms a burst (−30%), main-process CPU 0.35 → 0.27 s (−23%)**. With the sounds mixed in it measured the same either way (185 / 188 ms, 0.44 / 0.44 s). On Windows each 64 KB read was a trip through Node's 4-thread pool and the file-system filters, and a stat blocked the thread that also takes the window's input. Now a page is one or a few reads.

## What changed

1. **app:// reads in 1 MB chunks, its stat off the main thread** (`desktop/main.ts`, above).
2. **COPY DIAGNOSTICS, `stalls:`** (`src/game/frameStats.ts` `StallLog`, website and app). It counts runs of frames over 50 ms in a row that add up to a quarter second or more, in play since the page opened. It keeps the three longest: how long, at what frame rate, and where the run stood. "Where" is the act and its clock, `act boss up` while the act boss stands, and `art loading` while the MonsterBank waits for a look. For example: `stalls: 1 in play, 1.1 s in all; longest 1.1 s at 7 fps (Act I 0:08)`, forced here with a busy loop. The frames line covers only the last half minute, so a stall at a boss was gone from it by the time a player opened Options.
3. **COPY DIAGNOSTICS, `desktop:`** (app only: `desktop/main.ts` `watchProcesses`, through `preload.ts`'s `window.d2app`; `diagnostics.ts` `formatDesktop`). It's read from the main process as the report is copied. It gives each kind of process's memory now and at its peak (Windows' private bytes, what Task Manager shows), Chromium's WebGL and compositing status, the GPU and page processes that went away with their reason and exit code, and how the data was extracted. For example, from a dev run (whose version is 0.0.0) on the Windows-like data, 16 s in: `desktop: memory main 183 MB (peak 183), GPU 78 MB (peak 78), page 116 MB (peak 116), other 46 MB (peak 46); GPU webgl enabled, compositing enabled; processes gone: none; data extracted by 0.0.0, audio wav`.
4. **Tools:**
   - `tools/perf/desktop.ts`: the run above, for `--target app|shell|chrome`;
   - `tools/perf/electron.ts`: the app launched under CDP, with its main process's inspector;
   - `tools/perf/web-shell.cjs`: the website in the app's Electron;
   - `tools/perf/desktop-table.ts`: the tables.

Nothing here changes the game's rules, art or sound.

## After

The changed build (1 MB reads, the new diagnostics) on the Windows-like data, the same way, to Baal's death in 32 minutes:

| | fps | p50 / p95 / p99 ms | frames over 50 / 100 ms | worst at an act boss's arrival | each act change | main process CPU over the run |
|---|---:|---|---:|---|---|---:|
| before (first Windows-like run, 33 min) | 85.0 | 11.8 / 13.0 / 13.7 | 1 / 1 | 40.1 ms (Diablo) | 1.68-1.69 s | 11 s |
| after (32 min) | 85.0 | 11.8 / 13.3 / 13.7 | 1 / 1 (100.6 ms, in Act I) | 23.6 ms (Diablo) | 1.68-1.70 s | 10 s |

| after, MB | main | renderer | GPU | all | JS heap | textures | bank (peak) |
|---|---:|---:|---:|---:|---:|---:|---:|
| Act I start | 96 | 406 | 242 | 751 | 67 | 40 | 32 |
| Act II start | 79 | 614 | 364 | 1072 | 84 | 93 | 92 (209) |
| Act III start | 77 | 657 | 437 | 1186 | 69 | 122 | 115 (221) |
| Act IV start | 79 | 687 | 469 | 1250 | 71 | 162 | 147 (221) |
| Act V start | 80 | 815 | 453 | 1363 | 71 | 124 | 170 (221) |
| end | 69 | 738 | 456 | 1278 | 77 | 200 | 158 (221) |

- **Frames and act changes are as before**, and as the website's: no stall at any boss, border or act change.
- **The renderer stayed with the Mac-data and website runs' (614-815 MB)**, not the first Windows-like run's 1,000-1,080. So that run's extra 200-330 MB was that run's, not WAV's, as the two audio experiments said.
- **Over a whole run the handler's saving is lost in the noise** (10 against 11 s of main-process CPU in half an hour). It shows in the bursts, where the pages come at once: 30% sooner. On this Mac that's 158 against 110 ms for two acts' worth. It's sized for a PC where each read costs more.
- **Open files 138-140, the main process's heap 6-7 MB**: nothing held.

## What to ask the Windows players

1. **Their build number**: bottom left of the main menu (`Build 20261017.2 · …`). It's also COPY DIAGNOSTICS' `build:` line. Anything before 20261015.36 is the long-run lag HOR-286 fixed. Before 20261016.20, updates went in only on quitting.
2. **COPY DIAGNOSTICS** from Options, **right after it happens**, in the run. Which lines answer what:

   | hypothesis | lines |
   |---|---|
   | an older build | `build:` |
   | software rendering, or the wrong GPU | `renderer:` (`SOFTWARE RENDERING`, the GPU's name: Intel/AMD integrated or the discrete one), `desktop: … GPU webgl …` (`unavailable_software` = fell back) |
   | the GPU process crashing (a driver reset at a boss) | `display: lost N times`, `desktop: … processes gone: GPU crashed (…)`, the errors at the end (`WebGL context lost`) |
   | stalls while art loads (a slow disk, Defender) | `stalls:` with `art loading` or `act boss up`; `monster art:` |
   | GPU-bound frames | `frames:` (CPU p95 small, frames slow); `render scale:` stepped down |
   | a memory leak, and which process | `desktop: memory …` now and peak by process; `memory:` (the page's JS heap) |
   | WAV audio | `desktop: … audio wav` |

3. **The same moment in Chrome or Edge** on the same PC, with its COPY DIAGNOSTICS. Same GPU line? Same `stalls:`?
4. **Their PC:** CPU, RAM, GPU or GPUs (laptop?), the screen's size, refresh and Windows scaling, and whether it's full screen (F11) or windowed.
5. **Whether "Downloading update" was in the bottom-left corner** when it stuttered.
6. **Whether adding `%APPDATA%\D2 Survivors` to Windows Security's exclusions** (Virus & threat protection → Exclusions) changes the stutter at bosses and area changes.

## Follow-ups

- **AAC on Windows.** The Windows extraction writes 270 MB more audio, at no measured frame or memory cost here. An encoder bundled into the extractor would cut the data folder from about 1.0 GB to the Mac's 0.72 GB. That could be Opus in WASM (libopus is BSD, and Chromium plays it), or Media Foundation's AAC through a native module. It's a size change, not a speed one.
- **The decoded copy of each monster page** the renderer keeps beside the GPU's: up to about 200 MB at an act's peak, on the website and in the app. Letting it go after the upload would need another way back from a lost context than Pixi's re-upload (HOR-197).
- **A profile on a real Windows PC** with the app and Chrome side by side, as HOR-306 asked. `tools/perf/desktop.ts --target app|chrome` would need its process sampling (`ps`, macOS's `footprint`, `lsof`) swapped for Windows' own first.
