// HOR-8679: the hireling wears two rings and an amulet beside D2's four slots (the owner, 26 Nov: "Rings and amulet"),
// so the jewellery twins that pile up have a use. No D2 hireling wears jewellery; what each of their stats does on him is
// what it does on his other gear, which is D2's rule for a hireling's items: on his body (life, resistances, damage),
// his +to All Skills on his skills and no class's or tree's (merc.ts mercPicks), his Magic Find on his own kills
// (dropFind.ts). Old saves read as they are; his record's `worn` grows.
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import type { HirelingType } from '../src/game/hirelingArt.ts';
import { mercSpecName, readMercs, readMercSpec, MERC_SLOTS as SAVED_SLOTS } from '../src/game/hire.ts';
import { useItemStats } from '../src/game/itemStats.ts';
import type { Item } from '../src/game/items.ts';
import { mercPlayer } from '../src/game/merc.ts';
import { JEWEL_SLOTS, MERC_SLOTS, mercDoll, mercFits, mercSlotFor } from '../src/game/mercGear.ts';
import { MERC_JEWELS } from '../src/game/mercKit.ts';
import { MERC_SLOTS as RECORD_SLOTS } from '../src/leaderboard/rules.ts';
import { ITEM_STATS } from './fixtures.ts';

beforeEach(() => useItemStats(ITEM_STATS));
afterEach(() => useItemStats(null));

const TYPES: HirelingType[] = ['rogue', 'desert', 'ironWolf', 'barbarian'];
const ring = (mods: Item['mods'] = []): Item => ({ id: `r${Math.random()}`, base: 'Ring', type: 'ring', rarity: 'magic', name: 'Ring', level: 1, mods });
const amulet = (mods: Item['mods'] = []): Item => ({ id: `a${Math.random()}`, base: 'Amulet', type: 'amulet', rarity: 'magic', name: 'Amulet', level: 1, mods });
const sword = (): Item => ({ id: 's', base: 'Short Sword', type: 'weapon', rarity: 'normal', name: 'Short Sword', level: 1, mods: [] });

describe("the hireling's amulet and rings (HOR-8679)", () => {
  test('every type wears any ring on either ring slot and any amulet on the amulet slot, and nothing else there', () => {
    for (const type of TYPES) {
      expect(mercFits(type, ring(), 'ring1')).toBe(true);
      expect(mercFits(type, ring(), 'ring2')).toBe(true);
      expect(mercFits(type, amulet(), 'amulet')).toBe(true);
      expect(mercFits(type, ring(), 'amulet')).toBe(false);
      expect(mercFits(type, amulet(), 'ring1')).toBe(false);
      expect(mercFits(type, ring(), 'weapon')).toBe(false);
      expect(mercFits(type, sword(), 'ring1')).toBe(false);
    }
  });

  test("a ring goes on his first free ring, else the first, as the hero's", () => {
    const one = ring();
    expect(mercSlotFor('rogue', one, {})).toBe('ring1');
    expect(mercSlotFor('rogue', ring(), { ring1: one })).toBe('ring2');
    expect(mercSlotFor('rogue', ring(), { ring1: one, ring2: ring() })).toBe('ring1');
    expect(mercSlotFor('rogue', amulet(), {})).toBe('amulet');
  });

  test('his doll has the three for every type, the left hand for the Rogue (her quiver, HOR-9426), the Iron Wolf and the Barbarian; his panel has a box for each', () => {
    const base = { level: 30, strength: 50, dexterity: 50 };
    expect(mercDoll('desert', 'desert', {}, base).slots.map((s) => s.slot)).toEqual(['weapon', 'head', 'body', 'amulet', 'ring1', 'ring2']);
    expect(mercDoll('rogue', 'rogue', {}, base).slots.map((s) => s.slot)).toEqual(['weapon', 'head', 'body', 'shield', 'amulet', 'ring1', 'ring2']);
    expect(mercDoll('iron-wolf', 'ironWolf', {}, base).slots.map((s) => s.slot)).toEqual(['weapon', 'head', 'body', 'shield', 'amulet', 'ring1', 'ring2']);
    expect(Object.keys(JEWEL_SLOTS).sort()).toEqual(['amulet', 'ring1', 'ring2']);
    // The save's, the game's and the leaderboard record's lists of his slots agree.
    expect([...SAVED_SLOTS]).toEqual([...MERC_SLOTS]);
    expect([...RECORD_SLOTS]).toEqual([...MERC_SLOTS]);
  });

  test('their stats count on him as his other gear does: life and resistances on his body, +to All Skills his', () => {
    const bare = mercPlayer('desert', 40);
    const dressed = mercPlayer('desert', 40, undefined, {
      ring1: ring([{ stat: 'life', value: 30 }]),
      ring2: ring([{ stat: 'fireResist', value: 20 }]),
      amulet: amulet([{ stat: 'allSkills', value: 2 }]),
    });
    expect(dressed.maxLife).toBeGreaterThan(bare.maxLife);
    expect(dressed.resist!.fire).toBe(bare.resist!.fire! + 20);
    expect(dressed.allSkills).toBe(bare.allSkills + 2);
  });

  test('a save from before reads his four slots as they are; a stored one keeps his jewellery; a slot no hireling has is dropped', () => {
    const item = (id: string, base: string, type: string) => ({ id, base, type, rarity: 'magic', name: base, level: 1, mods: [] });
    const readItem = (v: unknown) => (v && typeof v === 'object' && 'base' in v ? (v as Item) : null);
    const old = { sorceress: { active: 'rogue', hired: { rogue: { name: 2, picks: ['fireArrow', 'innerSight'], worn: { head: item('h', 'Cap', 'head') } } } } };
    expect(readMercs(JSON.parse(JSON.stringify(old)), ['sorceress'], readItem)).toEqual(old);
    const now = { sorceress: { active: 'rogue', hired: { rogue: { name: 2, picks: ['fireArrow', 'innerSight'], worn: { head: item('h', 'Cap', 'head'), ring1: item('r', 'Ring', 'ring'), amulet: item('a', 'Amulet', 'amulet') } } } } };
    expect(readMercs(JSON.parse(JSON.stringify(now)), ['sorceress'], readItem)).toEqual(now);
    const odd = JSON.parse(JSON.stringify(now));
    odd.sorceress.hired.rogue.worn.ring3 = item('x', 'Ring', 'ring');
    expect(readMercs(odd, ['sorceress'], readItem)).toEqual(now);
  });

  test("the merc ladder's jewellery loadout: \"+jewels\" after his type or picks, two rings and an amulet he can wear", () => {
    expect(readMercSpec('rogue+jewels')).toEqual({ type: 'rogue', jewels: true });
    expect(readMercSpec('desert:jab,might+jewels')).toEqual({ type: 'desert', picks: ['jab', 'might'], jewels: true });
    expect(readMercSpec('rogue')).toEqual({ type: 'rogue' });
    expect(readMercSpec('rogue+gold')).toBeNull();
    expect(mercSpecName({ type: 'desert', picks: ['jab', 'might'], jewels: true })).toBe('desert:jab,might+jewels');
    for (const [slot, piece] of Object.entries(MERC_JEWELS)) expect(mercFits('rogue', { id: 'x', base: piece.base, type: piece.base === 'Ring' ? 'ring' : 'amulet', rarity: 'unique', name: piece.name, level: 99, mods: [] } as Item, slot as never)).toBe(true);
  });
});
