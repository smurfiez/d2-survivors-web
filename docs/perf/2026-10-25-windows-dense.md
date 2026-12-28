# Windows: the desktop app against Chrome and Firefox in a dense fight (HOR-1136, HOR-711)

Players on Windows say the desktop app stutters where Firefox doesn't (HOR-1136, RTX 3090), that it lags in a crowd, even in the smallest window (HOR-711's Discord note, RTX 3060 8 GB), and that the game runs faster once the window loses focus. This pass measured the same dense scenes in the app, Chrome and Firefox on one Windows PC.

**The PC:** the one [2026-10-18-windows.md](2026-10-18-windows.md) measured: Windows 11 Pro (26200), an RTX 3080 (driver 32.0.16.1088), a Ryzen 7 5800X3D, 32 GB, a 3840×1600 display at 144 Hz, DPR 1. **The builds:** origin/batch/after (`574e69a1`). The app is its `desktop/dist`, on a data folder it extracted from `C:\Games\Diablo II` (LoD 1.14). Chrome 155 is the system's own. Firefox is Playwright's Gecko build (Firefox 137, `ms-playwright/firefox-1482`): no other Firefox is installed on this PC. **Chrome and Firefox played the app's own page and files:** `desktop/dist/web` and the app's `d2/`, served over HTTP on 127.0.0.1. So only the browser differed.

## Short answer

