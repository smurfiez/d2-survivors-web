# Sound and music

D2's own sounds, ambience and music in the game: what the extraction's manifest holds, how a sound is named and played, music and ambience, the volume sliders and mute, and what's fetched when.

<!-- covers:
  src/game/audio.ts
  src/game/soundSpace.ts
  src/game/worldSounds.ts
  src/game/footsteps.ts
  src/game/areas.ts
  src/game/voice.ts
  src/game/blowSounds.ts
  src/game/hitClass.ts
  tools/extract-audio.ts
  tools/scenery-sounds.ts
  tools/encode.ts
  src/game/frontend/optionRows.ts
-->

Everything plays over Web Audio from `public/d2/audio.json` (`tools/extract-audio.ts`, read by `src/game/audio.ts`). Browsers start audio only after a key, pointer or touch gesture (`keydown`, `pointerdown`, `pointerup`, `touchend`), so the game is silent until then, and for good without the files. A key or click whose context the browser won't make (no output device just then) leaves it to the next one (HOR-4252). A replay's page in Node has no sound at all (HOR-7535): `silence` before its game is built leaves it no manifest, so no sound is listed, fetched or kept, and the world's own sounds (`worldSounds.ts`) aren't timed. What plays never reads a sound, and a sound's rolls are the cosmetic generator's ([replay.md](replay.md#the-cost-of-one-replay)). The extraction writes each sound and track as AAC in an `.m4a` (or WAV without an encoder); how it encodes them, and what a D2R install changes, is in [Game files](game-files.md).

## The manifest

`audio.json` (`AudioManifest` in `audio.ts`) holds:

- `sounds`: each game key → its files (a sounds.txt group's, one picked at random as D2 does) at sounds.txt's volume (0–255 as 0–1), with D2's sustain loop where the file has one, and its sounds.txt `falloff` (0–4) and `priority` (0–255), which place it (below, HOR-4947);
- `music`: the tracks by name, from soundenviron.txt's songs (`act1`–`act5`, `town`, `tristram`, `diablo`, `baal`; `tristram` plays in the Search for Cain's Tristram, HOR-1634), and every sound environment's song by its sounds.txt name less `music_` (`monastery`, `kurast_sewer`, `xicecaves`: HOR-4949), 27 files in all;
- `drops`: each base item's landing sound and the frame of its flip it lands on, by its English name;
- `weapons`: each weapon's weapons.txt hit class, which picks its blows' sounds (HOR-768);
- `classes`: the keys each class owns (its skills', its hero's, its lines and its summons');
- `run`: the keys every run plays whatever its class and act (level-up, pickups, drops, shrines, lights, the red portal, the smiths' lines);
- `ambience`: each D2 sound environment (soundenviron.txt, `wilderness`, `catacombs`...) with its loop, its events and their delay, its night's loop and events where they differ (`night`, `nightEvents`) and its song (`song`), HOR-4949; each act's areas by name → environment; and each act's wilderness, for a zone none of its areas match.

Two other manifests add theirs at run time (`addAudio`): `frontend.json` the heroes' `select.<class>` and `deselect.<class>` sounds and the `title` music, and the Rogue Encampment's `town.json` its people's lines (Cain's and Akara's Search for Cain lines among them, HOR-1632: Akara's play in the camp, and Cain's thanks in Tristram, fetched from `town.json` there where a run began without the camp, HOR-1634) and its chickens' and cows' sounds ([The Rogue Encampment](camp.md)).

## Sound keys

A key is `<what>.<event>`, named by the extractor:

- a class skill's (by its camelCased skills.txt name): `fireBolt.cast` (stsound, or the Barbarian's stsoundclass), `.do` (dosound), `.travel` (its missile's TravelSound, or its first child's) and `.hit` (HitSound or ProgSound); sounds D2 plays from code are added by `CLASS_NAMED` in `tools/extract-audio.ts` (`corpseExplosion.hit`, `chargedBoltSentry.fire`);
- the hero's: `sorceress.hit`, `sorceress.death`, her footsteps `step.<light|medium|heavy>.<ground>` (her class's set, owned by it: HOR-4950), and her lines `voice.sorceress.<moment>` (below), with her Search for Cain lines (`QUEST_VOICE_LINES` in `tools/extract-audio.ts`, HOR-1632): `act1FindTree`, `act1FindCairn`, `act1FindTristram`, `act1RescueCain`, which the quest speaks as the Tree stands, the stones rise, Tristram opens and Cain is freed (`cainSearchView.ts`, HOR-1634; kept out of `voice.ts` VOICE_LINES, which the Sounds part bundles);
- a summon's, by its classes.json unit: `skeleton.attack`, `.hit`, `.death`, `.spawn`, and `.init` (the fire golem's fire, HOR-4948);
- a monster's, by its monsounds.txt set: `mon.<set>.attack1`, `weapon1`, `attack2`, `weapon2`, `hit`, `death`, `skill1`–`skill4`, `neutral`, `init` (what it plays as it comes in: a loop for as long as it's there where sounds.txt loops it, its key's `loops`) and `flee` (HOR-4948), and its skills' casts as `mon.<set>.cast.<skill>`; its missiles' as the monster catalog names them (`missile.<name>.travel`, `.hit`);
- a boss's taunt: `taunt.bloodraven`, `taunt.smith`, `taunt.diablo` (one of its takes also as the Dark Wanderer takes a hero into Hardcore, `diabloWarns`, [camp.md](camp.md#the-dark-wanderer); `play`'s `take` picks a take rather than one at random);
- a weapon blow's: `swing.<hit class>` and `impact.<hit class>` (`hitClass.ts` `BLOW_SOUNDS`);
- the rest by name: `levelUp`, `click`, `item.flippy`, `item.unique`, `pickup.gold`, `pickup.potion`, `pickup.chest`, `drop.<sound>`, `kick`, `boss`, `diablo.yell`, `curse.amplify`, `charsi.greeting`, Charsi's Forge's `forge.temper`, `forge.took` and `forge.hellforge` (HOR-6256: her anvil, the Hellforge's flash and blow), each act's smith's `.greeting` and `.farewell`, and the scenery's (`tools/scenery-sounds.ts` `SCENERY_SOUNDS`: `shrine.<id>`, `light.death`, `portal.open`, `portal.enter`, and the objects' loops, `loop.brazier`, `loop.torch`, `loop.houseFire` and `loop.flies`, HOR-4948, and `well.use`: a well drunk from, HOR-4959);
- the Search for Cain's (HOR-1632, `QUEST_NAMED` in `tools/extract-audio.ts`), not in `run`, loaded as an Act I the Search for Cain plays in begins (`cainSearchView.ts` SEARCH_SOUNDS, HOR-1634): `quest.done` (D2's quest-complete chime), `cairn.stone1`-`cairn.stone5` and `cairn.success` (the stones lighting, and all five lit), `gibbet.drop` and `gibbet.impact`. The quest items' own sounds are already the drops' and pickups' (`item_book` is `drop.book`, `item_scroll` `drop.scroll`, `item_potion_drink` `pickup.potion`);
- an area's ambience: `ambience.<environment>` (its loop) and `ambience.<environment>.event`, and its night's, `ambience.<environment>.night` and `.night.event`.

## Playing a sound

`play(key, { volume, delay, duration, at })` plays a random file of the key at its volume, if it's loaded and the key's rule allows another copy. With a `duration` (its own or its rule's) it plays that long, looping D2's sustain where the file has one, then fades out over 0.15 s: a missile's travel sound lasts as long as it flies.

- **Rules** (`Rule`: `max` copies at once, `gap` seconds between starts, `jitter` of pitch, `duration`): 3 copies, 0.04 s and ±4% by default, merged from `prefix.*`, then `*.suffix`, then the key itself (`audio.ts` RULES). Hundreds of monsters die at once, so each key gets a few copies (a hit or a cast 2, a death 4) and past that a crowd sounds the same; a boss's taunt, the hero's lines and the smiths' are one at a time. Each class adds its skills' rules (`soundRules` in its kit, `addSoundRules`) and its hero's hit and death (`heroSoundRules`) as it's picked; the camp adds its animals'.
- **Where it's heard from** (HOR-4947, `soundSpace.ts`): a sound with `at` (a monster's, a missile's, a summon's, the hireling's, an object's, a shrine's, a drop landing) is placed as D2 1.14d places it, from the hero, whom the game hands to `listen` each frame. The world's units are D2's screen pixels (the view is D2's 800 × 600), so D2's numbers hold as they are:
  - its distance is measured on the floor, the screen's vertical offset counted twice (`floorDistance`);
  - it plays at full volume up to its sounds.txt Falloff's near limit and fades linearly to nothing at its far one (0: 60-400, 1: 60-700, the default and most sounds', 2: 200-1000, 3: 400-1500; 4 is heard everywhere), and one past the far limit never starts (`placeSound`);
  - on top of that, D2's 2D mixer softens it as if heard from 640 above the floor: 1 at the hero, about 0.85 at the screen's side;
  - it pans by its sideways offset, all the way to one side at 400, the screen's edge;
  - each frame it's placed again, so it follows what it comes from, and one now past its reach stops.
  
  A sound without `at` is the hero's own (her skills' casts, her hit and lines, her blows) or the menus': centred, at full volume.
