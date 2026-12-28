// HOR-7050 (the owner, 8 Nov): experience does nothing for a level 99 hero, so her Experience Shrine gives +200 Magic
// Find for its time instead, its timer named for it; below 99 it's D2's experience bonus, as before.
import { beforeEach, expect, test, vi } from 'vitest';
import { FORTUNE_MAGIC_FIND } from '../src/game/config.ts';
import { newPlayer } from '../src/game/player.ts';
import { dropFind } from '../src/game/dropFind.ts';
import { FORTUNE_NAME, fortuneShrine, Shrines, type ShrineTypes } from '../src/game/shrines.ts';
import type { HeroView } from '../src/game/heroView.ts';
import type { World } from '../src/game/types.ts';

// The shrines' row under the gold looks for its place on the page, which Node hasn't got.
beforeEach(() => void vi.stubGlobal('document', { getElementById: () => null }));

const TYPES: ShrineTypes = {
  experience: { name: 'Experience Shrine', message: 'Your experience teaches you well.', sound: 'shrine.experience', duration: 144, arg: 50, rarity: 3 },
};

type Bare = { startBuff: (world: World, id: string) => void; endBuff: () => void; xpMultiplier: number; buff: { name: string } | null };

function touched(level: number) {
  const shrines = new Shrines(TYPES, () => false);
  const player = newPlayer('sorceress', {} as HeroView);
  player.level = level;
  const before = player.magicFind;
  const world = { player, time: 0, missiles: [], art: { missiles: {} } } as unknown as World;
  const bare = shrines as unknown as Bare;
  bare.startBuff(world, 'experience');
  return { player, before, bare, world };
}

test('at level 99 it gives +200 Magic Find for its time, and the timer says Magic Find', () => {
  expect([fortuneShrine(98), fortuneShrine(99)]).toEqual([false, true]);
  const { player, before, bare, world } = touched(99);
  expect(FORTUNE_MAGIC_FIND).toBe(200);
  // On the drops' rolls, never on her own Magic Find, which the leaderboard reads as her ranks' and gear's alone.
  expect(dropFind(world).magicFind).toBe(before + 200);
  expect(player.magicFind).toBe(before);
  expect(bare.xpMultiplier).toBe(1);
  expect(bare.buff?.name).toBe(FORTUNE_NAME);
  bare.endBuff();
  expect(dropFind(world).magicFind).toBe(before);
});

test('below 99 it is the experience bonus it was, and no Magic Find', () => {
  const { player, before, bare, world } = touched(98);
  expect(bare.xpMultiplier).toBe(1.5);
  expect(player.magicFind).toBe(before);
  expect(dropFind(world).magicFind).toBe(before);
  expect(bare.buff?.name).toBe('Experience Shrine');
  bare.endBuff();
  expect(bare.xpMultiplier).toBe(1);
});
