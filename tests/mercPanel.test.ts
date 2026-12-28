// The mercenary's panel (HOR-1682, docs/design/2026-10-21-mercenaries.md §2, §5, §7.2): each type's gear kinds from
// hireling.txt's WType, D2's requirements against him with unmet gear worn red, and the picks' rules and levels.
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import type { HirelingRow, HirelingType, HirelingTypeInfo } from '../src/game/hirelingArt.ts';
import { useItemStats } from '../src/game/itemStats.ts';
import { describeItem, itemNeeds, type Item, type Mod } from '../src/game/items.ts';
import { mercActiveGear, mercDisplaced, mercDoll, mercFits, mercOwner, mercSlotFor, mercWearer } from '../src/game/mercGear.ts';
import { canPick, MERC_POOL, MERC_TEMPLATE, mercRows as rowsWith, pickD2Level, pickLevel, pickOpensAt, readPicks, withPick, type MercRecordLike } from '../src/game/mercView.ts';
import { actAs, bringMerc, mercLife, mercPlayer, mercStatus } from '../src/game/merc.ts';
import { lifeText } from '../src/game/life.ts';
import { takeHit } from '../src/game/combat.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { newPlayer } from '../src/game/player.ts';
import { castWorld } from './castWorld.ts';
import { isGearOwner } from '../src/game/paperDoll.ts';
import { ITEM_STATS } from './fixtures.ts';

// itemstats.json's bases as the extraction writes them: armor.txt's and weapons.txt's reqstr and reqdex.
const TABLES = {
  ...ITEM_STATS,
  // itemstatcost.txt's item_req_percent: descfunc 4, descval 2, ItemModifier's 'Requirements'.
  stats: { ...ITEM_STATS.stats, item_req_percent: { priority: 0, func: 4, val: 2, pos: 'Requirements', neg: 'Requirements', str2: '' } },
  bases: {
    ...ITEM_STATS.bases,
    'Long Bow': { str: 22, dex: 19 },
    Bardiche: { str: 40 },
    'Short Sword': {},
    'Two-Handed Sword': { str: 35, dex: 27 },
    Cap: { defense: [3, 5] as [number, number] },
    'Quilted Armor': { defense: [8, 11] as [number, number], str: 12 },
    'Sacred Armor': { defense: [487, 600] as [number, number], str: 232 },
  },
};
beforeEach(() => useItemStats(TABLES));
afterEach(() => useItemStats(null));

// His rows with no life pool to read (his life has its own tests, below).
const NO_POOL = { life: 0, maxLife: 0 };
const mercRows = (type: HirelingType, info: HirelingTypeInfo, record: MercRecordLike, level: number, resistPenalty: number) => rowsWith(type, info, record, level, resistPenalty, NO_POOL);

const item = (base: string, type: Item['type'], mods: Mod[] = [], name = base): Item => ({ id: `${base}-${name}`, base, type, rarity: mods.length ? 'magic' : 'normal', name, level: 1, mods });
const bow = item('Long Bow', 'weapon');
const sword = item('Short Sword', 'weapon');
const twoHander = item('Two-Handed Sword', 'weapon');

