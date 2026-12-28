# Sound and music levels on the current build (HOR-470)

A player on Reddit found the balance off: the music barely audible, and the loudest setting too quiet. HOR-415 (build 20261016.25) had answered the opposite report, big fights blasting, with squared sliders, a -6 dB master and a limiter. This review measures the build as it is now, at default sliders, and changes only what is clearly off.

## Short answer

- **The music is not buried compared with D2.** The game keeps D2's own levels: each sound at its sounds.txt volume, and the music at sounds.txt's 110/255 (-7.3 dB). On top of that it compresses the sound bus and leaves the music alone. In D2's balance, with no compressor, the music sits 12 dB under the sound in a quiet Act I minute and 16 dB under it in a busy Act IV one. In the game it sits 5 dB and 3 dB under. That is 7 to 13 dB more music than D2's mix, never less, so the music bus stays where it is.
- **The whole game was quiet.** With both sliders up (the default, and also the loudest setting), a quiet Act I minute measured -20.4 LUFS and a busy Act IV minute -19.3 LUFS. That is 4 to 6 dB under web games' usual -14 to -16. The sound bus's compressor already holds a big fight near a quiet scene's level, so HOR-415's -6 dB master turned every scene down, not just the loud ones.
- **What changed:** the master goes from -6 dB to -2 dB (`MASTER_LEVEL` in `src/game/audio.ts`). Act I now measures -16.4 LUFS and Act IV -15.3, with true peaks of -3.3 and -3.0 dBTP: the limiter holds Act IV, and nothing clips. The sliders' curve, the compressor, the limiter and the music's level are unchanged. Every slider position plays 4 dB louder than on HOR-415's build, and the lowest step is still -54 dB under full scale (-58 before).

## How it was measured

`tools/video/levels.ts` (new) captures each scene with `tools/video/capture.ts` on the virtual clock. It takes one screenshot a second, since only the sound log matters: audio.ts's tap logs every sound, voice line, music track and ambience the game asks for. Then `tools/video/mix.ts` mixes that log offline, as tools/video/v6.ts does for the videos. It applies each sound's rules, the 48-voice cap, the sound bus compressor and the area's ambience. ffmpeg's `ebur128=peak=true` then gives the integrated loudness and true peak of each WAV.

- **Act I, quiet:** a Normal Sorceress at 2:00 (`?class=sorceress&god&t=120`), level 7 with her starting skill, kiting the director's own monsters through the Stony Field. 1,085 sounds asked for in the minute, 873 played.
- **Act IV, busy:** a Nightmare Sorceress at 21:15 in the River of Flame (`?class=sorceress&difficulty=nightmare&god&t=1275&slots=8`), with v6.ts's full storm (Meteor, Fire Wall, Fire Ball, Hydra, Inferno, Chain Lightning, Frozen Orb, Nova) and a pack of 12 coming in every second. 10,708 sounds asked for, 2,439 played.
- **Stems:** the music alone, the sound alone (ambience and voice lines included, since they play on the sound bus) and both, each over the same 60 s.
- **game mix:** as audio.ts plays it at default sliders (both at 1, unity): the sound bus through its compressor (-12 dB, 6 dB knee, 8:1), then the master, then a limiter at -3 dBFS. ffmpeg's `alimiter` stands in for the master's 20:1 hard-knee DynamicsCompressorNode.
- **d2 mix:** D2's balance, the same log at sounds.txt's volumes with no compressor, since D2 has none. It plays 18 dB down, so even Act IV's uncompressed peaks stay under full scale and no limiter touches them. Only the music's level against the sound's means anything here.

Re-run it with `npx vite --port 6691`, then `node tools/video/levels.ts capture --out <dir>` (about 13 minutes a scene on SwiftShader; `--size 960x540` for Act IV), then `node tools/video/levels.ts measure --out <dir> [--master 0.5]`.

## Numbers

Integrated loudness in LUFS, true peak in dBTP, both sliders up. The default and the loudest setting are the same: a first visit starts with both sliders at the top.