- **Voices:** at most 48 sounds at once, and the same file never twice within 0.02 s (skills sharing a cast sound in one frame). With all 48 in use, or a key at its copies, a new sound takes the voice of the lowest-ranked one it outranks, which fades out in 0.03 s, else it doesn't start: the higher sounds.txt Priority wins, then the nearer, and a tie keeps the voice (`outranks`, `weakest`). The hero's own sounds rank 80 above their Priority, as D2 ranks the player's, held to 255 (`rankOf`: D2 keeps the sum in a byte, so its own 255s wrap round to the lowest). So in a horde a key's copies go to the nearest monsters, and the hero's sounds are never crowded out by the world's. A sound whose end the browser never reported lets its voice go a second after it should have ended (HOR-770).
- **What plays itself:** a skill's `.cast`, `.do` and `.travel` as it fires (`skillCast`), the `.cast` of a class's own voice (stsoundclass: the Barbarian's yells and grunts, the Amazon's Jab and Fend, `CLASS_VOICED`) only for a hero of that class, so gear's Battle Orders on an Amazon casts without the Barbarian's cry, as D2's (HOR-5041); a projectile's `.hit` on what it hits; an item's flip, then its base's landing on D2's frame, and a unique's, set item's or runeword's chime (`item.unique`, a quest item's, D2 having none for uniques or sets), and with a runeword D2's rune drop sound on a rune's frame (`drop.rune`, misc.txt's item_rune, HOR-4893), since it drops finished with no runes to make it (`audio.ts` `dropSounds`); a boss's arrival, a stinger (`boss`), then his taunt 0.8 s later and his own music if he has one (`bossArrives`; Diablo's yell, taunt and music: `diabloArrives`).
- **The world's own sounds** (HOR-4948, `worldSounds.ts`, each frame of a run), as D2 1.14d plays them:
  - **A monster's idle sound** (`mon.<set>.neutral`) as it starts walking, onto the field or after a blow (`neutralDue`): the rest after any monster's last (a random 30-90 frames) over, its own monsounds.txt NeuTime past since its last, within 700 of the hero, on one roll in 16. About one at a time, whatever the horde.
  - **Loops** for as long as their source is there: the field's braziers' and torches' fires (`tools/scenery-sounds.ts` `OBJECT_LOOPS`, by objects.txt Token, from D2's own table of each object's sound: an Act I brazier's and every act's big braziers' `loop.brazier`, the torches' and Act II's braziers' `loop.torch`; the burning houses' fires and flies wait for the preset rooms' objects), a monster's `init` loop (mosquitoes', swarms', will-o'-wisps', finger mages') and a fire golem's. One voice a loop at the nearest that has it, as D2 plays one channel for all a loop's sources (`holdLoops`): it follows the nearest as she moves, fades out with none within its Falloff, and fades once the run stops holding it (a pause, the run's end). An `init` that doesn't loop plays once as the monster or summon comes in.
  - **The Fallen's scream** (`mon.fallen.flee`) as one turns to flee (`afflictions.ts` scare: gear's Hit Causes Monster to Flee), 6-8 frames late, none within 3 frames of the last.