describe("each type's gear kinds (hireling.txt WType, through itemtypes.txt)", () => {
  test("the Rogue's bows, the Amazon's too, never a crossbow; any helm and body armor, no class item", () => {
    expect(mercFits('rogue', bow, 'weapon')).toBe(true);
    expect(mercFits('rogue', item('Stag Bow', 'weapon'), 'weapon')).toBe(true);
    expect(mercFits('rogue', item('Light Crossbow', 'weapon'), 'weapon')).toBe(false);
    expect(mercFits('rogue', item('Cap', 'head'), 'head')).toBe(true);
    expect(mercFits('rogue', item('Circlet', 'head'), 'head')).toBe(true);
    expect(mercFits('rogue', item('Jawbone Cap', 'head'), 'head')).toBe(false);
    expect(mercFits('rogue', item('Wolf Head', 'head'), 'head')).toBe(false);
    expect(mercFits('rogue', item('Quilted Armor', 'body'), 'body')).toBe(true);
    // Bows take both hands, so her left hand holds their quiver alone (HOR-9426, mercRogueQuiver.test.ts).
    expect(mercDoll('rogue', 'rogue', {}, { level: 3, strength: 35, dexterity: 45 }).slots.map((s) => s.slot)).toEqual(['weapon', 'head', 'body', 'shield', 'amulet', 'ring1', 'ring2']);
  });

  test("the Desert Mercenary's polearms and spears, javelins among them, but not the Amazon's spears", () => {
    expect(mercFits('desert', item('Bardiche', 'weapon'), 'weapon')).toBe(true);
    expect(mercFits('desert', item('Javelin', 'weapon'), 'weapon')).toBe(true);
    expect(mercFits('desert', item('Maiden Spear', 'weapon'), 'weapon')).toBe(false);
    expect(mercFits('desert', sword, 'weapon')).toBe(false);
    expect(mercFits('desert', item('Buckler', 'shield'), 'shield')).toBe(false);
  });

  test("the Iron Wolf's one-handed swords and a shield, not the Paladin's or the Necromancer's", () => {
    expect(mercFits('ironWolf', sword, 'weapon')).toBe(true);
    expect(mercFits('ironWolf', twoHander, 'weapon')).toBe(false);
    expect(mercFits('ironWolf', item('Buckler', 'shield'), 'shield')).toBe(true);
    expect(mercFits('ironWolf', item('Targe', 'shield'), 'shield')).toBe(false);
    expect(mercFits('ironWolf', item('Preserved Head', 'shield'), 'shield')).toBe(false);
  });

  test("the Barbarian's swords, and a second one-handed one in his left hand", () => {
    expect(mercFits('barbarian', twoHander, 'weapon')).toBe(true);
    expect(mercFits('barbarian', sword, 'shield')).toBe(true);
    expect(mercFits('barbarian', twoHander, 'shield')).toBe(false);
    expect(mercFits('barbarian', item('Buckler', 'shield'), 'shield')).toBe(false);
    // The second sword goes into the free left hand beside a one-handed one; beside a two-hander it replaces it.
    expect(mercSlotFor('barbarian', item('Short Sword', 'weapon', [], 'Second'), { weapon: sword })).toBe('shield');
    expect(mercSlotFor('barbarian', sword, { weapon: twoHander })).toBe('weapon');
    // A two-hander leaves no hand free, as in D2R.
    expect(mercDisplaced(twoHander, { shield: sword }, 'weapon')).toEqual(['shield']);
    expect(mercDisplaced(sword, { weapon: twoHander }, 'shield')).toEqual(['weapon']);
  });

  test('his owner id is one the save keeps', () => {
    expect(mercOwner('ironWolf')).toBe('iron-wolf');
    for (const type of ['rogue', 'desert', 'ironWolf', 'barbarian'] as const) expect(isGearOwner(mercOwner(type))).toBe(true);
  });
});

