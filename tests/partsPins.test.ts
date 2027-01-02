// HOR-820 changed how the install's bytes are read (tried again when the disk fails, the error's code kept), not what
// any part writes: the classic MPQs read byte for byte as before. So no part's fingerprint may move, or every player
// would extract everything again, and the website's would pick their folder again. The readers are fingerprinted as
// their pins (tools/extract-parts.ts PINNED_READERS); these are the live build's (20261018.5, the last before HOR-820).
//
// A change that does change what's extracted moves some of these: put the new ones here, knowing that the players
// extract those parts again on their next update.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { transformSync } from 'esbuild';
import { expect, test } from 'vitest';
import { canUpdateParts, checkData } from '../tools/extract/parts.ts';
import { refreshPlan } from '../src/game/ownFiles/refresh.ts';

const ROOT = join(import.meta.dirname, '..');

/**
 * What tools/extract-parts.ts computes, in Node of its own: it bundles with esbuild, and the tools it reaches aren't
 * this project's to type-check.
 */
function measure(): { pins: Record<string, string>; layout: string; realLayout: string; fingerprints: Record<string, string> } {
  const module = pathToFileURL(join(ROOT, 'tools', 'extract-parts.ts')).href;
  const script = `const m = await import(${JSON.stringify(module)}); const { parts } = await m.extractParts(${JSON.stringify(ROOT)});
process.stdout.write(JSON.stringify({ pins: { ...m.PINNED_READERS, ...m.PINNED_ACTS }, layout: await m.pinnedLayout(${JSON.stringify(ROOT)}), realLayout: m.realLayout(), fingerprints: Object.fromEntries(Object.entries(parts).map(([n, p]) => [n, p.fingerprint])) }));`;
  const out = execFileSync(process.execPath, ['--input-type=module', '-e', script], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  // StormLib says hello on stdout first.
  return JSON.parse(out.trim().split('\n').pop()!);
}

const MAIN_BEFORE_HOR_820 = {
  // HOR-2747 and HOR-3089 moved every part: each step reads its art and sounds through lib.ts decodedOrSkip (or composite,
  // which does), so one file that doesn't decode is left out rather than stopping the extraction. A sound install
  // extracts the same files; every desktop player extracts all of it once more, on the Updating game files page.
  // HOR-959 moved Units, Items, Monsters, Heroes and Scenery: a composited sheet stacks its layers in its COF's order
  // for the way each direction faces. Missiles, Sounds and music and Automap move with the parts they read.
  // HOR-1632 moved Units, Items, Sounds and music, Scenery (and Automap, which reads it) and Town for Cain's rescue and
  // quests: Cain's look, the quest items, the quest sounds and the heroes' lines for it, the quest objects and Tristram,
  // Cain's and Akara's lines and the Quest Log panel. Each part's other keys are as they were; players extract the five
  // (and the Automap) once more. HOR-3194 moved Units alone: Tyrael and his wings for the Shattered Light (npcs.json's
  // tyrael3, tools/extract-tyrael.ts), the rest of the part as it was; players extract it once more, in seconds.
  // HOR-3538 moved Units again: the Dark Wanderer's idle and walk (npcs.json's darkwanderer), the rest as it was.
  // HOR-1650 (brought to main by HOR-7085) moved Units again: every monster look's timings (timings.json, from the
  // Monsters part's looks, which it now reads), its other files as they were; players extract it once more, in seconds.
  // The opening release's merge of online/next into batch/next moved it once more: the Monsters part it reads takes D2's
  // DD mode too (HOR-3018, tools/extract-monsters.ts MODES), so its timings hold DD's; the one extraction serves both.
  Units: 'a494720339a265bb',
  // HOR-4916 moved Floor tiles: a tile its DT1 marks as water says so (`water`), where a storm splashes; no floor slot
  // is water yet, so tiles.json is as it was. Automap, which reads it, moves with it: players extract the two once more.
  // HOR-4917 moved Floor tiles (and Automap, which reads it): the wilds D2 lays stamps in lie on one base slot.
  // HOR-4950 moved both again: each tile's DT1 material bits (`material`), which the hero's footsteps sound of.
  // HOR-4918 moved both again: Act I's 46 dirt-edge shapes in its wilds' and the farm's atlases, for its paths.
  // HOR-6176 moved both again: Matron's Den's crypt floor (tiles.json's matrons-den), the rest as it was. HOR-6185 moved
  // both again with the acts' modules the part bundles (src/game/acts, Uber Tristram's stage); what they write is as it was.
  'Floor tiles': '5ecb9b36b177415e',
  // HOR-866 moved Items and Gear: its 179 uniques' and 99 bases' art and looks, which players extract once more.
  // HOR-893 moved Items again: D2's five other perfect gems, for the experience gems past the diamond. HOR-973 moved it
  // once more: itemratio.txt into itemstats.json (the game rolls by 1.14's own rows until an extraction has it), and
  // HOR-959 with the objects' composite. HOR-174 moved it again: the set items' art, properties and sets (its tints on
  // the hero ride in itemstats.json, so Gear stays as it was). Players extract Items once more, in seconds. HOR-2987
  // moved it before HOR-174 shipped: Immortal King's Soul Cage, whose 1.14 row a trailing space hid. One extraction for both.
  // HOR-180 moved it again: the runewords' properties and their runes' (runes.txt, gems.txt), the bases' sockets and the
  // runes' pictures; players extract Items once more, in seconds. HOR-4274 moved it again: D2R's itemtypes.txt names
  // the bases' socket columns MaxSockets1-3, and a D2R extraction had every base at 0 sockets, so no runeword dropped.
  // A 1.14 extraction writes what it did; players extract Items once more, in seconds. HOR-4432 moved it again: a
  // runeword's runes.txt row is found by its runes too, and with none read the part is written without runewords rather
  // than stopping (a Spanish classic copy's stopped at Items). A 1.14 extraction writes what it did, byte for byte.
  // HOR-4922 moved it again: a runeword whose row reads no properties of its own is left out (it dropped with its runes'
  // lines alone), and itemstats.json marks the bases with no durability, which D2 never makes ethereal. Players extract
  // Items once more, in seconds. HOR-5265 moved it again: the Sorceress's Mana Potion (misc.txt mp3's invmp3 and
  // flpbps, items.json pickups mana). Players extract Items once more, in seconds. HOR-5632 moved it again: itemstats.json
  // marks the indestructible uniques, set items and runewords, and keeps D2's ModStre9s. Players extract Items once more.
  // HOR-5125 moved it again: setitems.txt's add func 0 bonuses, always on (alwaysOn: Trang-Oul's Claws, Civerb's Cudgel).
  // HOR-5878 moved it again: itemtypes.txt's StaffMods and their classes' skills (staffMods, classSkills), which class
  // bases roll their random single skills from. Players extract Items once more, in seconds.
  // HOR-4663 moved it again: the Jewel's six looks and Larzuk's Essence's art (items.json bases), D2's empty socket
  // (gemSocket), the jewels' affix rows and two strings (Quantity, Larzuk's ask) in itemstats.json. Players extract Items
  // once more, in seconds. HOR-6135 moved it again: the Hellfire Torch's and Annihilus's art, floor art and rows, and the
  // Standard of Heroes' (charm-codes.ts UBER_CHARMS, kept out of the code Gear runs, which stays as it was). Players
  // extract Items once more, in seconds. HOR-6157 moved it again before either shipped: the Pandemonium Event's keys and
  // organs (items.json's quest). One extraction for both. HOR-6256 moved it again: the Burning Essence of Terror's art
  // (charm-codes.ts FORGE_BASES). Players extract Items once more, in seconds. HOR-715 moved it again: the quivers'
  // art, Arrows' and Bolts' (charm-codes.ts QUIVER_BASES). Players extract Items once more, in seconds. HOR-7670 moved it
  // again: D2R's sixteen runewords' rows (tools/d2r-runewords.ts) in itemstats.json, with Mosaic's stat and
  // Metamorphosis's marks. Players extract Items once more, in seconds. HOR-7941 moved it again: a D2R install's set,
  // set item, stat description, Conviction and Famine cells put back to 1.14's (item-stats.ts SET_PINS and the rest),
  // so its itemstats.json, and the data hash, are a classic one's; a classic install's is as it was, byte for byte.
  // HOR-8111 moved it again: Tools of the Trade's two essences' art, the Charged Essence of Hatred's and the Festering
  // Essence of Destruction's (charm-codes.ts FORGE_BASES). Players extract Items once more, in seconds; till then the two
  // are drawn as placeholders. HOR-9458 moved it again: D2R's other new items for every player (tools/d2r-items.ts), the
  // repo's rows in itemstats.json and their art from 1.14's in D2R's tints, on either install. Players extract Items once
  // more, in seconds, as the update's moved part.
  Items: 'f23cebd04c1625b4',
  // HOR-4876 moved Monsters: monstats2's knockback class in the catalog (`knock`), which gear's Knockback rolls by; the
  // rest of the catalog and every sheet as it was. Missiles and Sounds and music, which read it, move with it, so
  // players extract the three once more. HOR-4915 moved the three again: monstats2's light (`light`: Light and
  // light-r/g/b), which monsters and uniques light the floor by; the rest of the catalog and every sheet as it was.
  // HOR-4952 moved the three again: monstats2's Bleed and localBlood (`bleed`, `greenBlood`), the blood monsters spray,
  // and the sprays themselves, red and green, packed with the monsters' missiles. HOR-4953 moved the three again:
  // monstats2's Height and deadCol (`height`, `deadCol`), which a monster shatters by, and the ice it bursts into.
  // HOR-4954 moved the three again: the overlays some monsters die under (`death`) and the body a Fetish Shaman
  // leaves (`endDeath`), and those overlays packed with the monsters' missiles.
  // HOR-5422 moved Monsters alone: monstats' ColdEffect per difficulty (`coldEffect`), which D2 gates chill, freeze and
  // Holy Freeze by. The rest of the part as it was; Missiles and Sounds and music, which read the monsters, move with
  // it. Players extract the three once more. HOR-5115 moved the three again: an install whose levels.txt gives an act
  // no monster stops the part with a GameDataError instead of writing a catalog of the bosses' minions alone; a whole
  // install's catalog and sheets as they were. Players extract the three once more. HOR-406 moved the three again: the
  // Diablo Clone's catalog row (a code spawn of Act IV's, on Diablo's look, so no new sheet), and Missiles his
  // Armageddon's rock and blast, which D2 draws from code. Players extract the three once more. HOR-6176 moved the three
  // again: the Pandemonium levels' ubers' rows (Lilith, Duriel and Izual, code spawns on their bosses' looks). HOR-6185
  // moved the three again: Uber Tristram's three Prime Evils and what they raise (Mephisto's skeletons and mages, Diablo's
  // demon hole, Baal's wraiths and vampires), code spawns, their looks new sheets where their colours are their own.
  // HOR-3018 moved the three again: each look's DD, the body D2 leaves lying once DT has played (a ghost's small
  // remnant, not DT's last frame, a column of mist). Players extract the three once more.
  Monsters: '276e2fe2b4133100',
  // HOR-2278 moved Missiles (D2's full-set glow, aura_fanatic, with the shared overlays) and Sounds and music, which
  // bundles the missiles' extractor. HOR-2965 moved both again: the Druid's vine pods, which draw his vines. HOR-4951
  // moved both again: the overlays the world draws on any monster as it's struck or burns, packed with the monsters'.
  // HOR-5115's Monsters check moved both again, the files as they were. HOR-406 moved both again (above), HOR-6176 and
  // HOR-6185 too, and HOR-3018.
  Missiles: '66627b5a619f1c0d',
  // HOR-768 moved Sounds and music again: each hit class's swing and impact, and the weapons' hit classes. HOR-4947
  // moved it again: each sound's sounds.txt Falloff and Priority (audio.json's sounds' `falloff`, `priority`), which
  // place it; the files as they were. Players extract it once more. HOR-4948 moved it again: monsounds.txt's Init and
  // Flee (`mon.<set>.init`, `.flee`, a summon's `.init`), the objects' loops (`loop.*`) and which sounds loop (`loops`).
  // HOR-4949 moved it again: every sound environment's song (27 music files where there were 9) and its night's loop
  // and events. HOR-4950 moved it again: the heroes' footsteps (`step.<weight>.<ground>`, owned by class) and each
  // environment's Material 1. HOR-4951's world overlays moved it with Missiles, merged into batch/next. HOR-4959 moved it again:
  // a well's sound (object_well, `well.use`) among every run's. HOR-5711 moved it again: a file gone when the step counts
  // its MB is left out by name instead of stopping the setup; the files as they were. Players extract it once more.
  // HOR-5115 moved it with Monsters, the files as they were. HOR-406 moved it with Monsters again: the Diablo Clone's
  // row names Diablo's sounds, which it has already. HOR-6176 moved it with Monsters again: the ubers' rows name their
  // bosses' sounds. HOR-6185 moved it with Monsters again (the Prime Evils and their minions). HOR-6256 moved it on its
  // own: Charsi's Forge's three sounds (her anvil, the Hellforge's flash and blow). Players extract it once more.
  // HOR-3018's DD moved it with Monsters.
  // The unified /setup route moved it: ownFiles/choice.ts's onSetupPage check, which catalog.ts reaches through d2url.ts
  // and the audio extractor bundles. What it writes is as it was.
  'Sounds and music': 'd1f9a5815582ca94',
  // HOR-879 moved Heroes: the skeletal mages' four looks, one an element. HOR-1284 moved it again: the Hydra's other two
  // heads (monstats hydra2, hydra3), eight sheets. They're kept out of SUMMONS, which Sounds and music bundles too.
  // HOR-7986 moved it on its own: a direction its DCCs lack drawn as the nearest (extract-classes.ts sameAsNeighbours),
  // the Raven's idle and flight and the spirit wolves' block and corpse. Players extract it once more.
  Heroes: 'e867ab65490f61fb',
  // HOR-1367 moved Gear, which bundles extract-items.ts for its colour maps, and Items: the charms' art, Gheed's Fortune
  // and the charms' affix rows in itemstats.json. Players extract the two once more. HOR-3437 moved Gear again: the
  // Druid's two-handed thrust layers (extract-gear.ts HELD), so he holds a spear; players extract it once more.
  // HOR-2249 moved it again: the Barbarian's one-handed thrust layers, for a javelin or a throwing knife. HOR-180 moved
  // it with Items, whose extractor it bundles (the runeword list): what it writes is as it was. HOR-3898 moved it again:
  // the Barbarian's 1JS, 1ST and 1JT (extract-gear.ts DUAL), so a dagger or a javelin in either hand is drawn as itself;
  // every other class's gear is written byte for byte as before, and players extract Gear once more, in about a minute.
  // HOR-4663 moved it with Items, whose extractor it bundles: what it writes is as it was. HOR-6470 moved it again:
  // every class's layers for every weapon class a base calls for (extract-gear.ts HELD), so a Necromancer's bow is
  // drawn as a bow, not his wand; players extract Gear once more, in about a minute. HOR-7670 moved it with Items, whose
  // extractor it bundles (the runeword list): what it writes is as it was. HOR-9458 likewise (D2R's other new items).
  Gear: '47f2f40d30cea8f3',
  // HOR-2524 moved Interface: a font latin's folder doesn't give is read from latin2's, kor's or chi's, and the fonts
  // still missing are named in ui.json. Players extract it once more, in seconds. HOR-3832 moved it again: the life
  // globe's poisoned green (hlthmana.dc6's third frame); once more, in seconds. HOR-3298 moved it in the same release:
  // Akara's potions' pictures (misc.txt's hp3-hp5, yps and wms), one extraction for both. HOR-6256 moved it again: D2's
  // anvil (menu\\upgrade.dc6) for Charsi's Forge; once more, in seconds, with Items and Sounds.
  Interface: '532d2f5b77d18c79',
  // HOR-921 moved Scenery (and Automap, which reads it) again: Act V's ruined houses stand in the snow, their yards'
  // dirt and floors left to the area's floor. HOR-1117 moved both once more: each scattered piece D2 opens for loot
  // carries its OperateFn and its OP mode (scenery.json's sheets' `opens`, on the set's own pages), the rest as it was.
  // HOR-2702 moved both again: a tile set or preset room an MPQ holds damaged is left out with a warning, and listed in
  // scenery.json's `skipped`, rather than stopping the extraction. A sound install extracts the same; players extract
  // the two once more, in seconds. HOR-4915 moved both again: each area's light, levels.txt's Intensity and colour
  // (scenery.json's `areaLights`); the sheets as they were. Players extract the two once more, in seconds.
  // HOR-4917 moved both again: lvlsub.txt's stamps (scenery.json's sets' `stamps`), the stamped sets' scatter down to
  // its objects, and the Cold Plains' and Dry Hills' sets of their own. HOR-4948 moved both again: the loop each object
  // plays as it stands (the sheets' `loop`, tools/scenery-sounds.ts OBJECT_LOOPS); the art as it was. HOR-4956 moved
  // both again: the preset rooms' objects and lights (their rooms' `objects` and `lights`), Act V's odd objects, the
  // Cairn Stones' room (`quest.room`). HOR-4957 moved both again: the containers' critters (`opens.critters`) and each
  // act's critters' walks (`critters`). HOR-4958 moved both again: each outdoor set's chests (`chests`). HOR-4959
  // moved both again: its well (`well`). HOR-7941 moved it again: a D2R install's objgroup.txt key and objects.txt
  // Parm7 read as 1.14's (groupKey, parm7Of), so its chests, wells and critters are there; a classic one's is as it was.
  // HOR-8286 moved it again: D2's blue Town Portal (objects.txt's TP, scenery.json's `blueportal` and its glow), the rest
  // as it was. Players extract it (and the Automap) once more, in seconds.
  Scenery: 'ff890680e6e19067',
  // HOR-2726 moved Automap alone: the camp's DS1 joins the preset rooms, its cels by "1 Town"'s rows, so its automap is
  // D2's town. Players extract it once more, in seconds.
  // HOR-4915, HOR-4916 and HOR-4917 moved it together, merged into batch/next: Scenery's area lights and stamps, Floor
  // tiles' water and one ground. HOR-4948 moved it with Scenery (the objects' loops); what it writes is as it was.
  // HOR-4950 moved it with Floor tiles (the tiles' material); what it writes is as it was.
  // HOR-4918 moved it with Floor tiles: the path shapes' cels. HOR-4956 to HOR-4959 moved it with Scenery. HOR-6176
  // moved it with Floor tiles (Matron's Den's floor); what it writes is as it was. HOR-6185 moved it with Floor tiles again.
  // HOR-7941 moved it with Scenery; what it writes is as it was. HOR-8286 likewise.
  Automap: 'dcd985c522e76441',
  'Title and menus': '7a910851107be4e4',
  // HOR-1128 added Town: the Rogue Encampment's map, its people, waypoint and stash (tools/extract-town.ts), which every
  // player extracts once. It moved no other part: the scenery helpers it borrows were only exported. HOR-1130 moved it
  // on the hub branch, before it shipped: the camp's people's voices (Gheed's, Kashya's, Akara's, Warriv's); HOR-1131
  // too: the waypoint's panel art. HOR-1295 moved it again: the camp's chickens and cows, their looks and their sounds
  // (its other art and town.json's other keys as they were), which players extract once more, the Town part alone.
  // HOR-2027 moved it once more: D2's "!" over a quest giver (overlay.txt npcalert), town.json's last key, the rest as
  // it was; the Town part alone is extracted again.
  // And HOR-2032: Tristram's own map beside the camp's (tools/extract-tristram.ts, tristram.json and
  // tristram/), town.json as it was; players extract the Town part once more. HOR-2716 moved it again: the
  // leaderboard's book (objects.txt's TowerTome), the last of town.json's sheets and its last key, and its window, D2's
  // ladder screen (town/ladder*.png, town.json's ladder); the Town part alone, once for both. HOR-3538 moved it once
  // more for Hardcore's camp: objects.txt's light on its objects and the Burial Grounds' headstones (town.json's
  // graves, after the book among its sheets), and the ground its graveyard clears (town.json's yard, its last key), the
  // rest as it was; players extract the Town part alone once more. HOR-4917 moved it with Scenery, whose helpers it
  // bundles (and presets.ts, whose rooms it cuts the camp with): what it writes is as it was. HOR-4948 moved it again
  // with Scenery's helpers (the objects' loops): what it writes is as it was. HOR-4956 and HOR-4959 likewise.
  Town: '01452fbb09497e24',
  // HOR-179 added Hirelings: the four mercenaries' looks, portraits, panel, sounds, hireling.txt and names
  // (tools/extract-hirelings.ts), which every player extracts once. It moved no other part: the monster, town and
  // interface helpers it borrows were only exported. On top of Cain's quests (HOR-1632) it bundles their Town helpers,
  // so its fingerprint is this one. HOR-3187 moved it: the summons' portraits beside his (pettype.txt's icons from
  // ui\HIREABLES, hirelings/pets/, hirelings.json's pets), the rest as it was; players extract the Hirelings part once
  // more, in seconds. HOR-4917 moved it with Town, whose helpers it bundles: what it writes is as it was. HOR-4948, HOR-4956 and HOR-4959 too.
  // HOR-7941 moved it: a D2R install's Nightmare and Hell rows and pettype.txt's idx put back to 1.14's (D2R_PINS,
  // petIdx), so its hirelings.json is a classic one's; a classic install's is as it was. Players extract it once more.
  Hirelings: 'd99520b7d4059296',
  // HOR-4916 added Weather: levels.txt's rain areas, D2's splashes and the rain's loop (tools/extract-weather.ts),
  // which every player extracts once, in seconds. It moved no other part.
  Weather: 'a08d6d2b95b65fd2',
  // HOR-4429 added Warlock: D2R's Warlock from a D2R install that has him (tools/extract-warlock.ts), his own files and
  // warlock.json, which every player extracts once (a classic install writes only `{ installed: false }`). It moved no
  // other part: it reads Heroes, Interface, Items and Missiles' manifests, and D2R's own files pass round the pinned
  // readers (Archives.raw, set by casc/node.ts and openD2RArchives, outside cascArchives). HOR-9458 moved it: the art of
  // his four skill uniques through Items' extractor (extract-items.ts itemArt), under warlock/items; and again with
  // Items, as item-stats.ts writes D2R's new stats in the repo's order on either install (one data hash for the classic pack).
  // Again on 16 Dec: a failure in his part writes `{ installed: false }` and leaves the seven classes' game standing
  // (extract-warlock.ts extractWarlock), where it failed the player's whole extraction. HOR-9488 moved it: warlock.json
  // says why he isn't installed (`reason`), for the game's diagnostics. Every player extracts his part once more, so a
  // Steam install, whose separator-dropped paths tools/casc/static.ts now finds (no part bundles it), gets him; a
  // Battle.net install's files are as they were, a classic one's warlock.json gains its reason.
  Warlock: '2cb81de1c5eae840',
};

test('the parts’ fingerprints are main’s from before HOR-820: nobody extracts again for it', { timeout: 60_000 }, () => {
  const { pins, fingerprints } = measure();
  for (const [path, pin] of Object.entries(pins)) {
    expect(existsSync(join(ROOT, path)), path).toBe(true);
    expect(existsSync(join(ROOT, 'tools', 'parts-pins', pin)), pin).toBe(true);
  }
  expect(fingerprints).toEqual(MAIN_BEFORE_HOR_820);
});

/**
 * A D2R player's own extraction from before HOR-7941 hashes otherwise than the hosted files (src/game/dataHash.ts), so
 * the server refuses its online starts till its tables are 1.14's. As the runewords' did (ownFiles/staleItems.ts,
 * HOR-7670), the page extracts them again on its own: the build's moved fingerprints make the stored Items, Scenery
 * (and Automap, which reads it) and Hirelings parts outdated (gate.ts storedState), and the setup reads those four
 * again from the folder, with no question where the browser kept it (refresh.ts refreshPlan), the rest kept.
 */
test('an extraction from before HOR-7941 has its Items, Scenery, Automap and Hirelings extracted again on their own, those alone', { timeout: 60_000 }, () => {
  const { fingerprints } = measure();
  const before = { ...MAIN_BEFORE_HOR_820, Items: 'f6d3e0095415df2d', Scenery: 'b1dbc4abade32808', Automap: '2f4f3dd0796135f0', Hirelings: 'a2c768510d96a06c' };
  const parts = Object.fromEntries(Object.entries(fingerprints).map(([name, fingerprint]) => [name, { fingerprint, manifests: [] }]));
  const check = checkData({ parts: before }, true, parts, () => true);
  const moved = ['Items', 'Scenery', 'Automap', 'Hirelings'];
  expect(check).toEqual({ state: 'outdated', outdated: moved });
  expect(canUpdateParts(check, parts)).toBe(true);
  expect(refreshPlan(check, true, 'granted')).toEqual({ action: 'refresh', how: 'silent', steps: moved });
});

// The floors and the automap are fingerprinted with the acts as pinned (PINNED_ACTS): a balance change to an act
// moves neither. One that moves an area (a phase's zone or its time) does change what they extract: copy the acts
// over their pins (tools/parts-pins/acts-*.ts.pin, monlvl.ts.pin), and the two parts move.
test('the pinned acts lay the areas out as the real ones do', { timeout: 60_000 }, () => {
  const { layout, realLayout } = measure();
  expect(layout).toBe(realLayout);
});

/**
 * The CASC reader and D2R's path map, pinned for HOR-916 (Steam's static storage, tools/casc/static.ts), and the
 * declarations that may differ from their pins: those that send a folder to the static storage, and the span's encoded
 * size it reads by. Anything else changed reaches what Battle.net's D2R extracts, which a pin would hide.
 *
 * And HOR-2063's: the index keeps every entry for a key and readEKey tries them in turn (parseIndex, openCasc), shmem's
 * index versions first. A storage that reads today reads the same bytes from the same first entry, so no part
 * extracts anything else; one that stopped at "data header doesn't match" reads on.
 *
 * And HOR-2600's: a build config whose TVFS root isn't in the indices gives way to .build.info's other rows and the
 * other build configs in Data/config, each root found by its EKey, by any other the encoding table gives its CKey
 * (parseEncoding keeps them), or in an older .idx (openCasc); a storage that opens neither says what the folder looks
 * like (openD2RCasc). A storage that opens today opens the same build config and root by the same EKey, so no part
 * extracts anything else; one that stopped at "TVFS directory isn't local" opens.
 */
const STATIC_STORAGE_PINS: { path: string; pin: string; changed: string[] }[] = [
  { path: 'tools/casc/storage.ts', pin: 'casc-storage.ts.pin', changed: ['vfsSpans', 'parseIndex', 'parseEncoding', 'openCasc'] },
  { path: 'tools/casc/archives.ts', pin: 'casc-archives.ts.pin', changed: ['openD2RArchives', 'openD2RCasc', 'isD2RFolder'] },
];

/**
 * A file's top-level declarations by name, as the code esbuild makes of them: no types, no comments, no imports or
 * exports (a bundle has none of them). esbuild starts each top-level statement at the line's start.
 */
function declarations(file: string): Map<string, string> {
  const { code } = transformSync(readFileSync(file, 'utf8'), { loader: 'ts', format: 'esm' });
  const out = new Map<string, string>();
  let name = '';
  for (const line of code.split('\n')) {
    if (/^[^\s})\]]/.test(line)) name = /^(?:export\s+)?(?:async\s+)?(?:function\*?|const|let|var|class)\s+([\w$]+)/.exec(line)?.[1] ?? `${/^(import|export \{)/.test(line) ? 'module' : 'statement'} ${out.size}`;
    if (name.startsWith('module')) continue;
    out.set(name, (out.get(name) ?? '') + line.replace(/^export /, '') + '\n');
  }
  return out;
}

test('the CASC reader is its pin but for the static storage: a change that reaches the extraction is copied over its pin', () => {
  for (const { path, pin, changed } of STATIC_STORAGE_PINS) {
    const now = declarations(join(ROOT, path));
    for (const [name, code] of declarations(join(ROOT, 'tools', 'parts-pins', pin))) {
      if (changed.includes(name)) continue;
      expect(now.get(name), `${path}: ${name} differs from tools/parts-pins/${pin}. Copy the file over its pin and put the fingerprints that move above.`).toBe(code);
    }
  }
});
