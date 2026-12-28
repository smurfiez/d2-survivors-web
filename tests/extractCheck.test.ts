// A deploy refuses an extraction older than what the build reads (HOR-2987, tools/extract-check.ts): itemstats.json
// without the set items, which the game drops stat-less and the leaderboard service can't check, missiles.json
// without the Druid's vine pods, items.json without the charms' pictures (HOR-1367), npcs.json without Tyrael and his
// wings (HOR-3194), hirelings.json without the summons' portraits (HOR-3187), the Druid's gear without his spear's
// layers (HOR-3437), the Barbarian's without his javelin's (HOR-2249), automap.json without the camp's town (HOR-2726),
// npcs.json without the Dark Wanderer or town.json without Hardcore's graveyard (HOR-3538), ui.json without the
// life globe's poisoned green (HOR-3832) or Akara's potions' pictures (HOR-3298), itemstats.json without the runewords or
// items.json without the runes' pictures (HOR-180), itemstats.json whose bases take no socket (HOR-4274), whose
// runewords lack their own properties or whose bases lack their durability (HOR-4922), without the indestructible
// items (HOR-5632) or the set items' always-on bonuses (HOR-5125), monster-catalog.json without
// the monsters' knockback class (HOR-4876), monster-catalog.json without the monsters' light or scenery.json without
// each area's (HOR-4915), scenery.json without the wilds' stamps and tiles.json without their one ground (HOR-4917),
// tiles.json without Act I's dirt paths (HOR-4918), scenery.json without the blue Town Portal (HOR-8286), or no timings.json, the monsters' timings the simulation times blows by
// (HOR-1650).
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { staleParts } from '../tools/extract-check.ts';

