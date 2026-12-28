// HOR-715: D2's quivers, misc.txt's Arrows (aqv, a Bow Quiver) and Bolts (cqv, a Crossbow Quiver), in the left hand
// beside their own kind of weapon (ItemMode.cpp's pairs: a bow and a bow quiver, a crossbow and a crossbow quiver). D2
// 1.14's are always white (itemtypes.txt bowq and xboq: Normal 1, and no affix row names them); the owner's departure
// (5 Nov, "Magic/rare, bow affixes") rolls them magic and rare on the rows D2's tables give a bow or a crossbow.
import { existsSync, readFileSync } from 'node:fs';
import { beforeEach, describe, expect, test } from 'vitest';
import {
  ARROWS,
  BOLTS,
  QUIVER_WEIGHT,
  canEquip,
  displacedBy,
  equipSlotFor,
  fitsSlot,
  gearTotals,
  handsFit,
  itemAffixes,
  itemSize,
  readItem,
  rollBase,
  rollItem,
  rollMatches,
  socketRefusal,
  suitsClass,
  type Item,
} from '../src/game/items.ts';
import { itemFault } from '../src/game/saveCheck.ts';
import { packItem, readPacked, unpackItem } from '../src/leaderboard/pack.ts';
import { rollFault, type ItemTables } from '../src/leaderboard/rolls.ts';
import { seedRandom } from './random.ts';

const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value));
// The extracted tables the service reads, where the checkout has them (skipped without, as a cloud session's).
const TABLES = 'public/d2/itemstats.json';
const tables = existsSync(TABLES) ? (JSON.parse(readFileSync(TABLES, 'utf8')) as ItemTables) : null;
const bow = () => rollBase('Short Bow', 'normal', 1, 10);
const crossbow = () => rollBase('Light Crossbow', 'normal', 1, 10);
const sword = () => rollBase('Short Sword', 'normal', 1, 10);
const shield = () => rollBase('Buckler', 'normal', 1, 10);
const arrows = (rarity: 'normal' | 'magic' | 'rare' = 'magic') => rollBase(ARROWS, rarity, 30, 85, 'amazon');
const bolts = (rarity: 'normal' | 'magic' | 'rare' = 'magic') => rollBase(BOLTS, rarity, 30, 85, 'amazon');

describe('the left hand', () => {
  test('a quiver goes in the shield slot alone, 1×3 as misc.txt has it', () => {
    expect(fitsSlot(arrows(), 'shield', 'amazon')).toBe(true);
    expect(fitsSlot(arrows(), 'weapon', 'amazon')).toBe(false);
    expect(fitsSlot(bolts(), 'shield', 'barbarian')).toBe(true);
    expect(itemSize(arrows())).toEqual([1, 3]);
    expect(equipSlotFor(arrows(), { weapon: bow() }, 'amazon')).toBe('shield');
    // Anyone may wear one (no class column), and Larzuk sockets none (gemsockets 0).
    for (const cls of ['amazon', 'sorceress', 'barbarian'] as const) expect(canEquip(bolts(), cls)).toBe(true);
    expect(socketRefusal(arrows())).toBe('none');
  });

  test('Arrows beside a bow and Bolts beside a crossbow, as D2 pairs them; nothing else', () => {
    expect(displacedBy(arrows(), { weapon: bow() }, 'amazon')).toEqual([]);
    expect(displacedBy(bolts(), { weapon: crossbow() }, 'amazon')).toEqual([]);
    expect(handsFit({ weapon: rollBase('Stag Bow', 'normal', 1, 40), shield: arrows() }, 'amazon')).toBe(true);
    // The other kind's quiver, or one beside a sword, takes the weapon off; a sword or a crossbow takes the arrows off.
    expect(displacedBy(bolts(), { weapon: bow() }, 'amazon')).toEqual(['weapon']);
    expect(displacedBy(arrows(), { weapon: sword() }, 'barbarian')).toEqual(['weapon']);
    expect(displacedBy(crossbow(), { shield: arrows() }, 'amazon')).toEqual(['shield']);
    expect(displacedBy(sword(), { shield: arrows() }, 'amazon')).toEqual(['shield']);
    expect(handsFit({ weapon: crossbow(), shield: arrows() }, 'amazon')).toBe(false);
    // A bow still takes a shield off, and a quiver alone needs no weapon.
    expect(displacedBy(bow(), { shield: shield() }, 'amazon')).toEqual(['shield']);
    expect(handsFit({ shield: arrows() }, 'amazon')).toBe(true);
  });

  test("its affixes count with the bow's, and it blocks nothing", () => {
    const quiver: Item = { ...arrows(), mods: [{ stat: 'enhancedDamage', value: 40 }, { stat: 'fireMinDamage', value: 5 }, { stat: 'fireMaxDamage', value: 9 }] };
    const alone = gearTotals({ weapon: bow() });
    const with_ = gearTotals({ weapon: bow(), shield: quiver });
    expect(with_.enhancedDamage - alone.enhancedDamage).toBe(40);
    expect(with_.fireMaxDamage - alone.fireMaxDamage).toBe(9);
    expect(with_.block).toBe(alone.block);
    expect(with_.shield ?? 0).toBe(0);
  });
});