describe("D2's requirements against him, unmet gear worn red", () => {
  test("a base's Strength and Dexterity, and its Required Level", () => {
    expect(itemNeeds(bow)).toEqual({ level: 0, str: 22, dex: 19 });
    expect(itemNeeds(twoHander)).toMatchObject({ str: 35, dex: 27 });
  });

  // HOR-3177: Tyrael's Might asked a level 98 Act III mercenary 232 Strength, its "Requirements -100%" grey. D2 1.14
  // scales the base's requirements by it, rounded down, and takes an ethereal item's 10 off after.
  const unique = (base: string, name: string, value: number): Item => ({ ...item(base, 'body'), rarity: 'unique', name, stats: [{ stat: 'item_req_percent', value }] });

  test('Requirements -N% (or +N%) scales them as D2 does, then an ethereal item asks 10 less', () => {
    expect(itemNeeds(unique('Sacred Armor', "Tyrael's Might", -100))).toMatchObject({ str: 0, dex: 0 });
    // The Humongous's +20%: 40 Strength asks 48.
    expect(itemNeeds(unique('Bardiche', 'The Humongous', 20))).toMatchObject({ str: 48 });
    // -25% of 35 and 27 is 26.25 and 20.25: rounded down.
    expect(itemNeeds(unique('Two-Handed Sword', "The Reaper's Toll", -25))).toMatchObject({ str: 26, dex: 20 });
    // Ethereal after the percent: 35 × 0.5 = 17 (17.5 down), less 10; 27 × 0.5 = 13, less 10.
    expect(itemNeeds(unique('Two-Handed Sword', 'Ethereal Edge', -50))).toMatchObject({ str: 7, dex: 3 });
    // Without it, as before.
    expect(itemNeeds(unique('Two-Handed Sword', 'Plain', 0))).toMatchObject({ str: 35, dex: 27 });
  });

  test('Requirements -100% reads as a working line, and he meets its Strength', () => {
    const lines = describeItem(unique('Sacred Armor', "Tyrael's Might", -100), 'amazon', 1, { level: 98, strength: 169, dexterity: 120 }).lines;
    const requirements = lines.find((l) => /Requirements/.test(l.text));
    expect(requirements?.text).toBe('Requirements -100%');
    expect(requirements?.inert ?? false).toBe(false);
    // No Strength asked, so no line, as D2 writes none for a requirement of 0; before, 'Required Strength: 232' in red.
    expect(lines.some((l) => l.text.startsWith('Required Strength'))).toBe(false);
  });

  test('what he meets works; what he does not gives nothing until he does', () => {
    const worn = { weapon: bow, head: item('Cap', 'head') };
    expect(Object.keys(mercActiveGear(worn, { level: 3, strength: 20, dexterity: 45 }))).toEqual(['head']);
    expect(Object.keys(mercActiveGear(worn, { level: 3, strength: 22, dexterity: 19 }))).toEqual(['weapon', 'head']);
    // The doll reads it red.
    const doll = mercDoll('rogue', 'rogue', worn, { level: 3, strength: 20, dexterity: 45 });
    expect(doll.active(bow, 3)).toBe(false);
    expect(doll.active(worn.head, 3)).toBe(true);
  });

  test("another worn item's Strength lifts him to it, an item's own never does", () => {
    const strong = item('Cap', 'head', [{ stat: 'strength', value: 5 }], 'Strong Cap');
    const base = { level: 3, strength: 18, dexterity: 45 };
    expect(Object.keys(mercActiveGear({ weapon: bow, head: strong }, base))).toEqual(['head', 'weapon']);
    expect(mercWearer({ weapon: bow, head: strong }, base).strength).toBe(23);
    const self = item('Long Bow', 'weapon', [{ stat: 'strength', value: 10 }], 'Self Bow');
    expect(mercActiveGear({ weapon: self }, base)).toEqual({});
  });

  test("with his panel open, a box adds D2's Required Dexterity and Strength, red where he falls short", () => {
    const lines = describeItem(bow, 'amazon', 1, { level: 3, strength: 20, dexterity: 45 }).lines.filter((l) => l.text.startsWith('Required'));
    expect(lines.map((l) => [l.text, l.unusable])).toEqual([
      ['Required Dexterity: 19', false],
      ['Required Strength: 22', true],
    ]);
    // The hero's box, his panel shut, asks no Strength or Dexterity (HOR-175).
    expect(describeItem(bow, 'amazon', 1).lines.some((l) => l.text.startsWith('Required'))).toBe(false);
  });
});

/** A type's Normal rows as hirelings.json has them, with only what these tests read. */
function info(rows: Partial<HirelingRow>[]): HirelingTypeInfo {
  const base: HirelingRow = {
    hireling: 'Rogue Scout', subType: 'Fire - Normal', id: 0, look: 'roguehire', act: 1, difficulty: 1, level: 3, gold: 100, expPerLevel: 100,
    hp: 45, hpPerLevel: 9, defense: 15, defensePerLevel: 8, str: 35, strEighthsPerLevel: 10, dex: 45, dexEighthsPerLevel: 16, ar: 10, arPerLevel: 12,
    dmgMin: 1, dmgMax: 3, dmgEighthsPerLevel: 2, resist: 0, resistQuartersPerLevel: 8, weaponTypes: ['bow'], defaultChance: 75,
    skills: [
      { skill: 'Inner Sight', id: 'innerSight', mode: 4, chance: 10, chancePerLevel: 0, level: 1, levelThirtySecondsPerLevel: 10 },
      { skill: 'Fire Arrow', id: 'fireArrow', mode: 4, chance: 25, chancePerLevel: 5, level: 1, levelThirtySecondsPerLevel: 10 },
    ],
    head: 2, torso: 1, weapon: 2, shield: 0, nameFirst: 'merc01', nameLast: 'merc41',
  };
  return {
    name: 'Rogue Scout', hireling: 'Rogue Scout', act: 1, looks: ['roguehire'], portrait: '', sounds: {}, hitDelay: 0, deathDelay: 0,
    names: ['Paige', 'Kyoko'],
    rows: rows.map((row) => ({ ...base, ...row })),
  };
}
const ROGUE = info([
  {},
  { subType: 'Ice - Normal', id: 1, skills: [{ skill: 'Cold Arrow', id: 'coldArrow', mode: 4, chance: 25, chancePerLevel: 5, level: 2, levelThirtySecondsPerLevel: 8 }] },
  { difficulty: 2, level: 30, hp: 999 },
]);

