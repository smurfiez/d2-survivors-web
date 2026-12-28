// HOR-7131: the run's bookkeeping, what was sold and a full inventory, goes to the small corner column over the mana
// globe (hud.ts note), never the centre column the fight's banners keep (elites, finds, the portal).
import { beforeAll, expect, test } from 'vitest';
import { loadSave } from '../src/game/meta.ts';

type Bare = Record<string, unknown> & { tellFull: () => boolean; sold: (item: unknown, price: number, cls: string) => void };
let make: () => { game: Bare; centre: string[]; corner: string[] };
beforeAll(async () => {
  // Game.ts reads the desktop app's bridge off `window` as it loads.
  (globalThis as Record<string, unknown>).window ??= globalThis;
  const { Game } = await import('../src/game/Game.ts');
  make = () => {
    const centre: string[] = [];
    const corner: string[] = [];
    const game = Object.create(Game.prototype) as Bare;
    Object.assign(game, {
      save: loadSave('amazon'),
      lastInventoryFull: -Infinity,
      world: { player: { cls: 'amazon' } },
      hud: { banner: (t: string) => centre.push(t), note: (t: string) => corner.push(t) },
    });
    return { game, centre, corner };
  };
});

test('a full inventory says so in the corner, not the centre', () => {
  const { game, centre, corner } = make();
  expect(game.tellFull()).toBe(true);
  expect(corner).toEqual(['Your inventory is full (C to make room)']);
  expect(centre).toEqual([]);
});

test("a sale at Charsi's says so in the corner, not the centre", () => {
  const { game, centre, corner } = make();
  game.sold({ id: 'w', name: 'Windforce', rarity: 'unique', base: 'Hydra Bow' }, 120, 'amazon');
  expect(corner).toEqual(['Sold Windforce for 120 gold']);
  expect(centre).toEqual([]);
});
