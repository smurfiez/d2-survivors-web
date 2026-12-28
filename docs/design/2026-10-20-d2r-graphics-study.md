# D2R's HD graphics in the desktop app, the study, 2026-10-20 (HOR-1407)

The user (20 Oct) asked to start studying D2R's graphics for the desktop app, used only when the player's files are
Diablo II: Resurrected's. Today a D2R install is read through `tools/casc/`, but only its classic 1.14 files are
extracted ([the audit](2026-10-17-d2r-import-audit.md)). This is the study the ticket asks for. It changes no game
code. It answers three questions. What does D2R ship for each kind of art? What would it take to reach our Pixi
renderer? And what would it cost?

**The short answer: the interface is easy and the world is not.**

- **The interface is plain 2D.** That covers panels, skill icons, inventory items and cursors. D2R's `.sprite` is a
  40-byte header over raw RGBA, at **3.5×** D2's pixels, with a 1.75× "lowend" copy beside each. It drops into our DOM
  interface as it is. About a week of work, 150–200 MB on disk, and seconds of extraction.
- **Everything that moves is 3D.** That covers monsters, heroes and their gear, NPCs and objects. They are Granny 3D
  models (GR2 v7, every section BitKnit2-compressed), with Granny skeletons and animations and BC3 textures. The only
  way into a 2D renderer is to pre-render each look into D2's directions and frames on the player's machine. MIT
  readers exist in pieces but none reads D2R's files end to end. That needs a prototype first. Then it is large
  (L–XL) and costs gigabytes.
- **Out of reach as authored:** spell effects (PopcornFX particle systems), D2R's lighting, and its floors, which are
  3D terrain blended from materials rather than tiles.

**Recommendation:** build the HD interface first, as a desktop option for D2R installs (phase 1, M). Then give the 3D
pre-render a one-week prototype on one monster before committing to it (phase 2). Missiles, lighting and floors stay
classic. The decisions are at the end.

## How this was checked

