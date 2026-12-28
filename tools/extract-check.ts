// Whether an extraction holds what this build reads of it (HOR-2987): public/d2 is the owner's own and goes stale, and
// deploy/deploy.sh ships it as the site's hosted files, which the leaderboard service reads too. A ticket that adds to
// what an extractor writes adds its mark here, and the deploy refuses an extraction without it.
//   node tools/extract-check.ts [dir]      dir defaults to public/d2; exits 1 naming each part to extract again
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Each part a build needs that an older extraction lacks: its file, the mark it has, and the extractor that writes it. */
export const NEEDED: { file: string; area: string; what: string; has: (json: Record<string, unknown>) => boolean }[] = [
  { file: 'itemstats.json', area: 'items', what: "the set items' rows (HOR-174)", has: (json) => isRecord(json.setItems) && isRecord(json.sets) },
  // HOR-180: the runewords' rows and the runes' pictures (the Items part writes both).
  { file: 'itemstats.json', area: 'items', what: "the runewords' rows (HOR-180)", has: (json) => isRecord(json.runewords) && Object.keys(json.runewords).length > 0 && isRecord(json.runes) },
  // HOR-715: the quivers' pictures (D2's Arrows and Bolts), which the Items part writes as bases.
  { file: 'items.json', area: 'items', what: "the quivers' pictures (HOR-715)", has: (json) => isRecord(json.bases) && 'Arrows' in json.bases && 'Bolts' in json.bases },
  // HOR-4274: the bases' sockets, without which no runeword drops (a D2R extraction before it had every base at 0).
  { file: 'itemstats.json', area: 'items', what: "the bases' sockets (HOR-4274)", has: (json) => isRecord(json.bases) && Object.values(json.bases).some((base) => isRecord(base) && Array.isArray(base.sockets) && base.sockets.some((n) => n > 0)) },
  // HOR-4922: every runeword's own properties (an extraction that read none dropped them with their runes' lines alone),
  // and which bases have no durability, which D2 never makes ethereal (bows, crossbows, the Phase Blade).
  { file: 'itemstats.json', area: 'items', what: "the runewords' own properties (HOR-4922)", has: (json) => isRecord(json.runewords) && Object.values(json.runewords).every((row) => isRecord(row) && Array.isArray(row.props) && row.props.length > 0) },
  { file: 'itemstats.json', area: 'items', what: "the bases' durability (HOR-4922)", has: (json) => isRecord(json.bases) && Object.values(json.bases).some((base) => isRecord(base) && base.noDurability === true) },
  // HOR-5632: which uniques, set items and runewords are indestructible (properties.txt's indestruct sets no stat).
  { file: 'itemstats.json', area: 'items', what: 'the indestructible items (HOR-5632)', has: (json) => isRecord(json.uniques) && Object.values(json.uniques).some((row) => isRecord(row) && row.indestructible === true) },
  // HOR-5125: add func 0's always-on bonuses (Trang-Oul's Claws' +25% to Poison Skill Damage), which the service holds
  // a set item's stats to.
  { file: 'itemstats.json', area: 'items', what: "the set items' always-on bonuses (HOR-5125)", has: (json) => isRecord(json.setItems) && Object.values(json.setItems).some((row) => isRecord(row) && Array.isArray(row.alwaysOn) && row.alwaysOn.length > 0) },
  // HOR-5878: the class bases' StaffMods (itemtypes.txt) and their classes' skills, without which none rolls.
  { file: 'itemstats.json', area: 'items', what: "the class bases' StaffMods (HOR-5878)", has: (json) => isRecord(json.staffMods) && isRecord(json.classSkills) && Object.keys(json.classSkills).length > 0 },
  { file: 'items.json', area: 'items', what: "the runes' pictures (HOR-180)", has: (json) => isRecord(json.runes) && isRecord(json.runes.Jah) },
  { file: 'missiles.json', area: 'missiles', what: "the Druid's vine pods (HOR-2965)", has: (json) => isRecord(json['vine beast neutral']) },
  // HOR-1367: the charms' pictures, and the service's row for Gheed's Fortune (the extraction that writes one writes both).
  // HOR-1650: every monster look's timings, which the simulation times blows by (src/game/timings.ts).
  { file: 'timings.json', area: 'units', what: "the monsters' timings (HOR-1650)", has: (json) => json.version === 1 && isRecord(json.looks) && Object.keys(json.looks).length > 0 },
  { file: 'items.json', area: 'items', what: "the charms' pictures (HOR-1367)", has: (json) => isRecord(json.bases) && isRecord(json.bases['Grand Charm']) && isRecord(json.uniques) && isRecord(json.uniques["Gheed's Fortune"]) },
  // HOR-6135: the ubers' two charms, their pictures and their rows, and the Standard of Heroes' picture.
  { file: 'itemstats.json', area: 'items', what: "the Hellfire Torch's and Annihilus's rows (HOR-6135)", has: (json) => isRecord(json.uniques) && isRecord(json.uniques['Hellfire Torch']) && isRecord(json.uniques.Annihilus) },
  { file: 'items.json', area: 'items', what: "the ubers' charms and the Standard of Heroes (HOR-6135)", has: (json) => isRecord(json.uniques) && isRecord(json.uniques['Hellfire Torch']) && isRecord(json.uniques.Annihilus) && isRecord(json.quest) && isRecord(json.quest.standardOfHeroes) },
  // HOR-8111: Tools of the Trade's two essences' pictures (charm-codes.ts FORGE_BASES), and the Druid's Volcano lava its
  // River of Flame's pools are drawn from (craftRun.ts POOL_ART): an extraction from before them showed the essences as a
  // count with no picture (HOR-8682's review).
  { file: 'items.json', area: 'items', what: "Tools of the Trade's essences (HOR-8111)", has: (json) => isRecord(json.bases) && isRecord(json.bases['Charged Essence of Hatred']) && isRecord(json.bases['Festering Essence of Destruction']) },
  { file: 'missiles.json', area: 'missiles', what: "the River of Flame's lava (HOR-8682)", has: (json) => isRecord(json['volcano small fire']) },
  // HOR-6157: the Pandemonium Event's keys and organs.
  { file: 'items.json', area: 'items', what: 'the keys and organs (HOR-6157)', has: (json) => isRecord(json.quest) && isRecord(json.quest.keyOfTerror) && isRecord(json.quest.baalsEye) },
  // HOR-406: the Diablo Clone (his catalog row, Diablo's look) and his Armageddon's rock and blast.
  { file: 'monster-catalog.json', area: 'monsters', what: 'the Diablo Clone (HOR-406)', has: (json) => isRecord(json.monsters) && isRecord(json.monsters.diabloclone) },
  { file: 'monster-missiles.json', area: 'missiles', what: "the Diablo Clone's Armageddon (HOR-406)", has: (json) => isRecord(json.diablogeddonrock) && isRecord(json.diablogeddonexplosion) },
  // HOR-6176: the Pandemonium levels' three ubers, and Matron's Den's crypt floor.
  { file: 'monster-catalog.json', area: 'monsters', what: 'the Pandemonium ubers (HOR-6176)', has: (json) => isRecord(json.monsters) && isRecord(json.monsters.uberandariel) && isRecord(json.monsters.uberduriel) && isRecord(json.monsters.uberizual) },
  { file: 'tiles.json', area: 'tiles', what: "Matron's Den's floor (HOR-6176)", has: (json) => isRecord(json.areas) && isRecord(json.areas['matrons-den']) },
  // HOR-6185: Uber Tristram's three Prime Evils and what they raise.
  { file: 'monster-catalog.json', area: 'monsters', what: "Uber Tristram's Prime Evils (HOR-6185)", has: (json) => isRecord(json.monsters) && ['ubermephisto', 'uberdiablo', 'uberbaal', 'demonhole', 'skmage_pois7', 'vampire9'].every((id) => isRecord((json.monsters as Record<string, unknown>)[id])) },
  // HOR-3194: Tyrael after Baal and his wings, the Shattered Light's.
  { file: 'npcs.json', area: 'units', what: "Tyrael and his wings (HOR-3194)", has: (json) => isRecord(json.tyrael3) && isRecord(json.tyrael3.NU) && isRecord(json.tyrael3.wings) },
  // HOR-3187: the summons' portraits beside the mercenary's, pettype.txt's (the Hirelings part).
  { file: 'hirelings.json', area: 'hirelings', what: "the summons' portraits (HOR-3187)", has: (json) => isRecord(json.pets) && Object.keys(json.pets).length > 0 },
  // HOR-3437: the Druid's two-handed thrust layers, so a spear is drawn in his hands.
  { file: 'gear/druid.json', area: 'gear', what: "the Druid's spear (HOR-3437)", has: (json) => isRecord(json.anims) && isRecord(json.anims['2HT-NU']) },
  // HOR-2249: the Barbarian's one-handed thrust layers, so a javelin or a throwing knife is drawn in his hand.
  { file: 'gear/barbarian.json', area: 'gear', what: "the Barbarian's javelin (HOR-2249)", has: (json) => isRecord(json.anims) && isRecord(json.anims['1HT-NU']) },
  // HOR-6470: every class's layers for every weapon class (extract-gear.ts HELD), so the Necromancer's bow is drawn in his hands.
  { file: 'gear/necromancer.json', area: 'gear', what: "the Necromancer's bow (HOR-6470)", has: (json) => isRecord(json.anims) && isRecord(json.anims['BOW-NU']) },
  { file: 'automap.json', area: 'automap', what: "the camp's town automap (HOR-2726)", has: (json) => isRecord(json.rooms) && isRecord(json.rooms['Act1/Town/TownE1.ds1']) },
  // HOR-3538: the Dark Wanderer, the camp's switch into Hardcore: without him no one reaches it.
  { file: 'npcs.json', area: 'units', what: 'the Dark Wanderer (HOR-3538)', has: (json) => isRecord(json.darkwanderer) && isRecord(json.darkwanderer.NU) },
  // HOR-3538: Hardcore's gravestones, and the yard its graveyard clears (the Town part).
  { file: 'town.json', area: 'town', what: "Hardcore's graveyard (HOR-3538)", has: (json) => Array.isArray(json.graves) && json.graves.length > 0 && isRecord(json.yard) },
  // HOR-3832: the life globe's poisoned green (the Interface part); without it the game tints the red one.
  { file: 'ui.json', area: 'ui', what: "the life globe's poisoned green (HOR-3832)", has: (json) => typeof json.lifePoison === 'string' },
  // HOR-3298: Akara's potions' pictures (the Interface part); without them the game tints the potion's.
  { file: 'ui.json', area: 'ui', what: "Akara's potions' pictures (HOR-3298)", has: (json) => isRecord(json.itemIcons) && typeof json.itemIcons.antidote === 'string' && typeof json.itemIcons.thawing === 'string' },
  // HOR-4876: monstats2's knockback class, which gear's Knockback rolls by (the Monsters part); without it the game rolls by SizeX.
  { file: 'monster-catalog.json', area: 'monsters', what: "the monsters' knockback class (HOR-4876)", has: (json) => isRecord(json.monsters) && Object.values(json.monsters).some((m) => isRecord(m) && typeof m.knock === 'string') },
  // HOR-4915: monstats2's light (the Monsters part) and levels.txt's per area (the Scenery part); without them no monster
  // lights the floor but the uniques, in white, and each act keeps one light throughout.
  { file: 'monster-catalog.json', area: 'monsters', what: "the monsters' light (HOR-4915)", has: (json) => isRecord(json.monsters) && Object.values(json.monsters).some((m) => isRecord(m) && isRecord(m.light)) },
  { file: 'scenery.json', area: 'scenery', what: "each area's light (HOR-4915)", has: (json) => Array.isArray(json.areaLights) && json.areaLights.some(isRecord) },
  // HOR-4916: D2's weather, the Weather part; without it nothing falls.
  { file: 'weather.json', area: 'weather', what: "D2's rain and snow (HOR-4916)", has: (json) => Array.isArray(json.levels) && json.levels.length > 0 },
  // HOR-4429: the Warlock part's manifest, there for every install: a classic one's says he isn't in it; a D2R one's
  // that has him holds his rows of every manifest he adds to.
  {
    file: 'warlock.json',
    area: 'warlock',
    what: "D2R's Warlock, or that the install hasn't him (HOR-4429)",
    has: (json) => json.installed === false || (json.installed === true && ['classes', 'ui', 'missiles', 'items', 'itemstats'].every((name) => typeof (json.rows as Record<string, unknown> | undefined)?.[name] === 'object')),
  },
  // HOR-4917: lvlsub.txt's stamps (the Scenery part), and the stamped wilds' one ground (the Floor tiles part).
  { file: 'scenery.json', area: 'scenery', what: "the wilds' stamps (HOR-4917)", has: (json) => isRecord(json.sets) && isRecord(json.sets.wood) && isRecord(json.sets.wood.stamps) },
  // (Its one slot with a share of the ground: Act I's dirt-edge shapes have none.)
  { file: 'tiles.json', area: 'tiles', what: "the wilds' one ground (HOR-4917)", has: (json) => isRecord(json.areas) && isRecord(json.areas['dark-wood']) && Array.isArray(json.areas['dark-wood'].slots) && json.areas['dark-wood'].slots.filter((s) => isRecord(s) && s.share !== 0).length === 1 },
  // HOR-4918: Act I's dirt-edge shapes (the Floor tiles part); without them the wilds lay no paths.
  { file: 'tiles.json', area: 'tiles', what: "Act I's dirt paths (HOR-4918)", has: (json) => isRecord(json.areas) && isRecord(json.areas['dark-wood']) && isRecord(json.areas['dark-wood'].paths) },
  // HOR-8286: D2's blue Town Portal, the endgame's way home (the Scenery part); without it the game turns the red one blue.
  { file: 'scenery.json', area: 'scenery', what: "the blue Town Portal (HOR-8286)", has: (json) => isRecord(json.missiles) && isRecord(json.missiles.blueportal) && isRecord(json.missiles['blueportal.glow']) },
];

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** What `dir`'s extraction lacks, a line each, with the command that writes it again; empty when it's whole. */
export function staleParts(dir: string): string[] {
  const out: string[] = [];
  for (const need of NEEDED) {
    let json: unknown;
    try {
      json = JSON.parse(readFileSync(join(dir, need.file), 'utf8'));
    } catch {
      json = null;
    }
    if (isRecord(json) && need.has(json)) continue;
    out.push(`${need.file} lacks ${need.what}: node tools/extract-one.ts ${need.area} "<Diablo II folder>"`);
  }
  return out;
}

if (import.meta.main) {
  const dir = process.argv[2] ?? join(import.meta.dirname, '..', 'public', 'd2');
  const stale = staleParts(dir);
  for (const line of stale) console.error(`${dir}: ${line}`);
  process.exit(stale.length ? 1 : 0);
}