- **Weapon blows** sound as D2's (HOR-768, `blowSounds.ts`): each blow of the hero's `A1`, `A2` or `S3` (Attack, a weapon skill, the Barbarian's second hand) swings by the hit class of the weapon in hand (or her starting weapon's), on D2's frame of it, and the first physical blow it lands on a monster in reach plays its impact. A bow, a crossbow and a claw swing silent; a Druid in a wereform is unheard.
- **The hero's footsteps** (HOR-4950, `footsteps.ts`), as D2 plays a player's: her class's set, light (the Sorceress, Necromancer, Assassin and Druid), medium (the Amazon and Paladin) or heavy (the Barbarian), as 1.14d's Game.exe gives each, running, four takes a ground. Two steps a run cycle, on its first frame and its half (`Game.ts` heroStep, by her stride). The ground is her floor tile's, by its DT1 material bits in D2's order (dirt, indoor stone, outdoor stone, sand, wood, snow: tiles.json's `material`), else her area's sound environment's Material 1 (audio.json's environs' `material`), else dirt: Act V's snowfields are snow, the desert sand, the Catacombs stone. The first step after a pause (longer than half again a step's time) plays at 160 of 255, as D2's. The camp and Tristram's map take their area's. Monsters' steps would be noise in a horde: only hers.
- **The hero's lines** (`voice.ts`, HOR-177): her class's own D2 recordings at D2's moments: a full inventory, gear she can't use, entering Act I's and Act V's first wilderness, and Andariel's, Diablo's and Baal's fall (`VOICE_LINES`). One line at a time with 0.3 s after it, an inventory full no more than every 12 s and gear she can't use every 4 s. They come from d2speech.mpq and d2xtalk.mpq; an install without them is silent there.

## The mix and the sliders

Every sound and the ambience go through the sound bus: a compressor, which keeps a big fight dense without distorting, then the Sound slider's fader. Music has a bus and fader of its own. Both go into a master at -2 dB and a limiter at -3 dBFS (`audio.ts`, HOR-415, HOR-470). At the default (both sliders up), a quiet Act I minute measures about -17 LUFS and a busy Act IV one, or a dense Hell fight, about -15, peaking at -3 dBFS ([docs/perf/2026-10-17-sound-levels.md](../perf/2026-10-17-sound-levels.md); with the sounds placed, [docs/perf/2026-10-30-positional-sound.md](../perf/2026-10-30-positional-sound.md)).

- **The sliders** are Options → SOUND OPTIONS: SOUND, MUSIC and MUTE (`src/game/frontend/optionRows.ts`), from the main menu or D2's Esc menu over a run; without D2's front end extracted, the HTML pause menu's Sound, Music and Mute (`hud.ts`). A drag sets them in steps of 0.05, the arrow keys in 0.1. A slider's position is squared into its fader's gain (`sliderGain`): 0.5 is -12 dB, the lowest step -52 dB, and 0 silent.
- **Mute:** MUTE, or M in the game (a banner says Sound off or Sound on): the master goes to 0, no new sound starts, and the music stops streaming. The mute is saved, so a page can open silent: its first run says "Sound is off. Press M to turn it on" (the key as bound; `mutedLine`, `isMuted`, `Game.ts` `tellMuted`, HOR-5022: players who had pressed M once reported "no sound" from every later session).
- **Stored** per browser in localStorage, `d2-survivors/audio/v2`: `{ sfx, music, muted, otherMusic }`, the slider positions 0–1 (`loadSettings`). Both sliders are up and sound on for a first visit; older saves' linear volumes (`v1`) carry over at the same gain; without storage they last until the page reloads.
- **Back from a pause** (the Esc menu, a hidden page, a lost display), the run wakes the sound (`wakeAudio`, HOR-770): the context starts again if the browser suspended it, and the sound bus is built anew, since a compressor gone bad would keep every sound silent while the music played on. When the page is hidden or the Android shell enters background mode (`d2s-background-change` / `__d2sBackgroundRenderSkip`), the active `<audio>` track pauses and the `AudioContext` suspends; `wakeAudio` brings both back once visible again, and `resumeContext` stays idle while `backgrounded()`.
- **A stopped context** ("interrupted" or "suspended") starts again on the next gesture of any kind (`pointerup`, `click`) when not `backgrounded()`, on a controller's press (`padPressed`, from `padControl.ts`), and each second while the page shows until it runs; a music track the browser paused plays again with it (HOR-3565).

## Music

`playMusic(name)` crossfades to a track over 2.5 s; null fades it out. The title and the menus play `title`; the camp and Charsi's window `town`, but Hardcore's camp at night plays `tristram` in its place, with the camp's own ambience under it (HOR-3538, `Game.ts` `campAtNight`, [camp.md](camp.md#hardcores-camp)); each act its own as it comes into view (`act1`–`act5`, `Game.ts`), the fallen act's fading under the loading screen; Baal's waves bring `baal` to the Throne, and Diablo `diablo`, which the Secret Cow Level plays too (`cowLevel.ts`); the Cow tier wobbles its pitch (`setMusicRate`, HOR-551), back to rate 1 as the game enters the camp, a menu or the loading screen (HOR-2596). A smith's portal leaves the act's music playing.

**Each area its song** (HOR-4949): an act's own track gives way to the song of the area's sound environment (soundenviron.txt Song, `areas.ts` `areaTrack`), as D2 plays it: the Catacombs the monastery's, the Tomb's, the Arcane Sanctuary's, the Harem's, Kurast's, the Spider Forest's and Lair's, the Durance's (Kurast's sewer), the River of Flame the mesa's, Act V's siege, ice caves, Nihlathak's temple and the Worldstone Keep Baal's. It follows the area the ambience plays (below), crossfading as it changes, and an area whose song is the act's own file (an act's wilderness, the River of Flame) keeps the track playing on. A change of act waits for its new area before a song takes over. A boss's music, the camp's, Tristram's and the side areas' stay as they are.

A track streams through an `<audio>` element, looped (decoding an 8-minute track whole would take hundreds of MB), and not at all while muted or with its slider at 0 (HOR-706). A track the browser won't route stays silent rather than holding up the menu or act that asked for it (HOR-873). A track that won't load or play (a media error, a refused `play()`) is a warning in COPY DIAGNOSTICS' log; one stopped by the next change of track isn't.

## In COPY DIAGNOSTICS

Its `sound` line (`audioReport`, HOR-4252) says how the sound stands: the context's state and sample rate, or that no key or click has started it yet, or why the browser wouldn't make it; the sliders and mute as saved; the track and whether it plays; the voices in use of 48; and the files decoded of those fetched. `no audio.json` is a page without the manifest. A context the browser stops (suspended, interrupted), and its coming back, are notes in the log (`sound: the audio context is …`). Reports of silence before it said none of this, so a saved mute couldn't be told from a stopped context.

## Ambience

Each area plays D2's ambience under the music (the Blood Moor's wind and birds, the Catacombs' screams, the River of Flame's rumble), at D2's levels inside the Sound volume (`playAmbience`):

- The area is the one the hero stands on (`stage.ts`, HOR-163), else the zone the act's clock is in; once the act boss is up, his lair's (`LAIRS` in `src/game/areas.ts`: Andariel's Catacombs Level 4, Duriel's Lair, Mephisto's Durance of Hate Level 3, Diablo's Chaos Sanctuary, Baal's Worldstone Chamber). Its name is looked up (`areaKey`) in the act's areas, then any act's, else the act's wilderness, so a zone an act adds finds its ambience by itself. The camp's `town` music brings the Rogue Encampment's (Hardcore's camp, under `tristram`, asks for it itself); the title none.
- An environment is a loop and one-shot events (birds, drips, screams): the next event comes at a random moment within D2's Event Delay (a second at least), panned to a random side and at 40-100% of its volume, as D2 places them around you. It crossfades over 2.5 s; areas sharing a loop (the River of Flame and the Chaos Sanctuary) keep it going and change only their events.
- **Night** (HOR-4949): from dusk to dawn, 180° to 340° of the day's angle (`lighting.ts`, HOR-4919; `areas.ts` `nightSounds`, which Game.ts hands `audio.ts` `setNight` each frame), an environment plays its night's loop and events where they differ from its day's: the wilderness's and Act V's crickets and howls, the desert's, the jungle's and Kurast's nights. The loop crossfades as the night comes and goes; the dungeons' are the same by night.

## The rain

D2's rain loop (HOR-4916, [runs.md](runs.md#the-weather)) isn't audio.json's: `weatherView.ts` adds it from `weather.json` as `weather.rain` (`RAIN_SOUND`), and `playRain(level)` plays it on the sound bus beside the ambience, its whole file looped, at sounds.txt's volume (200 of 255) times the storm's strength, following it with a half-second time constant. At 0 it fades out and stops; the next storm starts it again. Snow is silent, as D2's.

## What's fetched when

Nothing audio is fetched just in case. A key's files are fetched once and decoded once audio unlocks; a decode that fails is tried again, one at a time, up to three times (HOR-768).

- **The menus** fetch their click and stream the title music; the hero select fetches the heroes' select and deselect sounds; the camp its people's lines, its animals' and the heroes' select sounds, and the items' (`loadItemSounds`: the bases' landing sounds, the pickups' and the flip, HOR-1671), which its stash, Charsi and the smiths play before any run has loaded them.
- **A run** fetches the sounds every run plays (`run`) once its opening monsters are in, but the later acts' smiths' lines, which come as each act's boss falls and its portal is on its way. The class fetches its hero's hit, death and lines (her Search for Cain lines among them, as `voice.<class>.`), its summons' sounds and its first tier's skills' as it's picked; the rest of its skills' as a card offers one or the build has it (`classes/art.ts`, HOR-706), and the skills its gear casts with the gear. The weapon in hand fetches its hit class's swing and impact.
- **The objects' loops** come with the run's sounds (`run`), and a monster's `init` and `flee` with its set.
- **The MonsterBank** streams the sounds of the monsters, their missiles and the taunts of the bosses and uniques the act's next stretch needs (`streamSounds`), and lets them go with the monsters (`unloadSounds`).
- **Each area** fetches its ambience as it's wanted, and lets the last one's go after the crossfade unless the new one shares its files.
- **The rain** (`weather.rain`) is fetched the first time a storm rains, and kept.
- **Music** streams as it plays.

What a menu, the run or the class asked for (`loadSounds`) stays for the session; what's streamed goes when it's let go.

In a dev build, `__soundTap` on the page gets every sound, line, track and ambience the game asks for, whether or not audio is unlocked, for `tools/video` to rebuild a capture's soundtrack (HOR-187): a sound with its placement (gain, pan, distance, none past its reach) and its rank, which `tools/video/mix.ts` keeps voices by as the game does.
