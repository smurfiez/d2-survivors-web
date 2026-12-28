# Importing from Diablo II: Resurrected, the audit, 2026-10-17 (HOR-484)

HOR-484 has the website, and then the desktop app, read the player's own install. The player may have a classic Diablo II +
Lord of Destruction install (the 1.14 MPQs) or a Diablo II: Resurrected one (Blizzard's CASC storage). This is the audit the
ticket asks for before any D2R code is written. It answers one question: can everything our extractors read from the 1.14
MPQs be had from a D2R install, and in what form?

**The short answer: nearly all of it.** D2R keeps the whole 1.14 game under `data\global` and `data\local`. Every sprite,
tile, map, palette, font and string table the extraction reads is there under the same name, and it is the same file byte
for byte. Two interface DC6s are the exception. Three things are missing or changed:

1. **No 1.14 audio.** D2R has no WAVs. It has its own *SD* sounds as 44.1 kHz FLAC, under the 1.14 names, beside the HD
   remaster. They are the same sounds, close to the originals but not the originals.
2. **The `.txt` tables are D2R 3.3's.** Columns are renamed and rows are added or renamed. The values carry D2R's balance
   patches. Fed as they are, the extractors fail silently: no uniques, no music, wrong overlay frame counts. They need a
   schema adapter. The handful of numbers we take from the tables need pinning to 1.14.
3. **Two interface DC6s were redrawn:** Charsi's store buttons and one frame of the Druid's skill tree.

A D2R-only player can get the full game. It needs a CASC reader, a small path map, the table adapter and FLAC audio.
Rough effort: one and a half to two weeks on top of HOR-484's browser extraction.

## How this was checked

- **The installs:** D2R 3.3.93847 (`.build.info`: enUS and koKR text and speech) at `/path/to/Diablo II
  Resurrected`, and the classic 1.14 install at `/path/to/Diablo II`. Both were opened read-only. Every file's
  mtime and size on the D2R volume was the same after the audit as before.
- **The reader:** CascLib (MIT, github.com/ladislav-zezula/CascLib, master of 17 Oct), built from source with the
  system's clang and zlib into `.claude/casc-work/build/casctool`. That folder is untracked and outside every worktree;
  `tool/build.sh` rebuilds it. It is a 100-line wrapper (`list`, `extract`, `extractlist`). Nothing was installed.
  Listing all 175,824 names takes 0.6 s.
- **What the extraction reads:** the whole extraction (`extractAll`, `D2_WORKERS=0`), run from a scratch copy of
  `tools/`, with `mpq.ts` logging every `read` and `has`. It made **13,074 distinct reads** that hit: 9,223 DCC, 1,933
  WAV, 1,165 COF, 452 DC6, 107 DT1, 76 palette/colour-map `.dat`, 73 DS1, 32 `.txt`, 11 `.tbl`, 1 `.pl2` and
  `animdata.d2`, 767 MB in all. It also made 5,372 probes that miss (optional variants). These come from
  `d2char` 5,309, `d2exp` 3,638, `d2data` 2,522, `d2sfx` 1,472, `d2speech`+`d2xtalk` 92, `patch_d2` 31 and
  `d2music`+`d2xmusic` 10.
- **The comparison:** each of those 13,074 files was pulled from both installs and compared byte for byte. For audio,
  length, rate, waveform and envelope were compared.
- **End to end:** the same extraction was run again with `mpq.ts` swapped for a stand-in that serves the 1.14 paths
  out of D2R's CASC, with the path map below and FLAC decoded to WAV. Then the two output folders were diffed. The run
  needed no other code change and didn't crash. It finished in about the classic run's time.

Every extracted sample, both output folders and the scratch copies were deleted afterwards. Only the built tool and
CascLib's source remain, in `.claude/casc-work/`.

## What D2R's storage holds

- **The legacy game:** `data:data\global\…` and `data:data\local\…`, the 1.14 tree, all lowercase. It holds 23,435 DCC,
  3,616 COF, 2,562 DC6, 266 DT1, 2,277 DS1, 16 `.pl2`, the palettes' `.dat`, `animdata.d2`, `excel\*.txt` and
  `local\lng\<lang>\*.tbl`. It also holds `local\font\latin\*.dc6`/`.tbl` and the SD audio as FLAC (`global\sfx` 2,955,
  `local\sfx` 2,117, `global\music` 43). Every install has these files: legacy graphics is a toggle of the game, not a
  download.
- **The remaster:** `data:data\hd\…`, the models, textures, `.sprite` files and `_hd.flac` audio. We need none of it,
  except two things:
  - `hd\ui\fonts\kodia.ttf` and `irisl.ttf`. `tools/korean-fonts.ts` already cuts these.
  - `hd\ui\fonts\exocetblizzardot-medium.otf`, an Exocet font.
- **Other locales:** `data:locales\…`. In this install, only koKR is downloaded.
- **D2R 3.x additions:** the Warlock class and its skills, items and voice, new monsters and areas, and a second set
  of tables, `excel\base\`. That set is the same 3.x tables without the ladder-season rows (see
  [The numbers](#the-numbers-114-or-d2rs)).

## The path map

Of the 13,074 files, 13,004 resolve under D2R by the 1.14 path lowercased, with `.wav` read as `.flac`. The other 70
are renamed:

- 69 sounds whose names had spaces have underscores instead. These are the hero-select voices (`amazon select` →
  `amazon_select`), `kick small01`, `one hand swing …`, `corpse explode 1`, `circle warcry`, `mosquito\attack long1`
  and `wilderness day 2`.
- `ui\Loading\loadingscreen.dc6` is `loadingscreen_eng.dc6` (there is also a `_blank`). The two are byte-identical.

That is the whole map: lowercase, `.wav` → `.flac`, then spaces → underscores, plus the one loading screen.

## Per part

The parts are the extraction's steps (`tools/extract-all.ts` `STEPS`, `desktop/parts.ts`). "Output" is what the
D2R-fed run wrote, against the classic run.

| Part | What it reads from the MPQs | In D2R | Output from D2R, as the code is | Verdict |
|---|---|---|---|---|
| Units | monstats, monstats2; monster and `chars\SO` COF/DCC; act palettes | Art byte-identical; tables 3.x | `units.json` and all 27 sheets identical | **As is** (with the table adapter) |
| Floor tiles | lvltypes; DT1; palettes | Identical | `tiles.json` and 35 sheets identical | **As is** |
| Items | armor, weapons, misc, colors, uniqueitems, objects; item DC6s; colour maps; object DCC; string tables; for `itemstats.json`: properties, itemstatcost, skills, skilldesc, charstats | Art and strings identical; tables 3.x | **0 of 189 uniques**: uniqueitems has `disabled` where 1.14 has `enabled`, and skills' `Id` is `*Id`. 209 icons missing as a result | **Converter** (column renames), then pin 1.14 values |
| Monsters | monstats, monstats2, monpreset, levels, superuniques, monumod, skills, monseq, states, monlvl, monsounds; RandTransforms.dat, palshift.dat; COF/DCC; animdata.d2; string tables | Art identical; animdata.d2 has 5 of 3,529 records changed and 102 added; tables 3.x | 1,913 of 1,922 sheets identical. 9 differ, 10 new, from D2R's new rows (the Dark Elder gets a monster of his own; the Cow King has a row). Catalog numbers: Nightmare/Hell life and damage of one Act V lancer, two minions' flags; `Leap` is `MonLeap` | **Converter**, plus a few pins |
| Missiles | missiles, overlay, states, skills; missile and overlay DCC | DCC identical; tables 3.x | 102 sheets identical. 16 overlays have the wrong frame count (overlay.txt dropped `Frames`). 32 elemental ranges collapse to their minimum: 1.14 spells the column `Emax` and D2R `EMax` (HOR-169's bug the other way round). Nihlathak's missiles are renamed (`nehlithak…` → `nihlathak…`) | **Converter** |
| Sounds and music | sounds, monsounds, soundenviron, levels, skills, missiles, armor/weapons/misc; 1,831 sounds, 92 speech, 10 music WAVs | **No WAV.** The SD FLAC of each, 44.1 kHz, same names (69 renamed); sounds.txt rebuilt (`*Index`, `Volume Min/Max`, `.flac` file names, an HD redirect) | Runs, but **0 music tracks**, sounds keyed off by `.flac` names, 1,147 of 1,221 sounds | **Converter** for sounds.txt; **D2R's SD audio in place of 1.14's** (below) |
| Heroes | plrtype, armor, weapons, monstats(2); `chars\<class>` COF/DCC; summons | Art identical | 303 of 325 sheets identical. 22 differ: the Necromancer's staff (`STF`) sheets, from a table change not yet traced. The Assassin's claw attacks run at D2R's animdata speed (A2/S4 from 20.3 to 22.2 fps) | **Converter**, pin animdata |
| Gear | the same, plus colors, colour maps, uniqueitems | Art identical | **All 5,953 sheets identical**; `gear.json` loses the uniques' looks (the same `enabled` column) | **Converter** |
| Interface | `ui\*.dc6`, `font\latin` DC6/`.tbl`, inventory, skilldesc, skills, item DC6s, `pal.pl2` | Fonts, `pal.pl2` and 450 of 452 DC6 identical. `PANEL\buysellbtn.dc6` redrawn (23 → 25 frames, small pixel edits, the last frame moved); one of 16 frames of `skltree_d_back.dc6` touched; inventory.txt's stash is 10×10 | 90 of 116 identical; the store buttons and the Druid tree differ; 30 more skill icons (the Warlock's) | **As is.** Map the store-button frames, or accept D2R's |
| Scenery | objects, shrines, missiles, overlay; DS1/DT1; object COF/DCC | Art identical; objects.txt 3.x | 110 of 119 identical. Four objects lost (tokens `VG`, `E1` ×2, `5l`: a light, the Hellfire, a siege debris); shrines placed elsewhere (objects.txt), and their fallback names lost (`Shrine name` renamed) | **Converter** |
| Automap | MaxiMap.dc6, AutoMap.txt, lvltypes, objects, DS1 | Identical | `automap.json` and 10 sheets identical | **As is** |
| Title and menus | `ui\FrontEnd`, CharSelect, Loading, WIDGETS, CURSOR DC6s; the hero-select sounds; `introedit.wav`; string tables | DC6 identical (the loading screen renamed); sounds are FLAC | 62 of 77 identical; the 15 that differ are the hero sounds and the title music | **As is**, with D2R's SD audio |
| *Outside the MPQs:* Exocet | a `.ttf` the user supplies (optional) | `hd\ui\fonts\exocetblizzardot-medium.otf` | — | **Optional**, from D2R |
| *Outside the MPQs:* Korean fonts | D2R's kodia and Iris L (`tools/korean-fonts.ts`, which reads them from D2R already) | In the CASC | — | **From the player's D2R.** A classic player needs the free fallback HOR-484 asks for anyway |

## Spot checks

| File | 1.14 | D2R | Result |
|---|---|---|---|
| DCC (all 9,223 read, e.g. `monsters\FA\…`) | d2char/d2exp | `data:data\global\…` | **Byte-identical**, every one |
| COF (1,165), DT1 (107), DS1 (73), `.dat` (76), `pal.pl2` | | | **Byte-identical**, every one |
| DC6 (452, incl. `local\font\latin\*`) | | | 450 identical; `buysellbtn` and `skltree_d_back` redrawn (above) |
| `animdata.d2` | 570,304 B, 3,529 records | 586,784 B, 3,631 | 3,524 identical. `wknuhth` 1 → 8 frames; Assassin `aia2ht1/2`, `ais4ht1/2` speed 208 → 227 |
| `string.tbl`, `expansionstring.tbl` | | `local\lng\eng\` | **Byte-identical** |
| `patchstring.tbl` | 1,062 keys | 1,099 | Superset: 37 new keys, one unused key (`x`) reworded |
| monstats.txt | 255 cols, 735 rows | 273 cols, 752 rows | `TreasureClass1..4` → `TreasureClass…`, `hcIdx` → `*hcIdx`; 18 new monsters; 57 rows differ, mostly names and AI, ~10 in life |
| uniqueitems.txt | 70 cols, 402 rows | 75 cols, 439 rows | `enabled` → `disabled`, `ladder` gone; 37 new (the Warlock's); 19 changed (below) |
| skills.txt | 256 cols, 357 rows | 322 cols, 429 rows | `Id` → `*Id` (all 356 ids unchanged); Sword Mastery → Blade Mastery; **136 class skills with a changed number** (2.4 and later: Exploding Arrow's damage, Guided Arrow and Strafe synergies, Slow Missiles…) |
| Other tables read | 29 more | | Only colors.txt and monlvl.txt are identical. sounds.txt: 4,699 → 11,913 rows, all reshaped |
| Sound: Fire Bolt, the button click, Warriv's intro | 22 kHz mono PCM | 44.1 kHz mono FLAC | Same length; envelope correlation 0.96–0.998; waveform only 0.45–0.70; level +8 to −4 dB; nothing above 11 kHz (−40 dB), as from a 22 kHz source |
| All 1,923 sounds and speech | 22 kHz PCM | 44.1 kHz FLAC (29 to stereo, 24 kept 22 kHz) | 1,338 the same length; 585 not (ambient loops up to 12 s longer, a few voices trimmed). A random 76: median envelope correlation 0.97, waveform 0.70 |
| Music: Act I town, plus 9 more | 22 kHz stereo PCM | 44.1 kHz stereo FLAC (HD: 7.1) | All 10 within 10 ms of 1.14's length; Act I town: waveform correlation 0.95, level −0.2 dB |

So D2R's SD audio is the 1.14 sound set re-rendered: the same sounds by name and timing, resampled, with D2R's own
levels and processing. A third of the sound effects are re-cut. The music is the closest. It is not 1.14's PCM, and no
legacy WAV remains anywhere in the storage.

## Recommendation

### Per part

- **Read from D2R as is:** every sprite, tile, map and palette. That covers Floor tiles, Automap, Units' and Gear's
  art, Monsters', Missiles' and Scenery's art, the fonts, the string tables and the front end. The only change is the
  path map above.
- **Read with a converter:**
  - **The `.txt` tables**, through one adapter in `lib.ts readTable`, keyed by table. It renames D2R's columns to
    1.14's: `*Id` → `Id`, `*Index` → `Index`, `*hcIdx` → `hcIdx`, `disabled` → `enabled` (inverted),
    `TreasureClass` → `TreasureClass1`, `Volume Max` → `Volume`, `Shrine name`. It brings back what D2R dropped from
    the files: overlay `Frames` from the DCC's own frame count. It respells missiles' `EMax` as `Emax`. It maps renamed rows back
    (misc/armor/weapons names, Sword Mastery, `MonLeap`, `nihlathak…`). It also leaves out the rows 1.14 doesn't have,
    so the Warlock's skill icons and D2R's extra monsters don't appear. Easy work, about a day and a half.
  - **The extractors' own fixes:** Dark Elder's own row, the Necromancer's staff loadout and the four scenery
    objects. The end-to-end diff finds each one.
  - **sounds.txt** through the same adapter: file names back to `.wav`, `Volume Min/Max` → `Volume`.
- **Fall back, D2R's SD audio:** use D2R's SD FLACs, not the `_hd` remaster. They are the closest to 1.14 and keep its
  names and timing.
  - Browsers decode FLAC (Chrome, Firefox and Safari 11+), so the web extraction stores the FLAC as it is, with no
    encode.
  - The desktop app's `afconvert` reads FLAC to AAC as it does WAV. That was checked on Fire Bolt.
  - Windows keeps the FLAC.
  - `wav.ts` needs no FLAC decoder: no extractor looks inside a sound but to copy or encode it.
  - Sounds will be a little louder and some ambience loops longer. Say so on the setup screen ("Sounds and music from
    Diablo II: Resurrected").
- **Optional, from D2R only:** the Exocet OTF and the two Korean fonts. A D2R install supplies all three to the
  extraction, so the website and installers need ship none of them. That solves HOR-484's Korean-font point for D2R
  players.

### The browser's reader

Use a pure TypeScript CASC reader, synchronous over a byte source: `FileReaderSync` on picked `File`s in the Worker,
and `fs.readSync` in Node and the desktop worker. Then `Archives` keeps its synchronous `read(path)` and no extractor
changes. D2R's local storage needs only a small part of CASC:

- `.build.info`;
- the build config in `Data/config`;
- version 7 `.idx` files and `data.###` (29 files, 28 GB);
- the encoding file;
- BLTE with raw and zlib chunks (`DecompressionStream` or `fflate`);
- the **TVFS** root (`vfs-root`), which names the files.

None of the files we read is encrypted. Only the files we need are read, one byte range each: 767 MB of the 28 GB.

- **kascade** (npm, MIT, 0.1.1, published 9 Oct 2026, depends on fflate) already does all of this for StarCraft:
  Remastered, in Node and the browser, except the TVFS root. It reports D2R's root as `UnsupportedRoot`. Adding TVFS,
  upstream or in a fork, is the smallest path, about 300 lines after CascLib's `CascRootFile_TVFS.cpp`. It is eight
  days old with one maintainer, so pin it and vendor it if upstream stalls.
- **Our own reader** (`tools/casc.ts`) is the same scope without the dependency, about 800 lines. If kascade won't
  take TVFS, I'd write ours.
- **CascLib compiled to WASM** (MIT), as StormJS does for StormLib, is proven on D2R today. But it means an Emscripten
  toolchain in the build, a few hundred KB of WASM, and WORKERFS mounts of 46 files. Keep the native `casctool` as the
  **test oracle** instead: a test, skipped without an install, reads a few hundred names both ways and compares the bytes.

All three licences (MIT) are fine to bundle. Detection is as the ticket says: MPQs in the folder means classic, and
`.build.info` plus `Data/` means D2R.

### Does a D2R-only player get the full game?

Yes. Once the converter is in, every part has its input: art, tiles, maps, fonts, strings, the tables' structure and
the sounds. The player gives up only the original audio, for D2R's close SD version, and the two redrawn interface
sprites. Speech is English from `data\local\sfx`; Korean speech sits under `locales\audio\kokr` if wanted later.
Classic remains the reference install, and nothing changes for it.

A D2R install is Windows-only. A Mac player has one on a Windows disk, as here, or through CrossOver. The picker must
not assume the folder is called `Diablo II Resurrected`.

### The numbers: 1.14 or D2R's?

**Keep 1.14's numbers, and take only art and audio from D2R.** But a D2R-only player has no 1.14 tables. D2R's
`excel\` and `excel\base\` are both 3.x, and `base` only leaves out the ladder-season rows. So the D2R path must
still *read* D2R's tables, for structure: which rows exist, the file and sound names they link, names and AI.

**Pin the few numbers that differ.** Write them down as 1.14 overrides in the adapter, by hand, each with its table,
row and column named, the way the tests already carry 1.14 values (`tests/sorceress.test.ts`, `docs/cloud.md`). Most of
the game's rules are ported into code already, so D2R's tables don't touch them:

- **Class skills:** D2R changed numbers on 136 of them. The game ports its skills by hand, and nothing extracted
  carries a skill's damage, so none of these reaches the game.
- **Uniques:** 19 changed rows. 10 are uniques the game drops. Three of the 10 (Woestave, Skullder's Ire, Veil of
  Steel) only lose properties 1.14 had already disabled with `*`. Seven gain real power from D2R's ladder seasons:
  Bane Ash, Blinkbat's Form, Gravenspine, Manald Heal, Piercerib, Pluckeye and The Ward. All are absent from `excel\base\`. Read **`excel\base\`
  where it has the table**, and pin what's left.
- **Monsters:** the catalog's numbers are D2R's in only three rows (one lancer's Nightmare/Hell life and damage,
  two minions).
- **Animation speeds:** five animdata records, including the Assassin's claw attacks.

The full list of pins comes from the end-to-end diff, once the adapter has removed the schema noise: the classic and
D2R extractions, compared field by field. A test (`tests/d2rParity.test.ts`, run when both installs are present)
keeps them equal.

**Don't ship the 1.14 tables, or a diff that rebuilds them.** That would be distributing Blizzard's data files. A few
dozen hand-written values, each naming its source, are what the repo already holds.

## Effort

| Step | Estimate |
|---|---|
| CASC reader: kascade plus TVFS (or our own), the sync byte sources for Worker and Node, the `casctool` oracle test | 2–3 days |
| `openArchives` for a D2R folder: the path map, FLAC sounds through the audio step | 1 day |
| The table adapter: column and row renames, `Frames`/`Emax`, `excel\base\` first | 1.5 days |
| The extractor fixes the parity diff shows (Dark Elder, the Necromancer's staff, the scenery objects, the store buttons) | 1 day |
| The 1.14 pins and `d2rParity.test.ts` | 1–2 days |
| The picker's detection and wording, web and desktop (desktop `main.ts`/`extract-worker.ts`); fonts from D2R | 1 day |
| **Total** | **about 1.5–2 weeks**, after the browser extraction itself |

Order: the reader and the path map first. Then the adapter, until the parity diff is down to real value
changes. Then the pins.
