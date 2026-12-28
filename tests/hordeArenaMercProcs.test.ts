// HOR-9193: the ladder's arena (hordeArena.ts) casts a hireling's gear procs, as the game does (Game.ts castMercGear).
// It rolled them on his blows and never cast them, so the merc column fought without Infinity's Chain Lightning, the
// Lash's Frost Nova or the Hide's Lower Resist.
import { describe, expect, test } from 'vitest';
import type { HeroView } from '../src/game/heroView.ts';
import type { Item } from '../src/game/items.ts';
import { newPlayer } from '../src/game/player.ts';
import { holding, inHorde } from './hordeArena.ts';

const thresher = (mods: Item['mods']): Item => ({ id: 'w', base: 'Thresher', type: 'weapon', rarity: 'unique', name: 'Test', level: 75, mods });

/** What a Desert Mercenary wearing `weapon` deals in the horde beside a hero who casts nothing. */
function along(weapon: Item) {
  const hero = newPlayer('sorceress', {} as HeroView);
  hero.level = 60;
  return inHorde('sorceress', holding({}), { player: hero, horde: { count: 20, life: 4000 }, seconds: 10, seed: 3, merc: { type: 'desert', picks: ['jab', 'might'], worn: { weapon } } });
}

describe("the ladder's arena casts the mercenary's gear procs", () => {
  test('a Frost Nova on every blow of his deals more than the same spear without it', () => {
    const bare = along(thresher([]));
    const nova = along(thresher([{ stat: 'proc:hit:frostNova:20', value: 100 }]));
    expect(bare.horde).toBeGreaterThan(0);
    // Without the cast, the same: 4800 each. With it, 5672.
    expect(nova.horde).toBeGreaterThan(bare.horde * 1.1);
  });
});
