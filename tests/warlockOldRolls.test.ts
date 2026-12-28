// HOR-9473, release 20261216.2: in a game with D2R's Warlock his three Grand Charm skillers joined every Grand Charm's
// pool (they roll for no class), so a Grand Charm a D2R player rolled before he came rolled again otherwise from its
// seed, was read as "Not legit: not what its roll made", and kept her runs off the boards. rollMatches rolls such an
// item again in the pools without him. The fixture: Grand Charms, amulets and circlets of every class, magic and rare,
// rolled by a game without him (amulets and circlets roll for their class, so his affixes never reached theirs).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeEach, expect, test, vi } from 'vitest';
import { rollBase, rollMatches, type Item } from '../src/game/items.ts';
import { useItemStats } from '../src/game/itemStats.ts';
import { WITH_STAFF_MODS } from './fixtures.ts';

vi.hoisted(() => void (process.env.D2S_WARLOCK = '1'));

const OLD = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/classic-rolls-20261214.json', import.meta.url)), 'utf8')) as Item[];

afterAll(() => useItemStats(null));
beforeEach(() => {
  (globalThis as { d2sItemSeeds?: boolean }).d2sItemSeeds = true;
  useItemStats(WITH_STAFF_MODS);
});

test('an item rolled before the Warlock came is still what its roll made', () => {
  expect(OLD.length).toBe(168);
  for (const item of OLD) expect([item.name, rollMatches(item)]).toEqual([item.name, true]);
});

test("an item rolled with him in the pools is what its roll made, and an edited one isn't", () => {
  const classes = ['amazon', 'sorceress', 'warlock'] as const;
  for (let i = 0; i < 90; i++) {
    const item = rollBase(i % 2 ? 'Grand Charm' : 'Amulet', i % 3 ? 'magic' : 'rare', 90, 99, classes[i % 3]);
    expect([item.name, rollMatches(item)]).toEqual([item.name, true]);
  }
  const edited = structuredClone(OLD[0]);
  edited.mods = edited.mods.map((m, i) => (i === 0 ? { ...m, value: m.value + 1 } : m));
  expect(rollMatches(edited)).toBe(false);
});