describe('his picks', () => {
  test('two of his pool, never the same twice, and one aura at most', () => {
    expect(canPick('desert', ['jab', 'prayer'], 0, 'might')).toBe(false);
    expect(canPick('desert', ['jab', 'prayer'], 1, 'might')).toBe(true);
    expect(canPick('desert', ['jab', 'prayer'], 0, 'prayer')).toBe(false);
    expect(canPick('rogue', ['fireArrow', 'innerSight'], 0, 'jab')).toBe(false);
    expect(withPick('ironWolf', [...MERC_TEMPLATE.ironWolf], 1, 'staticField')).toEqual(['fireBall', 'staticField']);
    expect(withPick('ironWolf', [...MERC_TEMPLATE.ironWolf], 1, 'fireBall')).toBeNull();
    // A stored pair that breaks the rules goes back to his template, never refused.
    expect(readPicks('desert', ['might', 'prayer'])).toEqual(['jab', 'prayer']);
    expect(readPicks('barbarian', ['frenzy', 'taunt'])).toEqual(['frenzy', 'taunt']);
    expect(readPicks('rogue', 'nonsense')).toEqual(['fireArrow', 'innerSight']);
  });

  test("each of the four pools is the design's, every pick a skill with its D2 required level", () => {
    expect(MERC_POOL.rogue.length + MERC_POOL.desert.length + MERC_POOL.ironWolf.length + MERC_POOL.barbarian.length).toBe(5 + 7 + 11 + 6);
    expect(pickOpensAt('freezingArrow')).toBe(30);
    expect(pickOpensAt('coldArrow')).toBe(6);
    expect(pickOpensAt('frenzy')).toBe(24);
  });

  test("they level by hireling.txt's curve, a D2R skill by its type's skill's, onto this game's scale", () => {
    // Fire Arrow: Level 1 at 3, then 10/32 a level.
    expect(pickD2Level(ROGUE, 'fireArrow', 3)).toBe(1);
    expect(pickD2Level(ROGUE, 'fireArrow', 35)).toBe(11);
    // Exploding Arrow takes Fire Arrow's curve; Freezing Arrow Cold Arrow's, from the Ice rows.
    expect(pickD2Level(ROGUE, 'explodingArrow', 35)).toBe(11);
    expect(pickD2Level(ROGUE, 'freezingArrow', 35)).toBe(2 + 8);
    // D2's 11 of 20 hard points is our 4 of Fire Arrow's 8.
    expect(pickLevel(ROGUE, 'fireArrow', 35)).toBe(4);
    // A knob below it never takes a pick under level 1: the Desert Mercenary's Prayer at his hire (HOR-3973).
    expect(pickLevel(ROGUE, 'fireArrow', 3, -2)).toBe(1);
  });
});

