// HOR-351: D2's uniques on HOR-259's bases (Buriza-Do Kyanon, Wizardspike, Arkaine's Valor, Shadow Dancer and the rest),
// each with its uniqueitems.txt lvl, its D2 properties and its own art, dropping by item level as the others do.
import { existsSync, readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { isOwnUnique } from '../src/game/ownUniques.ts';
import { D2R_SHARED_UNIQUES } from '../src/game/d2rItems.ts';
import { classSkillStat, treeStat } from '../src/game/classes/trees.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import { useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { baseList, describeItem, makeUnique, readItem, rollItem, uniqueList, type Item } from '../src/game/items.ts';
import { CHARM_BASES, CHARM_UNIQUES, UBER_CHARMS } from '../tools/charm-codes.ts';
import { BASES as GEAR_CODES, UNIQUES as GEAR_UNIQUES } from '../tools/item-codes.ts';

/** What the extractor draws: the gear's bases and uniques and the charms' (HOR-1367). */
const EXTRACTED: Record<string, string> = { ...GEAR_CODES, ...CHARM_BASES };
const EXTRACTED_UNIQUES: Record<string, [index: string, base: string]> = { ...GEAR_UNIQUES, ...CHARM_UNIQUES, ...UBER_CHARMS };
import { ITEM_STATS } from './fixtures.ts';
import { seedRandom } from './random.ts';
import { fileURLToPath } from 'node:url';

// uniqueitems.txt's enabled rows on HOR-259's bases: the game's (D2 1.14 string table) name, the row's index where it
// reads otherwise, the base and lvl.
const ADDED: [name: string, base: string, lvl: number, index?: string][] = [
  ['Twitchthroe', 'Studded Leather', 22],
  ['Iceblink', 'Splint Mail', 30],
  ['Rockfleece', 'Field Plate', 38],
  ['Iron Pelt', 'Trellised Armor', 41, 'Ironpelt'],
  ["Skullder's Ire", 'Russet Armor', 50],
  ['Toothrow', 'Sharktooth Armor', 56],
  ['Leviathan', 'Kraken Shell', 73],
  ["Arkaine's Valor", 'Balrog Skin', 85],
  ["The Gladiator's Bane", 'Wire Fleece', 85],
  ['Howltusk', 'Great Helm', 34],
  ['Undead Crown', 'Crown', 39],
  ['Valkyrie Wing', 'Winged Helm', 52, 'Valkiry Wing'],
  ['Crown of Thieves', 'Grand Crown', 57],
  ["Nightwing's Veil", 'Spired Helm', 75],
  ['Veil of Steel', 'Spired Helm', 77],
  ['Crown of Ages', 'Corona', 86],
  ['Bverrit Keep', 'Tower Shield', 26],
  ['The Ward', 'Gothic Shield', 35],
  ["Gerke's Sanctuary", 'Pavise', 52, "Kerke's Sanctuary"],
  ["Radament's Sphere", 'Ancient Shield', 58, "Radimant's Sphere"],
  ['Spirit Ward', 'Ward', 76],
  ["Medusa's Gaze", 'Aegis', 84],
  ['Frostburn', 'Gauntlets', 39],
  ['Hellmouth', 'War Gauntlets', 55],
  ['Steelrend', 'Ogre Gauntlets', 78],
  ['Snakecord', 'Light Belt', 16],
  ['Nightsmoke', 'Belt', 27],
  ['Bladebuckle', 'Plated Belt', 39],
  ['Razortail', 'Sharkskin Belt', 39],
  ["Gloom's Trap", 'Mesh Belt', 45, 'Gloomstrap'],
  ["Thundergod's Vigor", 'War Belt', 55, "Thudergod's Vigor"],
  ["Nosferatu's Coil", 'Vampirefang Belt', 68],
  ["Verdungo's Hearty Cord", 'Mithril Coil', 71, "Verdugo's Hearty Cord"],
  ['Tearhaunch', 'Greaves', 39],
  ['Gore Rider', 'War Boots', 55, 'Gorerider'],
  ['Shadow Dancer', 'Myrmidon Greaves', 79, 'Shadowdancer'],
  ['Leadcrow', 'Light Crossbow', 12],
  ['Hellcast', 'Heavy Crossbow', 36],
  ['Langer Briser', 'Arbalest', 40],
  ['Buriza-Do Kyanon', 'Ballista', 59],
  ['Hellrack', 'Colossus Crossbow', 84],
  ['The Dragon Chang', 'Spear', 11],
  ['The Tannr Gorerod', 'Pike', 36],
  ['The Impaler', 'War Spear', 39],
  ['Spire of Honor', 'Lance', 47],
  ['Steel Pillar', 'War Pike', 77, 'Steelpillar'],
  ["Arioc's Needle", 'Hyperion Spear', 85],
  ["Gargoyle's Bite", 'Winged Harpoon', 78],
  ["Dimoak's Hew", 'Bardiche', 11, 'Dimoaks Hew'],
  ['Woestave', 'Halberd', 38],
  ['The Meat Scraper', 'Lochaber Axe', 49],
  ['Husoldal Evo', 'Bec-de-Corbin', 52],
  ['Bonehew', 'Ogre Axe', 72],
  ['Gull', 'Dagger', 6],
  ['Spectral Shard', 'Blade', 34, 'Irices Shard'],
  ['Spineripper', 'Poignard', 40],
  ['Stormspike', 'Stiletto', 49],
  ['Deathbit', 'Battle Dart', 52],
  ['Wizardspike', 'Bone Knife', 69],
  ['Ghostflame', 'Legend Spike', 70],
];
// HOR-259's bases uniqueitems.txt has no unique on.
const NONE = ['Pellet Bow', 'Throwing Spear', 'Harpoon', 'Throwing Knife', 'Flying Knife', 'Great Poleaxe', 'Colossus Girdle'];
const HOR259 = 'lxb hxb 8lx 8hx 6lx 6hx spr pik 9sr 9p9 7sr 7p7 tsp 9ts 7ts tkf dgr bld 9dg 9tk 9bl 7dg 7tk 7bl bar hal 9b7 9h9 7o7 7h7 stu spl fld xtu xpl xld utu upl uld ghm crn xhm xrn uhm urn tow gts xow xts uow uts hgl xhg uhg vbl mbl hbl zvb zmb zhb uvc umc uhc hbt xhb uhb'.split(' ');

const BASES = new Map(baseList().map((b) => [b.name, b]));
const NAMES = new Set(ADDED.map(([name]) => name));

describe('the uniques on HOR-259’s bases', () => {
  test('all 60 are in, each on its D2 base at its uniqueitems.txt lvl', () => {
    const list = new Map(uniqueList().map((u) => [u.name, u]));
    expect(ADDED).toHaveLength(60);
    for (const [name, base, lvl] of ADDED) {
      expect(list.get(name), name).toMatchObject({ name, base, lvl });
      expect(HOR259, name).toContain(BASES.get(base)!.code);
    }
    // Every HOR-259 base with a unique in uniqueitems.txt has it; the others have none.
    const withUnique = new Set(ADDED.map(([, base]) => base));
    for (const code of HOR259) {
      const base = [...BASES.values()].find((b) => b.code === code)!;
      expect(withUnique.has(base.name) || NONE.includes(base.name), base.name).toBe(true);
    }
    for (const base of NONE) expect([...list.values()].some((u) => u.base === base), base).toBe(false);
  });

  test("each is the extractor's: its uniqueitems.txt index on the same base, for its properties and art", () => {
    for (const [name, base, , index] of ADDED) expect(EXTRACTED_UNIQUES[name], name).toEqual([index ?? name, base]);
    // And every unique the game drops is one the extractor writes, on the base it drops as; ours (ownUniques.ts) and D2R's
    // (HOR-9458: their rows the repo's, tools/d2r-items.ts) aside.
    const d2r = new Set(D2R_SHARED_UNIQUES.map((u) => u.name));
    const list = uniqueList().filter((u) => !isOwnUnique(u.name) && !d2r.has(u.name));
    expect(Object.keys(EXTRACTED_UNIQUES).sort()).toEqual(list.map((u) => u.name).sort());
    for (const u of list) {
      expect(EXTRACTED_UNIQUES[u.name][1], u.name).toBe(u.base);
      expect(EXTRACTED[u.base], u.name).toBe(BASES.get(u.base)!.code);
    }
  });

  test('each drops by item level, as the other uniques do', () => {
    const seen = new Map<string, number>();
    const classes: ClassName[] = ['amazon', 'assassin', 'barbarian', 'druid', 'necromancer', 'paladin', 'sorceress'];
    seedRandom(351);
    // Enough rolls for the scarcest: a unique is its base's since HOR-973, so a Nightwing's Veil comes up only as often
    // as a Spired Helm does, about 1 unique roll in 4,000 from item level 80.
    for (const cls of classes) {
      for (let i = 0; i < 25000; i++) {
        const ilvl = 1 + (i % 99);
        const item = rollItem(20, 0, { minRarity: 'unique', itemLevel: ilvl, cls });
        // A rare's name can be a unique's ("Spirit Ward"): a unique roll on a base with none in reach is one (HOR-973).
        if (item.rarity !== 'unique' || !NAMES.has(item.name)) continue;
        const lvl = ADDED.find(([name]) => name === item.name)![2];
        expect(lvl, `${item.name} at item level ${ilvl}`).toBeLessThanOrEqual(ilvl);
        seen.set(item.name, (seen.get(item.name) ?? 0) + 1);
      }
    }
    for (const name of NAMES) expect(seen.get(name) ?? 0, name).toBeGreaterThan(0);
  }, 60_000);

  test('a save code carries each back', () => {
    for (const [name, base, lvl] of ADDED) {
      const item = makeUnique({ name, base }, 20, lvl);
      expect(readItem(JSON.parse(JSON.stringify(item))), name).toEqual(item);
    }
  });
});

// Four of them as tools/item-stats.ts writes them from uniqueitems.txt, properties.txt and itemstatcost.txt.
const one = (stat: string, min: number, max = min, func = 1, par?: number) => ({ stats: [{ stat, func }], min, max, ...(par !== undefined && { par }) });
const ed = (min: number, max: number) => ({
  stats: [
    { stat: 'item_maxdamage_percent', func: 1 },
    { stat: 'item_mindamage_percent', func: 3 },
  ],
  min,
  max,
});
const desc = (priority: number, func: number, val: number, pos: string, str2 = '', shift?: number) => ({
  priority,
  func,
  val,
  pos,
  neg: pos,
  str2,
  ...(shift !== undefined && { shift }),
});
const TABLES: ItemStatData = {
  ...ITEM_STATS,
  uniques: {
    ...ITEM_STATS.uniques,
    'Buriza-Do Kyanon': {
      level: 41,
      props: [
        one('item_pierce', 100),
        one('dexterity', 35),
        one('armorclass', 75, 150),
        one('item_maxdamage_perlevel', 0, 0, 17, 20),
        one('item_fasterattackrate', 80, 80, 8),
        ed(150, 200),
        one('item_freeze', 3),
        {
          stats: [
            { stat: 'coldmindam', func: 15 },
            { stat: 'coldmaxdam', func: 16 },
            { stat: 'coldlength', func: 17 },
          ],
          min: 32,
          max: 196,
          par: 200,
        },
      ],
    },
    "Arkaine's Valor": {
      level: 85,
      props: [
        one('item_armor_percent', 150, 180, 2),
        one('item_fastergethitrate', 30, 30, 8),
        one('item_allskills', 1, 2),
        one('normal_damage_reduction', 10, 15),
        one('item_vitality_perlevel', 0, 0, 17, 4),
      ],
    },
    Wizardspike: {
      level: 61,
      props: [
        one('item_mana_perlevel', 0, 0, 17, 16),
        one('manarecoverybonus', 15),
        one('item_maxmana_percent', 15),
        { stats: ['fireresist', 'lightresist', 'coldresist', 'poisonresist'].map((stat, i) => ({ stat, func: i ? 3 : 1 })), min: 75, max: 75 },
        one('item_fastercastrate', 50, 50, 8),
      ],
    },
    'Shadow Dancer': {
      level: 71,
      props: [
        one('item_armor_percent', 70, 100, 2),
        one('item_fastermovevelocity', 30, 30, 8),
        one('item_fastergethitrate', 30, 30, 8),
        one('dexterity', 15, 25),
        one('item_addskill_tab', 1, 2, 10, 19),
        one('item_req_percent', -20),
      ],
    },
  },
  stats: {
    ...ITEM_STATS.stats,
    item_pierce: desc(132, 3, 0, 'Piercing Attack'),
    armorclass: desc(71, 1, 1, 'Defense'),
    item_maxdamage_perlevel: desc(125, 6, 1, 'to Maximum Damage', '(Based on Character Level)', 3),
    coldmindam: desc(96, 1, 1, 'to Minimum Cold Damage'),
    coldmaxdam: desc(95, 1, 1, 'to Maximum Cold Damage'),
    coldlength: desc(0, 0, 0, ''),
    item_fastergethitrate: desc(139, 4, 1, 'Faster Hit Recovery'),
    normal_damage_reduction: desc(22, 3, 2, 'Damage Reduced by'),
    item_vitality_perlevel: desc(62, 6, 1, 'to Vitality', '(Based on Character Level)', 3),
    item_mana_perlevel: desc(53, 6, 1, 'to Mana', '(Based on Character Level)', 3),
    manarecoverybonus: desc(52, 2, 2, 'Regenerate Mana'),
    item_fastercastrate: desc(142, 4, 1, 'Faster Cast Rate'),
    item_fastermovevelocity: desc(148, 4, 1, 'Faster Run/Walk'),
    item_req_percent: desc(0, 4, 2, 'Requirements'),
  },
  bases: { ...ITEM_STATS.bases, 'Balrog Skin': { defense: [410, 517] }, 'Myrmidon Greaves': { defense: [62, 71] } },
};

describe('their D2 properties, mapped as HOR-164 maps a unique’s', () => {
  beforeEach(() => useItemStats(TABLES));
  afterEach(() => useItemStats(null));

  const mods = (item: Item) => new Map(item.mods.filter((m) => !m.implicit).map((m) => [m.stat, m.value]));
  const line = (item: Item, text: string, cls: ClassName, clvl = 1) => describeItem(item, cls, clvl).lines.find((l) => l.text.includes(text));

  test("Buriza-Do Kyanon: Piercing Attack, IAS, Enhanced Damage, cold damage, freeze, Dexterity and its per-level max damage (HOR-365)", () => {
    seedRandom(1);
    const buriza = makeUnique({ name: 'Buriza-Do Kyanon', base: 'Ballista' }, 25, 59);
    const m = mods(buriza);
    expect(m.get('pierce')).toBe(100);
    expect(m.get('attackSpeed')).toBe(80);
    expect(m.get('dexterity')).toBe(35);
    expect(m.get('freezeTarget')).toBe(3);
    expect(m.get('enhancedDamage')).toBeGreaterThanOrEqual(150);
    expect(m.get('enhancedDamage')).toBeLessThanOrEqual(200);
    expect([m.get('coldMinDamage'), m.get('coldMaxDamage')]).toEqual([32, 196]);
    expect(line(buriza, 'Adds 32-196 Cold Damage', 'amazon')?.inert).toBeFalsy();
    // Maximum Damage a level, at the hero's level (HOR-365).
    expect(line(buriza, 'to Maximum Damage (Based on Character Level)', 'amazon', 40)?.text).toBe('+100 to Maximum Damage (Based on Character Level)');
    expect(line(buriza, 'to Maximum Damage (Based on Character Level)', 'amazon', 40)?.inert).toBeFalsy();
  });

  test("Arkaine's Valor: +1-2 to All Skills, Enhanced Defense, Damage Reduced, per-level Vitality (HOR-365), Faster Hit Recovery (HOR-1367)", () => {
    seedRandom(2);
    const valor = makeUnique({ name: "Arkaine's Valor", base: 'Balrog Skin' }, 25, 85);
    const m = mods(valor);
    expect([1, 2]).toContain(m.get('allSkills'));
    expect(m.get('damageReduced')).toBeGreaterThanOrEqual(10);
    expect(m.get('damageReduced')).toBeLessThanOrEqual(15);
    expect(m.get('enhancedDefense')).toBeGreaterThanOrEqual(150);
    expect(line(valor, 'Faster Hit Recovery', 'paladin')?.inert).toBeFalsy();
    expect(m.get('fhr')).toBe(30);
    expect(line(valor, 'to Vitality (Based on Character Level)', 'paladin', 16)?.text).toBe('+8 to Vitality (Based on Character Level)');
    expect(line(valor, 'to Vitality (Based on Character Level)', 'paladin', 16)?.inert).toBeFalsy();
  });

  test('Wizardspike: Faster Cast Rate, mana as shorter cooldowns, all resistances +75', () => {
    const spike = makeUnique({ name: 'Wizardspike', base: 'Bone Knife' }, 25, 69);
    const m = mods(spike);
    expect(spike.mods.filter((mod) => mod.stat === 'fcr').map((mod) => mod.value)).toContain(50);
    expect(m.get('manaPerLevel')).toBe(16);
    for (const stat of ['fireResist', 'coldResist', 'lightningResist', 'poisonResist']) expect(m.get(stat as never), stat).toBe(75);
    expect(line(spike, 'All Resistances +75', 'necromancer')?.inert).toBeFalsy();
  });

  test("Shadow Dancer: +1-2 to Shadow Disciplines, the Assassin's alone; Faster Run/Walk and Dexterity for anyone", () => {
    seedRandom(3);
    const dancer = makeUnique({ name: 'Shadow Dancer', base: 'Myrmidon Greaves' }, 25, 79);
    const m = mods(dancer);
    expect([1, 2]).toContain(m.get(treeStat('assassin', 2)));
    expect(m.get(classSkillStat('assassin'))).toBeUndefined();
    expect(m.get('frw')).toBe(30);
    expect(m.get('dexterity')).toBeGreaterThanOrEqual(15);
    expect(m.get('dexterity')).toBeLessThanOrEqual(25);
    expect(line(dancer, 'Shadow Discipline', 'assassin')?.unusable).toBe(false);
    expect(line(dancer, 'Shadow Discipline', 'amazon')?.unusable).toBe(true);
    // Requirements -20% works since HOR-3177: it lowers what a mercenary must have to wear them, so it no longer reads grey.
    expect(line(dancer, 'Requirements', 'assassin')?.inert).toBeUndefined();
  });
});

// The extracted art, where this checkout has it (not in CI): each unique's icon, its uniqueitems.txt invfile where it
// names one, else its base's unique art or its base's, in the unique's colour.
const ITEMS_JSON = fileURLToPath(new URL('../public/d2/items.json', import.meta.url));
const PUBLIC = fileURLToPath(new URL('../public/d2/', import.meta.url));
describe.skipIf(!existsSync(ITEMS_JSON))('their art (public/d2/items.json)', () => {
  const items = existsSync(ITEMS_JSON) ? JSON.parse(new TextDecoder().decode(readFileSync(ITEMS_JSON))) : { uniques: {} };
  test("every unique has its inventory icon on disk; ours (ownUniques.ts) take their base's", () => {
    for (const u of uniqueList().filter((u) => !isOwnUnique(u.name))) {
      const icon = items.uniques[u.name]?.inv?.[0];
      expect(icon, u.name).toBeDefined();
      expect(existsSync(PUBLIC + icon.file), `${u.name}: ${icon.file}`).toBe(true);
    }
  });

  test("a unique uniqueitems.txt draws with its own invfile has it, in the colour it gives", () => {
    const OWN: Record<string, string> = {
      Leadcrow: 'invlxbu',
      Hellcast: 'invhxbu',
      'Langer Briser': 'inv8lxu',
      'Buriza-Do Kyanon': 'invhxbu',
      Hellrack: 'invhxbu',
      Stormspike: 'inv9blu-cblu',
      'Bverrit Keep': 'invtowu',
      'The Ward': 'invgtsu',
      "Gerke's Sanctuary": 'invtowu-lgrn',
      "Radament's Sphere": 'invgtsu',
      'Spirit Ward': 'invgtsu-dblu',
      "Medusa's Gaze": 'invtowu-lred',
      'Crown of Thieves': 'invxrnu-dgld',
      'Iron Pelt': 'invxtuu-dgry',
    };
    for (const [name, file] of Object.entries(OWN)) expect(items.uniques[name].inv[0].file, name).toBe(`items/${file}.png`);
    // The rest are their base's art in their own colour: Arkaine's Valor a red Balrog Skin, Wizardspike a grey Bone Knife.
    expect(items.uniques["Arkaine's Valor"].inv[0].file).toBe('items/invspl-lred.png');
    expect(items.uniques.Wizardspike.inv[0].file).toBe('items/invdgr-lgry.png');
  });
});
