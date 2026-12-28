# The game with no GPU, at D2's own size (HOR-9279, 22 Dec 2026)

A player's 2015 4K iMac (iMac16,2) has no GPU in Chromium 152, so the game draws on the CPU through Pixi's canvas renderer: 13 fps median, 10 at the slowest 5% (their COPY DIAGNOSTICS, 8 Dec). This compares that with the world drawn at D2's own size, one backbuffer pixel for a D2 pixel (1067×600 on that screen).

## How it was measured

`tools/perf/software.ts` on the owner's M4, GPU and WebGL off, a 2048×1152 window at 2× (that iMac's). `calm` is Act I a minute in; `fight` is Act V with 120 monsters and a late Sorceress. "Before" is batch/next at f0538a3fa, which starts at 4.5 MP and steps down by itself. The Mac had other work running, and each number is one pass of 4 to 8 seconds, so read them to about 10%.

## Frame rates, median (slowest 5%)

| Where | Scene | Before | At D2's size |
|---|---|---|---|
| Headless Chrome, no 60 fps limit | calm | 53.5 (51.0) at 2048×1152 | 166.7 (151.5) |
| Headless Chrome, no 60 fps limit | fight | 37.9 (35.6) at 1741×979 | 72.5 (63.3) |
| Headless Chrome, page slowed 4× | calm | 6.1 (5.4) at 2828×1591 | 33.3 (29.5) |
| Headless Chrome, page slowed 4× | fight | 3.7 (3.2) at 2828×1591 | 16.0 (14.4) |
| Electron 44, page slowed 3× | calm | 7.6 (7.1) at 2828×1591 | 33.0 (27.9) |
| Electron 44, page slowed 2× | fight | 7.8 (7.1) at 2828×1591 | 28.3 (24.7) |

The headless rows' "at D2's size" is the old build held there (`?res=0.521`); Electron's is the change itself. The slowed rows flatter the change a little: a frame of 100 ms or more counts as a hitch to `AdaptiveScale`, so the old build never stepped down there, as it would at the iMac's 77 ms. The rows with no limit, where it did step down, are the low end: 1.9 to 3.1 times.

## Pixels or the CPU's drawing?

Pixels. In the calm scene a frame took about 35 ms at 4.5 MP, 19 ms at 2.4 MP and 6 ms at 0.64 MP, with the same sprites; the game's own step is under 1 ms. At D2's size a big fight still takes 14 ms, 11 of it Pixi's draw calls: the sprites themselves are then the most of it, and fewer pixels would gain little.

## Not measured

The iMac itself. Its processor is slower than the M4's by a factor nobody has measured, so its frame rate after the change is unknown until its player sends COPY DIAGNOSTICS.