describe('the drop', () => {
  test("quivers drop at QUIVER_WEIGHT's share, Arrows and Bolts alike, and the Amazon's are hers", () => {
    seedRandom(715);
    const drops = Array.from({ length: 20000 }, () => rollItem(20, 0, { itemLevel: 60, cls: 'amazon' }));
    const quivers = drops.filter((item) => item.type === 'quiver');
    // 0.2 of the 8.34 every kind's weights add up to: about 2.4%.
    expect(quivers.length / drops.length).toBeGreaterThan(0.018);
    expect(quivers.length / drops.length).toBeLessThan(0.03);
    const arrowShare = quivers.filter((item) => item.base === ARROWS).length / quivers.length;
    expect(arrowShare).toBeGreaterThan(0.4);
    expect(arrowShare).toBeLessThan(0.6);
    expect(QUIVER_WEIGHT).toBe(0.2);
    expect(suitsClass(arrows(), 'amazon')).toBe(true);
    expect(suitsClass(arrows(), 'sorceress')).toBe(false);
  });
});

describe('the rolls', () => {
  /** Every affix name `roll` gives in `n` tries. */
  const names = (roll: () => Item, n = 3000) => {
    const seen = new Set<string>();
    for (let i = 0; i < n; i++) for (const name of itemAffixes(roll())) seen.add(name);
    return seen;
  };

  test("Arrows roll a bow's affixes and Bolts a crossbow's, nothing else", () => {
    seedRandom(1);
    const onArrows = names(() => arrows('magic'), 2000);
    const onBow = names(() => rollBase('Short Bow', 'magic', 30, 85, 'amazon'), 20000);
    const onBolts = names(() => bolts('magic'), 2000);
    const onCrossbow = names(() => rollBase('Light Crossbow', 'magic', 30, 85, 'amazon'), 20000);
    expect([...onArrows].filter((name) => !onBow.has(name))).toEqual([]);
    expect([...onBolts].filter((name) => !onCrossbow.has(name))).toEqual([]);
    // D2's bow rows: Enhanced Damage, the Amazon's Bow and Crossbow Skills, Dexterity, and no shield's or armour's.
    expect(onArrows.has('Ferocious')).toBe(true);
    expect(onArrows.has("Fletcher's")).toBe(true);
    expect(onArrows.has('of Dexterity')).toBe(true);
    for (const armour of ['of Blocking', 'of Deflecting', 'Sturdy']) expect(onArrows.has(armour)).toBe(false);
  });

  test("a white quiver has no mod; a rare one a rare's count and a bow's words", () => {
    expect(arrows('normal').mods).toEqual([]);
    seedRandom(2);
    for (let i = 0; i < 200; i++) {
      const rare = bolts('rare');
      expect(rare.rarity).toBe('rare');
      expect(itemAffixes(rare).length).toBeGreaterThanOrEqual(3);
      expect(itemAffixes(rare).length).toBeLessThanOrEqual(6);
    }
  });
});

describe('saves and the leaderboard', () => {
  // Stamped with their seeds, as the game's are (tests/setup.ts turns them off before every test).
  beforeEach(() => {
    (globalThis as { d2sItemSeeds?: boolean }).d2sItemSeeds = true;
  });

  test('a quiver reads back as it was, its seed rolls it again, and the save check passes it', () => {
    for (const quiver of [arrows('normal'), arrows('magic'), bolts('rare')]) {
      expect(readItem(copy(quiver))).toEqual(quiver);
      expect(rollMatches(quiver)).toBe(true);
      expect(itemFault(quiver)).toBeNull();
    }
    // One whose mods aren't its seed's is caught.
    const edited = { ...bolts('magic'), mods: [{ stat: 'enhancedDamage' as const, value: 60 }] };
    expect(rollMatches(edited)).toBe(false);
  });

  test("it packs into a record, reads back, and is within the rolls the board allows", () => {
    for (const quiver of [arrows('magic'), bolts('rare')]) {
      const packed = packItem(copy(quiver))!;
      expect(readPacked(copy(packed))).toEqual(packed);
      // A record carries no seed (pack.ts): the rest comes back.
      const { roll: _roll, ...rest } = quiver;
      expect(readItem(unpackItem(packed))).toEqual(rest);
      expect(rollFault(packed, null)).toBeNull();
      expect(rollFault(packed, tables)).toBeNull();
    }
  });
});