| Scene | Stem | Before: master -6 dB | After: master -2 dB |
|---|---|---:|---:|
| Act I, quiet | music | -26.7 LUFS, -13.5 dBTP | -22.7 LUFS, -9.5 dBTP |
| Act I, quiet | sound | -21.6 LUFS, -9.5 dBTP | -17.5 LUFS, -5.5 dBTP |
| Act I, quiet | both | **-20.4 LUFS**, -7.3 dBTP | **-16.4 LUFS**, -3.3 dBTP |
| Act IV, busy | music | -24.1 LUFS, -13.5 dBTP | -20.0 LUFS, -9.4 dBTP |
| Act IV, busy | sound | -20.9 LUFS, -9.7 dBTP | -16.9 LUFS, -5.7 dBTP |
| Act IV, busy | both | **-19.3 LUFS**, -6.6 dBTP | **-15.3 LUFS**, -3.0 dBTP |

The music against the sound (music LUFS minus sound LUFS):

| Scene | D2's balance (no compressor) | The game, before | The game, after |
|---|---:|---:|---:|
| Act I, quiet | -12.2 dB (music -38.7, sound -26.5) | -4.9 dB | -5.2 dB |
| Act IV, busy | -16.0 dB (music -36.1, sound -20.1) | -3.2 dB | -3.1 dB |

Other masters, tried and not taken:

| Master | Act I, both | Act IV, both | Why not |
|---|---:|---:|---|
| 0 dB (no master) | -14.4 LUFS, -2.9 dBTP | -13.3 LUFS, -3.0 dBTP | Act IV goes past -14, and the limiter works hard all through it |
| -2 dB (taken) | -16.4 LUFS, -3.3 dBTP | -15.3 LUFS, -3.0 dBTP | both inside or at the edge of -14 to -16 |

## Against the ticket's targets

- **Music within 3 dB of D2's balance:** no, but on the other side. The music is 7 dB (Act I) to 13 dB (Act IV) *louder* against the sound than in D2's mix, because the compressor turns down only the sound. The ticket's fix was for music under D2's balance ("raise its bus"), and turning the music down would answer the opposite of the player's report, so this is left as it is. One caveat: D2 also fades a sound with its distance from the hero, which this game doesn't model. In real D2 the sound would be a little quieter and its music a little more forward than in the d2 column, so the true gap is somewhat smaller than 7 to 13 dB. Matching D2 exactly would mean turning the music down 7 dB or more. That's for the user to decide; it isn't a fix for this report.
- **Quiet scene at the loudest setting vs -14 LUFS:** -20.4 LUFS before, "well under". -16.4 after.
- **No clipping in Act IV:** -6.6 dBTP before, -3.0 after (the limiter's ceiling).
- **"Music barely audible":** the music alone at default was -26.7 LUFS in Act I before, and is -22.7 now. It sits 3 to 5 dB under the sound, much closer than in D2. A player who wants it further forward can lower the Sound slider.

## How far to trust it

- **The compressor is mix.ts's model, not Chrome's.** mix.ts follows the game's settings (threshold, knee, ratio, attack, release) with a peak-follower. Chrome's DynamicsCompressorNode adds 6 ms of look-ahead and its own release curve. As a check, HOR-415 measured the master output in headless Chrome over 60 s of Act IV: -17.8 LUFS, peak -6.6 dBFS. This review's Act IV before the change: -19.3 LUFS, -6.6 dBTP. A different scene, the same peak, loudness within 1.5 dB.
- **The limiter is ffmpeg's alimiter at -3 dBFS** (1 ms attack, 100 ms release), standing in for a 20:1 hard knee at -3 dB with its makeup gain taken back off. Below -3 dBFS the two are identical (unity), so only the peaks of Act IV after the change depend on it. A 20:1 knee lets through a little more than a brick wall (a 6 dB overshoot comes out at -2.7 dBFS), still far from full scale.
- **Each figure is one seeded minute.** The scenes are seeded and replay the same way. A different minute of Act I with more or fewer monsters will land a dB or two either side.

## Files

- `src/game/audio.ts`: `MASTER_LEVEL` from 0.5 (-6 dB) to `10 ** (-2 / 20)` (-2 dB), with the numbers in its comment.
- `tools/video/levels.ts`: the two scenes, the stems and the measurement.
- `tools/video/mix.ts`: `mixSoundtrack` takes `compressor: false` (the d2 mix) and a `file` name. The videos' defaults are unchanged.
- README's sound line; the changelog's PENDING line and its Korean.