describe('his rows', () => {
  test("hireling.txt's Normal rows at the hero's level, never below his hire level, resistances after the difficulty's", () => {
    const view = mercRows('rogue', ROGUE, { name: 1, picks: ['fireArrow', 'innerSight'] }, 1, -40);
    expect(view).toMatchObject({ name: 'Kyoko', typeName: 'Rogue Scout', level: 3, joins: 3, dead: false });
    expect(view.stats).toMatchObject({ strength: 35, dexterity: 45, damage: [1, 3], defense: 15 });
    expect(view.stats.resist.fire).toBe(-40);
    // At 19, 16 levels past the row: Str 35 + 16×10/8, Dex 45 + 16×16/8, resist 16×8/4, the Nightmare row never read.
    const later = mercRows('rogue', ROGUE, { name: 0, picks: ['fireArrow', 'innerSight'] }, 19, 0);
    expect(later.stats).toMatchObject({ strength: 55, dexterity: 77 });
    expect(later.stats.resist.cold).toBe(32);
    expect(later.picks).toEqual([
      { id: 'fireArrow', level: pickLevel(ROGUE, 'fireArrow', 19), opensAt: 1 },
      // Her Inner Sight is her share of the Amazon's, in her own words (HOR-2969); Fire Arrow keeps the Amazon's.
      { id: 'innerSight', level: pickLevel(ROGUE, 'innerSight', 19), opensAt: 1, about: expect.stringContaining('Monsters near her take') },
    ]);
  });

  test('gear he wears red adds nothing to them; gear he meets adds its own', () => {
    const quilted = item('Quilted Armor', 'body', [{ stat: 'strength', value: 4 }], 'Strong Quilted');
    const met = mercRows('rogue', ROGUE, { name: 0, picks: [], worn: { body: quilted } }, 3, 0);
    expect(met.stats.strength).toBe(39);
    expect(met.stats.defense).toBe(15 + 9);
    const heavy = { ...quilted, id: 'heavy' };
    const unmet = mercRows('rogue', ROGUE, { name: 0, picks: [], worn: { body: heavy } }, 3, 0);
    useItemStats({ ...TABLES, bases: { ...TABLES.bases, 'Quilted Armor': { defense: [8, 11], str: 99 } } });
    const red = mercRows('rogue', ROGUE, { name: 0, picks: [], worn: { body: heavy } }, 3, 0);
    expect(unmet.stats.strength).toBe(39);
    expect(red.stats).toMatchObject({ strength: 35, defense: 15 });
  });

  // HOR-2250: an Act II merc in Guardian Angel showed Cold 75, where combat already capped him at 90.
  test("his resistances cap at 75 plus his gear's +% to Maximum Resist, as combat's do", () => {
    const angel = item('Quilted Armor', 'body', [{ stat: 'maxColdResist', value: 15 }, { stat: 'maxPoisonResist', value: 15 }], 'Guardian Angel');
    // At 50, 47 levels past the row: 47×8/4 = 94 in each.
    const bare = mercRows('rogue', ROGUE, { name: 0, picks: [] }, 50, 0);
    expect(bare.stats.resist).toEqual({ fire: 75, cold: 75, lightning: 75, poison: 75 });
    const worn = mercRows('rogue', ROGUE, { name: 0, picks: [], worn: { body: angel } }, 50, 0);
    expect(worn.stats.resist).toEqual({ fire: 75, cold: 90, lightning: 75, poison: 90 });
    // On Hell, 94 - 100: the cap doesn't lift a resistance, only lets it climb.
    expect(mercRows('rogue', ROGUE, { name: 0, picks: [], worn: { body: angel } }, 50, -100).stats.resist.cold).toBe(-6);
  });
});

// HOR-2125: a Rogue Scout at 13 read Life 68 / 136 on her panel and 136 / 136 on her portrait's hover at once. Her
// panel halved her body's life back onto D2's points while its maximum stayed her row's hp; her pool is her body's.
describe('his life: the pool monsters take off him, on his panel and his portrait alike (HOR-2125)', () => {
  test('in a run, hit to about half, the panel reads what the portrait reads', () => {
    const hero = newPlayer('amazon', {} as HeroView);
    hero.level = 13;
    const world = castWorld('amazon', [], hero);
    const record = { name: 0, picks: ['fireArrow', 'innerSight'] };
    const rogue = bringMerc(world, { type: 'rogue', ...record, onDeath: () => {} })!;
    actAs(world, rogue.player, () => takeHit(world, rogue.player.maxLife / 2, true));
    const body = rogue.player;
    expect(body.life).toBeGreaterThan(0);
    expect(body.life).toBeLessThan(body.maxLife);
    const portrait = mercStatus(world)!;
    expect([portrait.life, portrait.maxLife]).toEqual([body.life, body.maxLife]);
    const panel = rowsWith('rogue', ROGUE, record, 13, 0, portrait).stats;
    expect(`${panel.life} / ${panel.lifeMax}`).toBe(lifeText(body.life, body.maxLife));
    // The game hands the panel the run's body.
    expect(mercLife(world, 'rogue', 13, record)).toEqual({ life: body.life, maxLife: body.maxLife });
  });

  test("between runs, his most is the body's the run brings, his gear's +Life in it as the body takes it", () => {
    const record = { name: 0, picks: ['fireArrow', 'innerSight'], worn: { body: item('Quilted Armor', 'body', [{ stat: 'life', value: 20 }], 'Quilted of the Jackal') } };
    const body = mercPlayer('rogue', 13, record.picks, record.worn);
    expect(body.maxLife).toBe(mercPlayer('rogue', 13, record.picks).maxLife + 20 * 2);
    const panel = rowsWith('rogue', ROGUE, record, 13, 0, { life: body.maxLife, maxLife: body.maxLife }).stats;
    expect([panel.life, panel.lifeMax]).toEqual([Math.floor(body.maxLife), Math.floor(body.maxLife)]);
    // The game hands the panel and the camp's portrait that body's, and none of it while he's dead.
    expect(mercLife(null, 'rogue', 13, record)).toEqual({ life: body.maxLife, maxLife: body.maxLife });
    expect(mercLife(null, 'rogue', 13, { ...record, dead: true })).toEqual({ life: 0, maxLife: body.maxLife });
  });
});