- **The install:** D2R 3.3.93847 at `/path/to/Diablo II Resurrected`, opened read-only through the repo's
  own reader. `node tools/casc.ts info|list|cat` and `tools/casc/node.ts` were imported by scratch scripts. Listing all
  113,220 names under `data:data\hd\` takes 0.5 s.
- **Formats:** headers were decoded by hand. For `.sprite`: the header and its pixels to PNG. For `.texture`: mip 0
  wrapped as DDS under several block formats, then decoded with ImageMagick. For `.model`, `.skeleton` and
  `.animations`: the GR2 header and its section table.
- **Samples:** ancient armour, a healing potion, the Sorceress's skill icons, the HUD's front panel, the inventory
  background and the life globe's animation were converted to PNG and looked at. The same went for a zombie's albedo
  and tint maps. All 444 HD inventory sprites were converted and timed. Nothing went into the repo. Scratch files are
  under the session's scratchpad (`d2r-study/`) only.
- **Code:** `src/game/sprites.ts`, `monsterBank.ts`, `textureLimit.ts`, `renderScale.ts`, `itemArt.ts`, `d2hud.ts`
  and `ui.ts`, plus the extractors' `PackedSheet` (`catalog.ts`) and the classic manifests in `public/d2`.
- **Tools and licences:** GitHub search and the repositories' own READMEs and licence fields.

## 1. What D2R ships, by kind of art

D2R's remaster lives under `data:data\hd\`: 113,220 files and **40 GB** decompressed (the CASC's `Data` is 28 GB on
disk). The classic 1.14 tree beside it is the audit's subject. By size: 31,093 `.texture` (25.2 GB), 58,954 `.model`
(4.7 GB, 14,274 of them LOD 0), 3,032 `.sprite` (3.5 GB), 455 `.animations`, 727 `.skeleton`, 2,206 `.particles`,
JSON scene and unit definitions, and video and audio.

### The formats

| Extension | What it is | 2D or 3D | Decoded here |
|---|---|---|---|
| `.sprite` | Magic `SpA1`, u16 version 31, u16 frame width, u32 width, u32 height, u32 0, u32 frame count, 8 bytes 0, u32 data length, u32 4 (bytes a pixel), then **raw RGBA**, all frames side by side in one strip. A strip may have padding: the Sorceress's icons are 60 frames of 130 in a 7,920-px strip (132 a frame) | 2D | **Yes**: a memcpy. Our PNG encoder writes the 444 inventory sprites in 1.0 s at zlib level 1 |
| `.lowend.sprite` | The same at half size (1.75× D2) | 2D | Yes |
| `.texture` | Magic `<DE(`, a format byte (62 on colour maps, 61 on data maps), u32 width, height, depth, mip count at byte 28. Then from byte 36 one (size, offset) pair a mip, each offset counted from its own field. Then the mip chain, largest first: a 1,024² map's 11 mips start at byte 124. **Both 61 and 62 decode as BC3 (DXT5)**: 62 is sRGB colour, 61 linear | 2D image used by 3D | **Yes**, as DDS. Pixi 8.22 ships DDS, KTX and KTX2 loaders |
| `.model`, `.skeleton`, `.animations` | **Granny 3D GR2**, the 64-bit little-endian magic `e59b495e…edc4`, file format 7, tag `0x80000039`, 8 sections. **Every section is BitKnit2-compressed** (format 4): a zombie's head is 145,932 → 368,648 B, its animations 167,712 → 536,276 B | 3D | Header only. No MIT reader decodes these end to end (below) |
| `.timelines` | JSON: each animation by name, with its duration, a 1/30 s time step and events (sounds) | Data | Yes (JSON) |
| `<unit>.json`, `_state_machine.json`, `_variant.json` | JSON unit definitions. Entities with components: models, particles, transforms, physics, audio | Data | Yes (JSON) |
| `.particles` | **PopcornFX** baked effects. The class names inside are `CParticleEffect`, `CLayerGraphCompileCache` and `CPU/CPU_VM` | 3D effects | No. The runtime is proprietary |
| `.physics`, `.cloth`, `.ibls`, `.bin` | Physics bodies, cloth, image-based lighting, shaders and LOD tables | 3D | Not needed |

### By kind of art

Paths are under `data:data\hd\`. Counts leave out `.lowend` copies unless stated.

| Art | D2R path | Format | 2D/3D | Count, size |
|---|---|---|---|---|
| UI panels and frames | `global\ui\panel\…` (inventory, stash, character_sheet, skill trees, hud_02, vendors, waypoints…), `global\ui\frontend\…` | `.sprite`, laid out by `data\global\ui\layouts\*hd.json` (rects in HD pixels) | 2D | 277 panel sprites, 957 MB raw. 169, 327 MB without the chronicle and loot-filter panels D2 doesn't have |
| Skill icons | `global\ui\spells\<class>\<xx>skillicon.sprite`, skill trees in `spells\skill_trees\` | `.sprite`, 60 frames of 130 px (D2's DC6: 60 of 48) | 2D | 19 sprites, 144 MB raw (the eight 12.6 MB tree backgrounds are most of it) |
| Item inventory art | `global\ui\items\<asset>.sprite`, the asset named by item code in `items\items.json` and by unique in `items\uniques.json` | `.sprite`, 98 px a cell (D2: 28) | 2D | 444 sprites, 58 MB raw, 15 MB as PNG. 692 codes map to 331 assets, all present. **142 of 403 uniques have art of their own** |
| Cursors, fonts | `global\ui\cursor\`, `ui\fonts\` | `.sprite`; `.ttf`/`.otf` | 2D | 5 cursors; 11 fonts, 46 MB (Exocet, Formal436, kodia, Iris L, the CJK faces) |
| Missiles and effects | `missiles\<name>.json` (374) points at `vfx\particles\…` (1,991 `.particles`, 297 MB) and `vfx\textures\` (1,294 `.texture`, 526 MB). 13 thrown missiles are models (`missiles\javelin`, `x_bow_bolt`…) | JSON + PopcornFX + BC3; GR2 for the thrown ones | 3D | 409 files under `missiles\`; 4,215 under `vfx\` (1.0 GB) |
| Monsters | `character\enemy\<look>\` (434 looks): body parts as D2's composite slots (`head_`, `larm_`, `legs_`… `_lit`/`_med`/`_hvy`, as COF's LIT/MED/HVY), 5 LODs each, a `.skeleton`, `animation\combined.animations` and `.timelines`, `textures\*_alb/_nrm/_orm/_ktint/_sss` | GR2 + BC3 + JSON | 3D | 3,770 models (506 MB), 1,476 textures (1.6 GB), 183 animation files. The zombie: 58.7 MB in 151 files |
| Heroes and their gear | `character\player\<class>\` (body parts `torso_`, `legs_`, `larm_`, `rarm_`, `special1/2_` × lit/med/hvy, a head, a skeleton, `animation\combined.*` and `animation\weapon\combined.*`). Gear: `items\weapon\…`, `items\armor\…` (models, textures, skeletons, `_state_machine.json`), `items\armorcomponentpresets.json` | GR2 + BC3 + JSON | 3D | Players: 762 models, 183 textures (204 MB), 16 animation files (34 MB). The Sorceress has 143 timelines by weapon class × mode (`1hs_attack1`, `2hs_cast`…) plus D2R's own turns, starts and stops. Items: 4,884 files, 1.5 GB |
| NPCs | `character\npc\<npc>\` | GR2 + BC3 + JSON | 3D | 57 NPCs; 700 models, 600 textures (654 MB) |
| Floor and wall tiles | **No tiles.** Each DS1 preset is a 3D scene, `env\preset\<act>\<area>\<preset>.json` (2,100; e.g. Act I's `bivouac` has 233 entities: 175 models, 32 VFX, 30 sound emitters and a terrain mesh). Random outdoor ground is a terrain blended per D2 floor tile from a biome's layers (`env\biome\act1_outdoors.json`: 10 layers, each albedo/normal/ORM/noise plus 3D grass and clutter, masked by `env\tilemasks\tile_masks.json`). `roomtiles\*.json` (88) are the stairs and level links | JSON + GR2 + BC3 | 3D | `env\` is 75,962 files, **24.8 GB**: 22,382 textures (19 GB), 40,637 models (3.4 GB) |
| Objects | `objects\<kind>\…` (chests, shrines, doors, braziers, wells, waypoints, destructibles…) | GR2 + BC3 + JSON | 3D | 9,943 files, 913 MB |
| Items on the ground | `items\dropped_items\` and each item's `_drop.json` | GR2 | 3D | 300 models |
| Lighting | Real-time lights in the presets and units, image-based lighting (`env\ibl`), colour LUTs (`env\lut`), shadow masks | Engine data | 3D | Not art to take |

What the samples look like: the HD ancient armour is a 196×294 painted render of D2's 56×84 icon. The inventory
background is a stone panel in D2's own layout: paper doll, a 10×4 grid of 97-px cells and the gold box. The HUD's
front panel (2,822×415) is D2R's redrawn bar with the angel and demon holding the globes. It is not D2's 800×104
control panel scaled up. The life globe is a 46-frame animation of 348×350. The Sorceress's icons are D2's 30
skills, lit and dark in pairs, repainted. A zombie's albedo decodes as BC3 to a 1,024² atlas of skin and cloth.

## 2. What each would take to reach our renderer

### How the game draws today

- **The world** is Pixi 8 over an 800×600 view in D2 pixels (`renderScale.ts viewScale`). It renders at up to 2×
  density and at most 4.5 MP (`RESOLUTION`, `MAX_PIXELS`), with nearest-neighbour sampling for pixel art
  (`main.ts`). On a 4K screen one D2 pixel is about 3.6 device pixels; on a 1080p one at 1×, about 1.8.
- **Units** come from the extractors' sheets. Monsters are trimmed frames packed into atlas pages of at most
  4,096 px, a `PackedSheet` per mode: `pages`, `directions`, `framesPerDirection`, seven numbers per frame, `fps`,
  `events` (`catalog.ts`). `monsterBank.ts` streams them per act within `LOOK_BUDGET` (225 MB decoded on desktop). All
  356 looks decode to 6.6 GB, 471 MB on disk with their WebP twins. Heroes and gear are uniform sheets per COF layer
  (`classes.json`: 78,146 frames, mostly 16 directions; 5,953 gear sheets, 210 MB).
- **Scale is already a free parameter.** A Pixi texture source's `resolution` keeps frame rectangles, origins and
  trims in D2 pixels whatever the page's real size. `textureLimit.ts fitBitmap` already uses this to draw pages scaled
  *down* for small GPUs. An HD page at 2× or 3.5× is the same code the other way. The sheet's numbers stay in D2
  pixels, and so does all the game's logic.
- **The interface** is DOM. `d2hud.ts` takes panel images as CSS variables from `ui.json` (`ui.ts`), and item icons
  are `<img>` at D2's 28 px a cell (`itemArt.ts`). An HD image drawn at the D2 size is downsampled by the browser.

### The routes, by kind

| Art | Route | Scale | Notes |
|---|---|---|---|
| Item inventory art | **2D straight in** | 3.5× (98 px a cell), shown at 28 px a cell | Map item code → asset through D2R's own `items.json`/`uniques.json`. D2's colour transforms on a few bases (`inv2ax-lblu`) become a tint. **S** |
| Skill icons | **2D straight in** | 130 px against 48 (2.7×) | 60 frames as in D2's DC6; the order must be checked frame by frame. **S** |
| Cursors | **2D straight in** | ~3.5× | **S** |
| Panels: inventory, stash, character, skill trees, store, waypoints | **2D straight in, re-laid out** | ~3.5×, but **not uniform**: the inventory is 1,162×1,507 against 320×432 (3.63× across, 3.49× down) | D2R's layout JSON gives every slot and button rect in HD pixels; the grid and paper-doll positions come from it, not from ×3.5. **M** |
| The HUD (control panel, globes, belt, skill buttons) | **2D, redesigned** | — | D2R's HUD is a different shape. Taking it means taking D2R's layout (`hudpanelhd.json`), a bigger change than a swap. **M** |
| Fonts | **Straight in** (TTF/OTF) | Vector | The audit already takes Exocet, kodia and Iris L. HD text in the HUD's bitmap-font places would replace D2's DC6 fonts. **S–M** |
| Monsters, NPCs, objects | **3D pre-rendered into sheets** at extraction | 2× (recommended) | Below. **L** after the prototype |
| Heroes and gear | **3D pre-rendered per COF layer**, or the hero drawn live in 3D | 2× | Below. **XL** |
| Items on the ground (flippies) | 3D pre-rendered (one direction, D2's frame count) | 2× | Comes with the monster pipeline. **S** on top |
| Missiles and spell effects | **Out of reach** as authored (PopcornFX). The 13 thrown models (arrows, javelins) could be pre-rendered | — | Keep D2's DCC missiles. Our own emitters over D2R's flipbook textures would be new art direction, not D2R's look |
| Floors and walls | **Out of reach** as a swap | — | No tiles to take. Baking a preset or a biome to a ground image needs a terrain-blend renderer, clutter and lighting (**XL**). A cheap stand-in projects a biome layer's albedo onto the iso floor (**M**), but that is our look, not D2R's. Keep D2's DT1 floors |
| Lighting | **Out of reach**, and not needed | — | Pre-rendered frames get a fixed, neutral key light. `lighting.ts` keeps lighting the 2D world |

### The 3D pre-render, in detail

At extraction time, in Electron, a hidden window running three.js offscreen (WebGL2) would:

1. **Read the GR2s.** That means BitKnit2 decompression, Granny's type tree and object graph, meshes (vertex
   layouts, bone bindings), skeletons and animation curves. Then the BC3 textures through DDS.
2. **Assemble the look** as D2 does. D2R keeps D2's composite slots, so a monster's parts are its COF's
   (`head_lit`, `legs_med`…), chosen by monstats2's part weights and the unit's `_variant.json`. Tint maps
   (`_ktint`) stand in for D2's palette shifts.
3. **Pose and shoot it** with an orthographic camera at D2's 2:1 dimetric angle, once per D2 direction and frame. Each
   frame goes into a trimmed atlas, then out as the same `PackedSheet` the monster bank reads, at `resolution: 2`.
4. **Write a shadow silhouette** as the classic sheets do (`SheetInfo.shadow`).

**Directions and frames.** D2R turns its models smoothly, but the game runs on D2's facings, so we render D2's own
counts. The classic sheet already gives them: 8 for 2,187 monster modes, 16 for most hero modes, up to 32 for
missiles. We also render D2's frame counts. D2R's clips do not last as long as D2's modes: the Sorceress's
`1hs_cast` is 0.97 s, where D2's cast at 0 FCR is about half that. So each clip is resampled to animdata.d2's frame
count, and `events` (the frame the attack lands) keeps its index. Our timing then stays D2's, exactly as now. The
cost multiplies as directions × frames × parts variants:

- **Monsters:** 151,769 unique frames (1,566 sheets after shared pages).
- **Heroes:** 78,146 frames for the base classes, then again per gear layer and weapon class.

**Fitting to D2.** We have both arts. Each look's HD render can be fitted to its classic frames: the feet origin,
the scale and the silhouette's box. A check can then fail any look whose overlap is poor. That gives automatic
anchors and a regression test for the camera.

**Readers and licences.** No licence file is in this repo, so only permissive code can be bundled. GPL code cannot.

| Project | What it does | Licence | Fit |
|---|---|---|---|
| [Darithos/D2RModelViewer](https://github.com/Darithos/D2RModelViewer) | D2R-specific: the Granny container, type tree, meshes, skeletons, assembling D2's part slots onto one skeleton, glTF export | MIT (C#, Aug 2026, 0 stars) | The right model of D2R's files, but **only uncompressed sections** (every D2R file is BitKnit2) and 6 of Granny's 21 curve encodings. A reference to port, not a dependency |
| [carbonenginejs/runtime](https://github.com/carbonenginejs/runtime) | A GR2 reader in JavaScript with a **BitKnit2 decoder** and a written spec of the bitstream ("contains no RAD source material"), validated on EVE Online's files | MIT (JS, active Oct 2026, 2 stars) | The missing codec, in our language. Young: pin it and vendor it, as the audit said of kascade |
| [Norbyte/lslib](https://github.com/Norbyte/lslib) | Granny reading and writing for Divinity and Baldur's Gate 3, with **all of Granny's curve encodings** (`DaK32fC32f`, `D4nK8uC7u`, `D3K16uC16u`…) | MIT (C#, 946 stars) | The reference for curves. It refuses compressed GR2 |
| [eezstreet/D2RModding-SpriteEdit](https://github.com/eezstreet/D2RModding-SpriteEdit) | `.sprite` ↔ PNG | GPL-3.0 | Not needed: the format is a header and raw pixels |
| three.js | Skinned meshes, offscreen WebGL2 | MIT | The renderer |

So the 3D reader is ours to assemble from three MIT references: BitKnit2 from carbonenginejs's spec, the D2R object
graph after D2RModelViewer, and curves after lslib. Before that is built, nobody can say which of Granny's 21 curve
encodings D2R's animations use. Measuring that is the prototype's first job.

**Two ways for the hero.** The hero is one unit and wears everything, so there are two choices:

- **Pre-render per COF layer**, as the classic gear sheets are: each part and item rendered alone, with the default
  body as an invisible depth holdout so the layer is cut where the body covers it. Then composite at run time by
  COF's layer order, as today. Every armour look × weapon class × mode × 16 directions comes to tens of thousands of
  sheets and gigabytes. **XL**.
- **Draw the hero live in 3D**: three.js renders the one model into a render texture each frame, and Pixi draws it
  as a sprite in its depth slot. One model, any gear, D2R's own blending, a few ms a frame. It needs the same reader
  plus a live skinning path, but no gear explosion. **L**, and worth prototyping if the monster prototype passes.

## 3. Costs on the desktop

**Disk.**

| What | Classic | HD | Note |
|---|---|---|---|
| Interface: items, icons, cursors, the panels we use | ~12 MB (`items` 6.6 MB, `ui` 4.8 MB) | **~150–200 MB** as PNG (~550 MB raw; the HD items went 58 → 14 MB) | The 1.75× lowend copies would be a quarter of that |
| Monsters at 2× | 6.6 GB decoded, 471 MB on disk | **26 GB decoded, ~6–7 GB on disk** (PNG at the ratio the HD items gave, 24%; BC3 pages, 1 byte a pixel, much the same) | Rendered 3D compresses far worse than D2's palette art |
| Monsters at 3.5× (D2R's own) | | 81 GB decoded, ~20 GB on disk | Too much; and 2× already matches a 1440p-to-4K screen's 2.4–3.6 device px per D2 px within mipmapping |
| Heroes and gear at 2×, per layer | 281 MB | ~3–5 GB | Or ~0 with a live 3D hero |

**Extraction time** (Apple Silicon, measured where stated):

- Interface: the CASC reads the 444 item sprites in 0.1 s, and our encoder writes them as PNG in 1.0 s at zlib level
  1 (11.3 s at the default level). The whole interface set is a few seconds on the extractor's PNG workers.
- Monsters at 2× (estimated): 151,769 frames of about 30k px each make 4.6 GP to encode: ~5 min on one thread at the
  measured 14.5 MP/s, under a minute on 8. Rendering adds 2–4 ms a frame (skinned mesh, readback) on one GPU queue:
  5–10 min. So **10–15 minutes** for all monsters, against today's ~30 s for the whole classic extraction. It must
  run after the classic extraction, in the background and act by act, with the game playable on classic art
  meanwhile.

**GPU memory and frame time.**

- At 2×, every look is 4× the bytes. Either `LOOK_BUDGET` goes from 225 MB to ~900 MB on the desktop, which is fine
  on 16 GB Macs and 6 GB+ GPUs but tight on 8 GB Macs, or the pages go to the GPU as BC3/BC7 through Pixi's DDS/KTX2
  loaders, at 1 byte a pixel, back to ~225 MB. The prototype must confirm that the compressed formats exist on
  Electron's ANGLE. Apple Silicon's Metal supports BC; Windows' D3D11 does.
- **Fill cost doesn't change**: the backbuffer is still capped at 4.5 MP (about 4.5 ms of GPU in an Act V fight on
  an M4, [the fullscreen notes](../perf/2026-10-15-fullscreen.md)). What grows is texture bandwidth and page count.
  At 2×, a 4,096 page holds a quarter of the frames, so more texture switches break Pixi's batches. HD art also wants
  linear filtering and mipmaps, not the nearest-neighbour sampling the pixel art keeps.
- **Loading:** a look is 4× the bytes to fetch, decode (an HD inventory background's PNG decodes in 34 ms against
  4 ms for D2's) and upload. Act transitions and boss arrivals lean on the bank's streaming more. The 16,100-px globe
  strip is past the 4,096 limit and is split into blocks as `sprites.ts` already does.

**The gameplay side.**

- **Anchors:** with `resolution` = the scale, origins, trims and frame boxes stay in D2 pixels. The fitting step
  above puts the feet where the classic frame has them, so nothing in `combat.ts`, `cull.ts`, the labels' `restTop`
  or the corpse cut-outs changes.
- **Hit boxes** are monstats sizes in D2 units, never pixels. Unchanged.
- **Depth:** sorting by feet is unchanged. HD silhouettes are a little fuller (weapons, cloth), so overlaps read
  slightly differently.
- **Timing:** unchanged, because frames are resampled to D2's counts and events.
- **The interface:** DOM images at D2's sizes. Only the inventory and paper-doll grids need D2R's layout numbers.

**The mixed look.**

- **HD interface over the classic world** is a combination D2R never ships: its one toggle swaps everything. It is
  the safest gain, though. Crisp panels, icons and items on any screen, and the world untouched. The risk is the
  painted 3.5× panels beside 1× pixel-art units. Remasters often take that risk, and the interface's dark stone sits
  well with D2's palette.
- **HD units on classic floors** risk "stickers". D2R's models are lit by its scenes, and ours would carry one fixed
  light over flat DT1 ground with D2's own shadows. The prototype must show it on a real floor before it is decided.
- **All HD** needs the floors and the effects, which are out of reach. So "all HD" can never be D2R's look in our
  renderer. The best it can be is HD units and interface over D2's ground and D2's spells.

## 4. The rules

- **Own files only.** The extraction reads the player's own D2R install, read-only, on their machine. Its output goes
  to the app's data folder (`userData`), beside today's `d2/`. Nothing of D2R's HD art is hosted, put in the installer
  or the web build, or committed. `tools/casc.ts` already refuses to write inside the install.
- **Desktop only, D2R only.** The HD part is a desktop extraction part (`desktop/parts.ts`), offered only when
  `tools/install.ts` detects D2R. The web's setup never offers it. The browser could do the 2D half technically, but
  the gigabytes and the offscreen 3D belong to the app.
- **The package checks** gain D2R's formats. `desktop/verify-package.ts`'s `FORBIDDEN_EXTENSIONS` (today `.mpq`,
  `.dc6`…, `.ttf`, `.otf`) and `tests/noGameFiles.test.ts` add `.sprite`, `.texture`, `.model`, `.skeleton`,
  `.animations`, `.timelines`, `.particles`, `.gr2`, `.dds` and `.ktx2`, and an HD output folder name.

**What HOR-1315 (Blizzard's Legal FAQ) changes:**

- **Notices.** HOR-1315 already plans D2R's © line beside D2's and LoD's. With HD art on screen it is required. It goes
  on the desktop setup screen and the game's trademark screen whenever the HD part is in use.
- **"Not altered, decompiled or reverse engineered."** The 2D half is the same kind of conversion the extraction
  already does to DC6 and DCC: raw pixels to PNG. The 3D half goes a step further. It decodes RAD's Granny and
  BitKnit formats through community reverse-engineered readers, then *makes new images* from Blizzard's models. Those
  renders exist only on the player's machine. Still, it is further from the FAQ's "unaltered" than anything we do
  today. This is the user's call (below).
- **No RAD or PopcornFX code** may be bundled. The readers above are clean-room MIT, and carbonenginejs says so of
  its BitKnit2 spec. GPL tools stay out.
- **Sharing.** Landing shots, Discord videos and the pinned skill chart stay on classic art. HD screenshots would put
  D2R's art in public. If any are ever made, they go on the takedown list (`docs/takedown.md`).

## 5. Recommendation

| Phase | What | Effort | Gate |
|---|---|---|---|
| **0** | `tools/casc/sprite.ts` (SpA1 → RGBA, strips → frames) and `texture.ts` (the `<DE(` header → DDS or RGBA). Synthetic-fixture tests. The forbidden extensions above | **S** (1–2 days) | — |
| **1** | **HD interface**, desktop, D2R installs: the 331 item assets plus the 142 unique looks, skill icons, cursors, the inventory, stash, character, skill-tree and store panels on D2R's layout JSON, HD fonts in the bitmap-font places. A VIDEO OPTIONS switch, INTERFACE: CLASSIC / HD, shown only with a D2R install. HD only (no lowend). Its own extraction part | **M** (about a week) | Playtest the mixed look |
| **1b** | The HUD on D2R's own redesigned bar and globes, or kept classic | **M** | The user's look call |
| **2** | **3D prototype, timeboxed to a week:** one zombie, one NPC, one chest. BitKnit2, the GR2 graph, one skeleton, the curve encodings the zombie uses, three.js offscreen in Electron, D2's camera fitted to the classic sheets, D2's frame counts, a `PackedSheet` at 2×. Measure ms a frame, MB a look and the BC3 path on ANGLE, and look at it on a real Act I floor | **M** | Go or no-go on the look, the cost and the legal call |
| **3** | All monsters, NPCs, objects and ground items, pre-rendered act by act in the background after the classic extraction. BC3/KTX2 pages. The bank's budget at 2× | **L** (2–3 weeks) | Phase 2 passed |
| **4** | Heroes: the live 3D hero (prototype first) or per-layer pre-renders | **XL** | Phase 3 shipped |
| — | Missiles and effects, floors, lighting: **stay classic** | — | Out of reach as authored |

Build phase 0 and 1 first. They are cheap, low-risk and fully D2R's art. Don't commit to 3D before phase 2 has shown
a pre-rendered zombie on a classic floor at 2× and measured what it costs. The likeliest answer is that HD units over
D2's ground and spells look mixed, and that is what decides phase 3.

**Decided (vetoable):**

- HD unique looks: the 142 uniques D2R draws with their own art get it in HD. That's what a D2R player knows.
- HD at 3.5× only for the interface, 2× for anything pre-rendered.
- Missiles, floors and lighting stay classic.

**The user decides:**

1. **Phase 1:** an HD interface on the desktop for D2R installs, yes or no. And should it be on by default for D2R
   players, or off until they choose it?
2. **The HUD:** D2R's redesigned bar and globes, or D2's control panel kept as it is.
3. **The 3D prototype (phase 2):** spend a week on it, knowing it goes further than today from the FAQ's
   "unaltered" (new renders made from Blizzard's models, through reverse-engineered codecs), even though nothing
   leaves the player's machine.
4. **If the prototype passes:** about 6–7 GB of disk and 10–15 minutes of background extraction for HD monsters.
