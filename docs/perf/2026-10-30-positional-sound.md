# Positional sound: loudness and voices (HOR-4947, 30 Oct)

HOR-4947 places the world's sounds as D2 1.14d does: panned and faded with their distance from the hero, never started past their sounds.txt Falloff, and with every voice in use the higher Priority, then the nearer, keeps it (the hero's own at +80). This checks the loudness against [HOR-470's](2026-10-17-sound-levels.md) and counts the voices in a dense Hell fight, before and after.

## Short answer

- **No clipping.** True peaks stay at -3.0 dBTP or under, the limiter's ceiling, in every scene.
- **A little quieter.** Act I's quiet minute goes from -16.4 to -17.1 LUFS; Act IV's busy one from -15.2 to -15.4, and the dense Hell fight's the same. The far sounds now fade, as D2's do. The master stays at -2 dB: Act I's is 1 dB under web games' usual -14 to -16, inside a seeded minute's spread.
- **The hero is never crowded out.** In the Hell fight, 203 of her own sounds (her skills, blows and hit) were cut with all 48 voices in use. Placed, none are: the far and lesser sounds give her their voices.
- **The voices go to what's near.** 1,599 of the Hell fight's sounds take a farther or lesser sound's voice; 3,567 are past their reach and never start.

## How it was measured

`tools/video/levels.ts` (HOR-470) captures each scene's sound log on the virtual clock, now with each sound's placement and rank, and replays it offline through `tools/video/mix.ts`, which now places and ranks sounds as audio.ts does. `--flat` replays the same log as the game played before HOR-4947 (every sound centred at full volume, the newest kept out), so before and after come from one capture of each scene. `voices` counts the sounds asked for, played and kept out, and samples the voices in use every 0.1 s.

- **act1** and **act4**: HOR-470's two scenes, as they were.
- **hell** (new): the Act IV storm in Hell, a level 85 Sorceress, 40 monsters round her at the start and a pack of 20 every second.
- The worktree's audio.json re-extracted with HOR-4947's `falloff` and `priority`.

Re-run it with `npx vite --port 6691`, then `node tools/video/levels.ts capture --out <dir> --size 960x540` (about 7 minutes for the three on the owner's Mac), then `measure --out <dir>`, `measure --out <dir> --flat` and `voices --out <dir>`.

## Loudness

The `game` mix, both sliders up (the default), music and sound together; LUFS integrated, true peak in dBTP.

| Scene | Before (flat) | After (placed) |
|---|---:|---:|
| Act I, quiet | -16.4 LUFS, -4.1 dBTP | -17.1 LUFS, -3.9 dBTP |
| Act IV, busy | -15.2 LUFS, -3.0 dBTP | -15.4 LUFS, -3.0 dBTP |
| Hell, dense | -15.2 LUFS, -3.0 dBTP | -15.4 LUFS, -3.0 dBTP |

The sound stem alone: Act I -17.5 → -18.4, Act IV -16.8 → -17.1, Hell -16.8 → -17.0. The music stem is unchanged (-22.8, -20.0). The compressor holds a busy fight near a quiet one's level either way, so the fading shows most where it's quiet.

## Voices

One seeded minute each.

| Scene | Placed | Asked | Played | Out of reach | Kept by its rule | Voices full (the hero's) | Taken | Voices in use (mean, peak) |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| Act I | no | 1,037 | 867 | 0 | 170 | 0 (0) | 0 | 10.9, 23 |
| Act I | yes | 1,037 | 867 | 27 | 143 | 0 (0) | 30 | 10.6, 23 |
| Act IV | no | 8,454 | 2,296 | 0 | 6,135 | 23 (5) | 0 | 35.5, 48 |
| Act IV | yes | 8,454 | 2,415 | 1,529 | 4,506 | 4 (0) | 385 | 34.5, 48 |
| Hell | no | 26,649 | 2,834 | 0 | 23,073 | 742 (203) | 0 | 43.0, 48 |
| Hell | yes | 26,649 | 3,911 | 3,567 | 18,406 | 765 (0) | 1,599 | 44.0, 48 |

- **Kept by its rule:** a key's copies or gap, or the same file within 20 ms. Placed, a key at its copies takes the farthest copy's voice for a nearer one.
- **Voices full:** kept out with every voice in use and none it outranks. Placed, these are the lesser and farther sounds; before, they were whatever came last, the hero's own among them.
- **Played** rises placed because a sound that takes a voice cuts another short (in 0.03 s).

## How far to trust it

- It's mix.ts's model of audio.ts's voices, replayed on the game's own log, not Chrome's: the same model before and after, so the difference between them is what the change does.
- Each figure is one seeded minute; another minute lands a dB or two either side, as HOR-470 found.