test("an extraction without the set items, the monsters' timings, the runewords, the vine pods, the charms, the ubers' charms, Tools of the Trade's essences, the River of Flame's lava, the keys and organs, the Diablo Clone, Tyrael, the summon portraits, the Druid's spear, the Barbarian's javelin, the camp's automap, the Dark Wanderer, Hardcore's graveyard, the poisoned life globe, Akara's potions, the bases' sockets, the runewords' own properties, the bases' durability, the indestructible items, the always-on set bonuses, the class bases' StaffMods, the monsters' knockback class or light, each area's light, the weather, the wilds' stamps and one ground, Act I's paths, the blue Town Portal or the Warlock part's manifest is stale, naming what to extract again", () => {
  const dir = mkdtempSync(join(tmpdir(), 'd2s-extract-'));
  try {
    const write = (file: string, json: object) => writeFileSync(join(dir, file), JSON.stringify(json));
    expect(staleParts(dir)).toEqual([
      `itemstats.json lacks the set items' rows (HOR-174): node tools/extract-one.ts items "<Diablo II folder>"`,
      `itemstats.json lacks the runewords' rows (HOR-180): node tools/extract-one.ts items "<Diablo II folder>"`,
      `items.json lacks the quivers' pictures (HOR-715): node tools/extract-one.ts items "<Diablo II folder>"`,
      `itemstats.json lacks the bases' sockets (HOR-4274): node tools/extract-one.ts items "<Diablo II folder>"`,
      `itemstats.json lacks the runewords' own properties (HOR-4922): node tools/extract-one.ts items "<Diablo II folder>"`,
      `itemstats.json lacks the bases' durability (HOR-4922): node tools/extract-one.ts items "<Diablo II folder>"`,
      `itemstats.json lacks the indestructible items (HOR-5632): node tools/extract-one.ts items "<Diablo II folder>"`,
      `itemstats.json lacks the set items' always-on bonuses (HOR-5125): node tools/extract-one.ts items "<Diablo II folder>"`,
      `itemstats.json lacks the class bases' StaffMods (HOR-5878): node tools/extract-one.ts items "<Diablo II folder>"`,
      `items.json lacks the runes' pictures (HOR-180): node tools/extract-one.ts items "<Diablo II folder>"`,
      `missiles.json lacks the Druid's vine pods (HOR-2965): node tools/extract-one.ts missiles "<Diablo II folder>"`,
      `timings.json lacks the monsters' timings (HOR-1650): node tools/extract-one.ts units "<Diablo II folder>"`,
      `items.json lacks the charms' pictures (HOR-1367): node tools/extract-one.ts items "<Diablo II folder>"`,
      `itemstats.json lacks the Hellfire Torch's and Annihilus's rows (HOR-6135): node tools/extract-one.ts items "<Diablo II folder>"`,
      `items.json lacks the ubers' charms and the Standard of Heroes (HOR-6135): node tools/extract-one.ts items "<Diablo II folder>"`,
      `items.json lacks Tools of the Trade's essences (HOR-8111): node tools/extract-one.ts items "<Diablo II folder>"`,
      `missiles.json lacks the River of Flame's lava (HOR-8682): node tools/extract-one.ts missiles "<Diablo II folder>"`,
      `items.json lacks the keys and organs (HOR-6157): node tools/extract-one.ts items "<Diablo II folder>"`,
      `monster-catalog.json lacks the Diablo Clone (HOR-406): node tools/extract-one.ts monsters "<Diablo II folder>"`,
      `monster-missiles.json lacks the Diablo Clone's Armageddon (HOR-406): node tools/extract-one.ts missiles "<Diablo II folder>"`,
      `monster-catalog.json lacks the Pandemonium ubers (HOR-6176): node tools/extract-one.ts monsters "<Diablo II folder>"`,
      `tiles.json lacks Matron's Den's floor (HOR-6176): node tools/extract-one.ts tiles "<Diablo II folder>"`,
      `monster-catalog.json lacks Uber Tristram's Prime Evils (HOR-6185): node tools/extract-one.ts monsters "<Diablo II folder>"`,
      `npcs.json lacks Tyrael and his wings (HOR-3194): node tools/extract-one.ts units "<Diablo II folder>"`,
      `hirelings.json lacks the summons' portraits (HOR-3187): node tools/extract-one.ts hirelings "<Diablo II folder>"`,
      `gear/druid.json lacks the Druid's spear (HOR-3437): node tools/extract-one.ts gear "<Diablo II folder>"`,
      `gear/barbarian.json lacks the Barbarian's javelin (HOR-2249): node tools/extract-one.ts gear "<Diablo II folder>"`,
      `gear/necromancer.json lacks the Necromancer's bow (HOR-6470): node tools/extract-one.ts gear "<Diablo II folder>"`,
      `automap.json lacks the camp's town automap (HOR-2726): node tools/extract-one.ts automap "<Diablo II folder>"`,
      `npcs.json lacks the Dark Wanderer (HOR-3538): node tools/extract-one.ts units "<Diablo II folder>"`,
      `town.json lacks Hardcore's graveyard (HOR-3538): node tools/extract-one.ts town "<Diablo II folder>"`,
      `ui.json lacks the life globe's poisoned green (HOR-3832): node tools/extract-one.ts ui "<Diablo II folder>"`,
      `ui.json lacks Akara's potions' pictures (HOR-3298): node tools/extract-one.ts ui "<Diablo II folder>"`,
      `monster-catalog.json lacks the monsters' knockback class (HOR-4876): node tools/extract-one.ts monsters "<Diablo II folder>"`,
      `monster-catalog.json lacks the monsters' light (HOR-4915): node tools/extract-one.ts monsters "<Diablo II folder>"`,
      `scenery.json lacks each area's light (HOR-4915): node tools/extract-one.ts scenery "<Diablo II folder>"`,
      `weather.json lacks D2's rain and snow (HOR-4916): node tools/extract-one.ts weather "<Diablo II folder>"`,
      `warlock.json lacks D2R's Warlock, or that the install hasn't him (HOR-4429): node tools/extract-one.ts warlock "<Diablo II folder>"`,
      `scenery.json lacks the wilds' stamps (HOR-4917): node tools/extract-one.ts scenery "<Diablo II folder>"`,
      `tiles.json lacks the wilds' one ground (HOR-4917): node tools/extract-one.ts tiles "<Diablo II folder>"`,
      `tiles.json lacks Act I's dirt paths (HOR-4918): node tools/extract-one.ts tiles "<Diablo II folder>"`,
      `scenery.json lacks the blue Town Portal (HOR-8286): node tools/extract-one.ts scenery "<Diablo II folder>"`,
    ]);
    mkdirSync(join(dir, 'gear'), { recursive: true });
    write('itemstats.json', { uniques: {}, stats: {} });
    write('missiles.json', { firebolt: {} });
    write('items.json', { bases: { Ring: {}, Arrows: {}, Bolts: {} }, uniques: {} });
    write('npcs.json', { cain2: { NU: {} } });
    write('hirelings.json', { types: {} });
    write('gear/druid.json', { anims: { 'STF-NU': {} } });
    write('gear/barbarian.json', { anims: { 'STF-NU': {}, '2HT-NU': {} } });
    write('automap.json', { rooms: { 'Act1/Tristram/Tri_Town4.ds1': {} } });
    write('town.json', { graves: [3, 4] });
    write('ui.json', { life: 'ui/life.png', lifePoison: null });
    write('monster-catalog.json', { acts: [], monsters: { fallen1: { size: 2 } } });
    write('scenery.json', { acts: {}, sets: { wood: { kinds: [] } } });
    write('tiles.json', { areas: { 'dark-wood': { slots: [{ share: 0.45 }, { share: 0.3 }, { share: 0.25 }] } } });
    write('weather.json', { levels: [] });
    write('timings.json', { version: 1, looks: {} });
    expect(staleParts(dir)).toHaveLength(41);
    // HOR-4274: rows of runewords, but bases that take no socket (a D2R extraction's before it): still stale.
    // HOR-6135: the ubers' two charms' rows beside it.
    const EDGE = { 'Ethereal Edge': { level: 74, props: [], indestructible: true }, 'Hellfire Torch': { level: 75, props: [] }, Annihilus: { level: 70, props: [] } };
    const CLAWS = { "Trang-Oul's Claws": { level: 45, props: [], alwaysOn: [{ stats: [{ stat: 'passive_pois_mastery', func: 1 }], min: 25, max: 25 }] } };
    const spirit = { props: [{ stats: [{ stat: 'item_allskills', func: 1 }], min: 2, max: 2 }] };
    // HOR-5878: a Primal Helm's StaffMods and its class's first skill.
    const STAFF = { staffMods: { phlm: 'bar' }, classSkills: { bar: [{ id: 126, itype: 'mele' }] } };
    write('itemstats.json', { uniques: EDGE, stats: {}, ...STAFF, setItems: CLAWS, sets: {}, runewords: { Spirit: spirit }, runes: {}, bases: { Shako: { sockets: [0, 0, 0] }, 'Ward Bow': { noDurability: true } } });
    expect(staleParts(dir).filter((line) => line.startsWith('itemstats.json'))).toEqual([
      `itemstats.json lacks the bases' sockets (HOR-4274): node tools/extract-one.ts items "<Diablo II folder>"`,
    ]);
    // HOR-4922: a runeword whose row read no properties of its own, or bases without their durability: still stale.
    write('itemstats.json', { uniques: EDGE, stats: {}, ...STAFF, setItems: CLAWS, sets: {}, runewords: { Spirit: spirit, Bone: { props: [] } }, runes: {}, bases: { Shako: { sockets: [2, 2, 2] } } });
    expect(staleParts(dir).filter((line) => line.startsWith('itemstats.json'))).toEqual([
      `itemstats.json lacks the runewords' own properties (HOR-4922): node tools/extract-one.ts items "<Diablo II folder>"`,
      `itemstats.json lacks the bases' durability (HOR-4922): node tools/extract-one.ts items "<Diablo II folder>"`,
    ]);
    write('itemstats.json', { uniques: EDGE, stats: {}, ...STAFF, setItems: CLAWS, sets: {}, runewords: { Spirit: spirit }, runes: {}, bases: { Shako: { sockets: [2, 2, 2] }, 'Ward Bow': { noDurability: true } } });
    write('missiles.json', { firebolt: {}, 'vine beast neutral': {}, 'volcano small fire': {} });
    write('items.json', { bases: { 'Grand Charm': {}, Arrows: {}, Bolts: {}, 'Charged Essence of Hatred': {}, 'Festering Essence of Destruction': {} }, uniques: { "Gheed's Fortune": {}, 'Hellfire Torch': {}, Annihilus: {} }, quest: { standardOfHeroes: {}, keyOfTerror: {}, baalsEye: {} }, runes: { Jah: {} } });
    write('npcs.json', { cain2: { NU: {} }, tyrael3: { NU: {}, wings: {} }, darkwanderer: { NU: {} } });
    write('town.json', { graves: [3, 4], yard: { cells: [], open: [] } });
    write('hirelings.json', { types: {}, pets: { skeleton: {} } });
    write('gear/druid.json', { anims: { 'STF-NU': {}, '2HT-NU': {} } });
    write('gear/barbarian.json', { anims: { 'STF-NU': {}, '2HT-NU': {}, '1HT-NU': {} } });
    write('gear/necromancer.json', { anims: { 'BOW-NU': {} } });
    write('automap.json', { rooms: { 'Act1/Tristram/Tri_Town4.ds1': {}, 'Act1/Town/TownE1.ds1': {} } });
    write('ui.json', { life: 'ui/life.png', lifePoison: 'ui/life-poison.png', itemIcons: { antidote: 'ui/antidote.png', thawing: 'ui/thawing.png' } });
    write('monster-catalog.json', { acts: [], monsters: { fallen1: { size: 2, knock: 'small' }, fallenshaman1: { size: 2, light: { radius: 5, color: 0xe6a8ff } }, diabloclone: {}, uberandariel: {}, uberduriel: {}, uberizual: {}, ubermephisto: {}, uberdiablo: {}, uberbaal: {}, demonhole: {}, skmage_pois7: {}, vampire9: {} } });
    write('monster-missiles.json', { diablogeddonrock: {}, diablogeddonexplosion: {} });
    write('scenery.json', { acts: {}, sets: { wood: { kinds: [], stamps: { lane: true, rows: [] } } }, areaLights: [{ catacombs: { intensity: 0, red: 255, green: 255, blue: 255 } }], missiles: { blueportal: {}, 'blueportal.glow': {} } });
    write('tiles.json', { areas: { 'dark-wood': { slots: [{ share: 1 }, { share: 0 }], paths: { 1: 1 } }, 'matrons-den': {} } });
    write('weather.json', { levels: [{ 'blood moor': { id: 2 } }] });
    write('warlock.json', { installed: false });
    write('timings.json', { version: 1, looks: { fallen1: { A1: { framesPerDirection: 12, fps: 25 } } } });
    expect(staleParts(dir)).toEqual([]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('deploy.sh runs it before a live deploy builds anything', () => {
  const script = readFileSync('deploy/deploy.sh', 'utf8');
  expect(script).toMatch(/node tools\/extract-check\.ts public\/d2/);
  expect(script.indexOf('extract-check')).toBeLessThan(script.indexOf('tools/changelog.ts release'));
});

// HOR-4429: a classic extraction passes extract-check (it writes the Warlock as not installed), but a release made from
// one puts no D2R sim pack, and the live server's tables (online/tables.ts) went up with no release at all.
test("deploy.sh refuses a live release without the Warlock, and puts the server's tables with the sim packs", () => {
  const script = readFileSync('deploy/deploy.sh', 'utf8');
  expect(script).toMatch(/public\/d2\/warlock\.json.*installed === true/);
  expect(script.indexOf('warlock.json","utf8")).installed')).toBeLessThan(script.indexOf('tools/changelog.ts release'));
  const put = script.indexOf('node tools/replay/bundle.ts put live');
  expect(script.indexOf('node online/tables.ts live')).toBeGreaterThan(put);
  expect(script.indexOf('node online/tables.ts live')).toBeLessThan(script.indexOf("keep=(--filter='protect download/')"));
});

// The live release's own path (HOR-4429): gate 0 refuses before anything on live changes, gate 6 (downloads.sh) puts
// the tables beside the sim packs.
test('the live release checks his extraction at gate 0 and puts the tables at gate 6', () => {
  const release = readFileSync('deploy/live-release.sh', 'utf8');
  expect(release.indexOf('warlock.json","utf8")).installed')).toBeGreaterThan(release.indexOf('gate 0 '));
  expect(release.indexOf('warlock.json","utf8")).installed')).toBeLessThan(release.indexOf('gate 1 '));
  const downloads = readFileSync('deploy/downloads.sh', 'utf8');
  const put = downloads.indexOf('node tools/replay/bundle.ts put live');
  expect(downloads.indexOf('node online/tables.ts live')).toBeGreaterThan(put);
  expect(downloads.indexOf('node online/tables.ts live')).toBeLessThan(downloads.indexOf('step "7.'));
});