- **Nothing reproduces on this PC.** In every scene the app, Chrome and Firefox held the display's 144 Hz: frame p50 6.9 ms, p99 7.1 ms. That held windowed and full screen, focused or not, with the cursor still or moving at about 500 Hz. That's up to 418 enemies on the field, about a hundred piled on screen. Firefox wasn't smoother than the app, and the app wasn't slower focused.
- **D3D11on12 (the app's backend since HOR-727) costs nothing here:** Chrome on Direct3D 11 and on D3D11on12 measured the same, and so did the app.
- **HOR-1136's own diagnostics weren't slow either:** 120 fps median, slowest 5% at 118 fps, frame p95 8.5 ms, CPU p95 0.8 ms, no stalls, the GPU process at 1.1 GB on D3D11on12. Whatever "chops" there is, those numbers don't show a slow frame. They may show a display faster than 120 Hz: 120 frames a second on a 144 or 165 Hz screen is uneven pacing, which reads as judder however fast each frame is.
- **The game's own work stays small:** 1.3-3.1 ms a frame (p95 under 3.5 ms) in the real-driver run, 19-83 draw calls.

## How it was measured

- **The probe**, the same script in every browser: put into `play/index.html` by the local server, and into the app's page over DevTools. It waits 45 s for the crowd to build, then records every `requestAnimationFrame` interval for 30 s, about 4,300 frames, with the page's focus.
- **Scene A, a crowd and no projectiles:** `?class=amazon&terror=40&act=4&god&first=multipleShot`. A level-1 hero in Terror tier 40's Act IV, about a hundred demons piled on her (wave 1, 447 left), every one of them drawn and lit.
- **Scene B, Hell Act IV:** `?class=amazon&carry=endgame&difficulty=hell&t=1080&slots=10&god&first=multipleShot`, a dev build of the same page with a super unique's pack.
- **Scene C, the real driver:** `tools/perf/longrun.ts --target app --mode real --minutes 4 --class amazon --pick bowazon --query 'difficulty=hell&t=1080&slots=10&carry=endgame' --fullscreen`. The harness's driver kites and fights, 170-418 enemies around her.

## Scene A: a Terror 40 crowd, 30 s of frames

| target | window | backend | fps | p50 / p95 / p99 ms | max ms | frames over 1.5× median | over 50 ms |
|---|---|---|---:|---|---:|---:|---:|
| app | 1280×960 | D3D11on12 | 143.8 | 6.9 / 7.1 / 7.1 | 27.8 | 3 | 0 |
| Chrome | 1264×1001 | D3D11 | 143.8 | 6.9 / 7.0 / 7.1 | 27.7 | 3 | 0 |
| Firefox | 1280×955 | D3D11 (Gecko's ANGLE) | 143.2 | 6.94 / 6.96 / 6.96 | 145.8 | 3 | 1 |
| app | 3840×1600 full screen | D3D11on12 | 143.8 | 6.9 / 7.0 / 7.1 | 27.8 | 3 | 0 |
| app, unfocused | 3840×1600 full screen | D3D11on12 | 143.8 | 6.9 / 7.0 / 7.1 | 27.8 | 4 | 0 |
| Chrome | 3840×1600 full screen | D3D11 | 143.8 | 6.9 / 7.0 / 7.1 | 27.7 | 3 | 0 |
| Chrome | 3840×1600 full screen | D3D11on12 | 143.8 | 6.9 / 7.0 / 7.1 | 34.7 | 4 | 0 |
| Firefox | 3840×1600 full screen | D3D11 (Gecko's ANGLE) | 143.3 | 6.94 / 6.96 / 6.96 | 118.1 | 3 | 1 |

The full-screen backbuffer is held at 4.5 MP by `renderScale.ts`, the same in each. Firefox's one long frame came at the measure's start both times.

## Scene B: Hell Act IV, the cursor still or moving

| target | window | cursor | fps | p50 / p95 / p99 ms | max ms |
|---|---|---|---:|---|---:|
| app | 1280×960 | still | 144.0 | 6.9 / 7.0 / 7.1 | 7.2 |
| app | 3840×1600 full screen | circling, about 500 moves a second (DevTools input events) | 144.0 | 6.9 / 7.0 / 7.1 | 7.2 |
| app | 3840×1600 full screen | still | 144.0 | 6.9 / 7.0 / 7.1 | 7.2 |

The hero didn't fight in this scene: `carry=endgame` didn't arm her here. It's a dense field, not an arrow storm.

## Scene C: the driver's bow Amazon, 4 minutes in the app, full screen

| sample | enemies (on / off screen) | missiles | fps | frame gap p50 / p95 ms | game's work p50 / p95 ms | draws |
|---|---|---:|---:|---|---|---:|
| start | 116 / 7 | 1 | 143.2 | 6.9 / 7.1 | 1.3 / 1.8 | 73 |
| 1 min | 271 / 137 | 1 | 143.9 | 6.9 / 7.1 | 2.4 / 2.8 | 35 |
| 2 min | 405 / 11 | 18 | 142.5 | 6.9 / 9.0 | 3.1 / 3.5 | 27 |
| 3 min | 418 / 391 | 0 | 143.9 | 6.9 / 7.1 | 2.7 / 3.0 | 19 |
| 4 min | 170 / 22 | 1 | 143.7 | 6.9 / 7.1 | 1.4 / 1.7 | 23 |

The hero only reached level 4, so few arrows flew (18 at most). The arrow storm of a geared bow Amazon (HOR-527's 50-200) is still to be played on this PC.

## What's left (HOR-711's plan)

1. **The player's display.** HOR-1136's report shows 120 fps, frame p95 8.5 ms and no stalls on a 2560×1440 screen at 1.5×. Ask for the monitor's refresh rate, and a COPY DIAGNOSTICS taken while it chops. If the screen runs at 144 or 165 Hz and the app at 120, the cause is pacing, not cost.
2. **A geared bow Amazon's arrow storm**, the one scene left unmeasured here: a driver run from a Hell checkpoint with the bowazon build (`longrun.ts --mode stepped --from-act 4 --continue 2 --pick bowazon`), app and Chrome, full screen.
3. **A weaker GPU.** Every reported case is GPU-bound with a small CPU, on cards from a GTX 960M to an RTX 4080. This RTX 3080 at 144 Hz has headroom in every scene. A run with `--weak 40` (longrun.ts's stand-in for a slow GPU) in app and Chrome would show whether the app falls behind a browser once the GPU is the limit.
4. **HOR-711's code leads stand,** each a draw-cost saving for weak GPUs, none a Windows fix: the additive missiles on one layer over the units (`effects.ts`, as HOR-919 did for the Assassin's marks), `critCue`'s star built once, and lighting's per-missile passes.
