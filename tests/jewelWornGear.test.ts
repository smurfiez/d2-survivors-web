// HOR-6221: a jewel put into gear the hero wears (a player's report) did
// nothing until her gear next changed. Socketing changes the worn item in place, and Game.refreshGear swapped the gear's totals
// only when a slot held another object, so the jewel's stats never went on; and once the item came off, the totals
// taken away counted the jewel, leaving the hero below her base. As in D2, a jewel's stats now count the moment it's in.
import { beforeAll, describe, expect, test } from 'vitest';
import type { HeroView } from '../src/game/heroView.ts';
import { activeGear, applyGear, gearTotals, JEWEL, replaceJewel, rollBase, socketJewel, type Item } from '../src/game/items.ts';
import { newPlayer } from '../src/game/player.ts';
import type { Player } from '../src/game/types.ts';

type Bare = Record<string, unknown> & { refreshGear(): Item[] };
let make: (worn: Record<string, Item>, cls?: 'necromancer' | 'assassin') => { game: Bare; player: Player; worn: Record<string, Item> };
beforeAll(async () => {
  // Game.ts reads the desktop app's bridge off `window` as it loads.
  (globalThis as Record<string, unknown>).window ??= globalThis;
  (globalThis as Record<string, unknown>).document ??= { hidden: false };
  const { Game } = await import('../src/game/Game.ts');
  make = (worn, cls = 'necromancer') => {
    // As a run starts: the hero made with her gear on (makePlayer), and the gear on as Game keeps it.
    const player = newPlayer(cls, {} as HeroView);
    applyGear(player, gearTotals(activeGear(worn, player.level, cls)), 1);
    const game = Object.create(Game.prototype) as Bare;
    Object.assign(game, {
      world: { player },
      camp: null,
      build: null,
      gearOn: activeGear(worn, player.level, cls),
      gearOnTotals: gearTotals(activeGear(worn, player.level, cls)),
      // As Game's socketsWorn keeps it: each worn item's jewels by slot.
      gearOnSockets: Object.entries(worn)
        .filter(([, item]) => item.socketed?.length)
        .map(([slot, item]) => `${slot}:${item.socketed!.map((jewel) => jewel.id).join(',')}`)
        .sort()
        .join(' '),
      charmsOn: [],
      equippedOf: () => worn,
      charmsFor: () => [],
      borrowGearArt: () => {},
    });
    return { game, player, worn };
  };
});

const skillJewel = (id: string, value: number): Item => ({ id, base: JEWEL, type: 'jewel', rarity: 'magic', name: 'Jewel', level: 40, mods: [{ stat: 'allSkills', value }] });

describe('a jewel in worn gear (HOR-6221)', () => {
  test('its stats count the moment it goes into a worn item', () => {
    const helm: Item = { ...rollBase('Shako', 'magic', 60, 90), mods: [], sockets: 2 };
    const { game, player } = make({ head: helm });
    const base = player.allSkills;
    socketJewel(helm, skillJewel('j1', 1));
    game.refreshGear();
    expect(player.allSkills).toBe(base + 1);
  });

  test('a jewel replaced in a worn item counts as the new one at once', () => {
    const helm: Item = { ...rollBase('Shako', 'magic', 60, 90), mods: [], sockets: 1 };
    socketJewel(helm, skillJewel('j1', 1));
    const { game, player } = make({ head: helm });
    const base = player.allSkills;
    replaceJewel(helm, skillJewel('j2', 2), 0);
    game.refreshGear();
    expect(player.allSkills).toBe(base + 1);
  });

  test('taking the item off after socketing it brings her back to her base, never below', () => {
    const helm: Item = { ...rollBase('Shako', 'magic', 60, 90), mods: [], sockets: 1 };
    const { game, player, worn } = make({ head: helm });
    const bare = player.allSkills;
    socketJewel(helm, skillJewel('j1', 1));
    game.refreshGear();
    delete worn.head;
    game.refreshGear();
    expect(player.allSkills).toBe(bare);
  });

  test("a jewel in a dual wielder's left-hand weapon counts for that hand's blows at once", () => {
    const right: Item = { ...rollBase('Suwayyah', 'magic', 60, 90), mods: [] };
    const left: Item = { ...rollBase('Suwayyah', 'magic', 60, 90), mods: [], sockets: 1 };
    const { game, player } = make({ weapon: right, shield: left }, 'assassin');
    const before = structuredClone(player.leftHand);
    socketJewel(left, { id: 'j1', base: JEWEL, type: 'jewel', rarity: 'magic', name: 'Jewel', level: 40, mods: [{ stat: 'attackRatingPoints', value: 50 }] });
    game.refreshGear();
    expect(player.leftHand).not.toEqual(before);
  });
});
