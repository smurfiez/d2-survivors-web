// HOR-6256: Charsi's Burning Essence of Terror, what her Forge is paid with. D2's own item (misc.txt bet), a stack of
// its own kind that never joins Larzuk's Essence, with D2's "Quantity:" line and none of Larzuk's words, dropped only in
// Terror: one from a tier's boss always, a second at Larzuk's Essence's chance (beside any drop no more: HOR-8179).
import { Container, Sprite, Texture } from 'pixi.js';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import {
  bossEssences, describeItem, ESSENCE, ESSENCE_LINE, ESSENCE_USE, readItem, sellPrice, essenceChance, fillStacks, isEssence, isLarzuk, makeEssence, sameStack,
  STACK_MOST, stackCount, TERROR_ESSENCE, TERROR_ESSENCE_ODDS,
} from '../src/game/items.ts';
import { actBossEssences, dropItem, dropTerrorEssences } from '../src/game/pickups.ts';
import { PIT } from '../src/game/pit.ts';
import { drawFrom } from './random.ts';
import { keylessAct } from '../src/game/pandemonium.ts';
import { itemFault } from '../src/game/saveCheck.ts';
import { packItem, unpackItem } from '../src/leaderboard/pack.ts';
import { newPlayer } from '../src/game/player.ts';
import type { HeroView } from '../src/game/heroView.ts';
import type { Pickup, World } from '../src/game/types.ts';

// A floor label draws on a canvas, which Node hasn't got.
vi.mock('../src/game/worldText.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/game/worldText.ts')>()),
  itemLabel: () => new Sprite(Texture.WHITE),
}));

function world(terror: boolean) {
  const placeholder = () => new Texture({ source: Texture.WHITE.source });
  return {
    difficulty: 'hell',
    time: 0,
    player: newPlayer('paladin', {} as HeroView),
    pickups: [],
    events: [],
    layer: new Container(),
    art: { gems: [], pickups: { item: placeholder() }, items: null, anims: {}, missiles: {} },
    view: { halfW: 400, halfH: 300 },
    ...(terror && { terror: { tier: 30 } }),
  } as unknown as World;
}
const laid = (w: World) => w.pickups.flatMap((p: Pickup) => (p.item ? [p.item] : []));

describe('the Burning Essence of Terror (HOR-6256)', () => {
  test("is an essence that stacks with its own kind, never with Larzuk's", () => {
    const burning = makeEssence(40, 3, TERROR_ESSENCE);
    const larzuk = makeEssence(40, 3);
    expect(burning).toMatchObject({ base: TERROR_ESSENCE, name: TERROR_ESSENCE, type: 'essence', rarity: 'normal', count: 3 });
    expect([isEssence(burning), isLarzuk(burning), isLarzuk(larzuk)]).toEqual([true, false, true]);
    expect(sameStack(burning, larzuk)).toBe(false);
    const more = makeEssence(40, 4, TERROR_ESSENCE);
    expect(fillStacks([larzuk], more)).toBe(4);
    expect(stackCount(larzuk)).toBe(3);
    expect(fillStacks([larzuk, burning], more)).toBe(0);
    expect(stackCount(burning)).toBe(7);
    const full = makeEssence(40, STACK_MOST, TERROR_ESSENCE);
    expect(fillStacks([full], makeEssence(40, 1, TERROR_ESSENCE))).toBe(1);
  });

  test('a save reads it back as it was, legit, and Charsi buys it as she buys Larzuk\'s', () => {
    const burning = makeEssence(40, 7, TERROR_ESSENCE);
    expect(readItem(JSON.parse(JSON.stringify(burning)))).toEqual(burning);
    expect(readItem(unpackItem(packItem(burning)!))).toMatchObject({ base: TERROR_ESSENCE, count: 7 });
    expect(itemFault(burning)).toBeNull();
    expect(sellPrice(makeEssence(40, 1, TERROR_ESSENCE))).toBe(sellPrice(makeEssence(40, 1)));
  });

  test("its box says D2's Quantity and none of Larzuk's words", () => {
    const lines = (item: ReturnType<typeof makeEssence>) => describeItem(item, 'paladin', 60).lines.map((l) => l.text);
    expect(lines(makeEssence(40, 5, TERROR_ESSENCE))).toContain('Quantity: 5');
    expect(lines(makeEssence(40, 5, TERROR_ESSENCE))).not.toContain(ESSENCE_LINE);
    expect(lines(makeEssence(40, 5, ESSENCE))).toContain(ESSENCE_LINE);
    // HOR-6544: Larzuk's says how it's used, a right-click (no touch screen in the tests); the Burning one what it pays
    // for instead (HOR-8682).
    expect(lines(makeEssence(40, 5, ESSENCE))).toContain(ESSENCE_USE.mouse);
    expect(lines(makeEssence(40, 5, TERROR_ESSENCE))).not.toContain(ESSENCE_USE.mouse);
    expect(lines(makeEssence(40, 5, TERROR_ESSENCE))).toContain("Tempers and improves items at Charsi's Forge");
  });

  test("a tier's boss drops one always, two at Larzuk's Essence's chance by Magic Find, and none outside Terror (HOR-6667: the owner kept it so)", () => {
    expect(dropTerrorEssences(world(false), 0, 0, 0, 40, () => 0)).toBe(0);
    const chance = essenceChance(300);
    const one = world(true);
    expect(dropTerrorEssences(one, 0, 0, 300, 40, () => chance)).toBe(1);
    expect(dropTerrorEssences(world(true), 0, 0, 300, 40, () => 0.99)).toBe(1);
    expect(laid(one)).toMatchObject([{ base: TERROR_ESSENCE }]);
    expect(laid(one)[0].count).toBeUndefined();
    const two = world(true);
    expect(dropTerrorEssences(two, 0, 0, 300, 40, () => chance - 0.001)).toBe(2);
    expect(laid(two)).toMatchObject([{ base: TERROR_ESSENCE, count: 2 }]);
  });

  test('a deeper tier pays more: one more always every 50 tiers, the extra one at the same chance (HOR-7024)', () => {
    expect([1, 49, 50, 99, 100, 150, 169].map(bossEssences)).toEqual([1, 1, 2, 2, 3, 4, 4]);
    const at = (tier: number, draw: number) => {
      const w = world(true);
      w.terror!.tier = tier;
      const count = dropTerrorEssences(w, 0, 0, 0, 99, () => draw);
      return [count, laid(w)[0].count ?? 1];
    };
    expect(at(49, 0.99)).toEqual([1, 1]);
    expect(at(50, 0.99)).toEqual([2, 2]);
    expect(at(100, 0.99)).toEqual([3, 3]);
    expect(at(100, 0)).toEqual([4, 4]);
  });

});

describe('HOR-6864: Acts III and IV, whose tiers drop no key, pay one more essence from their act boss', () => {
  test('the keyless acts are those with no key holder, and their boss drops one more always; the others as before', async () => {
    expect([0, 1, 2, 3, 4].filter(keylessAct)).toEqual([2, 3]);
    for (const tier of [1, 49, 50, 100, 169]) {
      for (const act of [0, 1, 4]) expect(actBossEssences(tier, act), `${tier} act ${act}`).toBe(bossEssences(tier));
      for (const act of [2, 3]) expect(actBossEssences(tier, act), `${tier} act ${act}`).toBe(bossEssences(tier) + 1);
    }
  });
});

describe('HOR-6864: the drop', () => {
  test("an act boss in Act III or IV lays one more; the same drop called for the Cow King (no act boss) doesn't", () => {
    const drop = (act: number, actBoss: boolean) => {
      const w = world(true);
      w.terror!.tier = 10;
      w.act = act;
      return dropTerrorEssences(w, 0, 0, 0, 40, () => 0.99, actBoss);
    };
    expect([0, 1, 2, 3, 4].map((act) => drop(act, true))).toEqual([1, 1, 2, 2, 1]);
    expect([0, 1, 2, 3, 4].map((act) => drop(act, false))).toEqual([1, 1, 1, 1, 1]);
  });
});

const siegeWorld = (tier: number) => Object.assign(world(true), { terror: { tier }, siege: { infernal: false, began: 0, jumps: 0, acts: 0, deepest: tier } }) as World;

describe("the Pit's switch off (HOR-8852, the owner, 30 Nov: The Siege drops essences too)", () => {
  test("The Siege's act boss lays a tier's boss's Burning Essences at the tier its clock reached, and Larzuk's on its roll", async () => {
    const { dropEssence } = await import('../src/game/pickups.ts');
    for (const tier of [1, 100, 800]) {
      const w = siegeWorld(tier);
      w.act = 0;
      expect(dropTerrorEssences(w, 0, 0, 0, 40, () => 0.99, true)).toBe(actBossEssences(tier, 0));
      expect(dropEssence(w, 0, 0, 1e9, 40, () => 0)).toBe(true);
    }
  });

  test("a tier's drop and The Siege's bring the stray Burning Essence beside them at its odds, as before the Pit", () => {
    // At an item level of its own (world.itemLevel, the Moo Moo Farm's way), so the drop needs no act's area.
    const at = (w: World) => {
      if (w.terror) Object.assign(w.terror, { affixes: [] });
      return Object.assign(w, { act: 0, actStart: 0, itemLevel: 80 }) as World;
    };
    for (const make of [() => at(world(true)), () => at(siegeWorld(50))]) {
      for (const [roll, strays] of [[TERROR_ESSENCE_ODDS - 1e-6, 1], [TERROR_ESSENCE_ODDS + 1e-6, 0]] as const) {
        const random = drawFrom(Math.random).mockReturnValue(roll);
        const w = make();
        dropItem(w, 0, 0);
        expect(laid(w).filter((i) => i.base === TERROR_ESSENCE), `at ${roll}`).toHaveLength(strays);
        random.mockRestore();
      }
    }
    // Never outside Terror, nor with the switch on.
    const random = drawFrom(Math.random).mockReturnValue(0);
    const hell = at(world(false));
    dropItem(hell, 0, 0);
    expect(laid(hell).filter((i) => i.base === TERROR_ESSENCE)).toHaveLength(0);
    PIT.on = true;
    const pit = at(world(true));
    dropItem(pit, 0, 0);
    PIT.on = false;
    expect(laid(pit).filter((i) => i.base === TERROR_ESSENCE)).toHaveLength(0);
    random.mockRestore();
  });
});

describe('the endgame (HOR-8179, HOR-8155): the Pit is the Burning Essences\' one source', () => {
  // With the Pit's switch on (HOR-8852: off in the game since 30 Nov).
  beforeEach(() => {
    PIT.on = true;
  });
  afterEach(() => {
    PIT.on = false;
  });

  test("a Pit boss from tier 100 lays one more, in the strays' place (the endgame economy, 17 Nov); the Cow King none more", () => {
    const drop = (tier: number, actBoss: boolean, more: object = {}) => {
      const w = world(true);
      Object.assign(w.terror!, { tier, ...more });
      w.act = 0;
      return dropTerrorEssences(w, 0, 0, 0, 40, () => 0.99, actBoss);
    };
    expect([1, 99, 100, 150, 500].map((t) => drop(t, true))).toEqual([1, 2, 4, 5, 12]);
    expect([1, 99, 100, 150, 500].map((t) => drop(t, false))).toEqual([1, 2, 3, 4, 11]);
    expect(drop(150, true, { cow: true })).toBe(bossEssences(150));
  });

  test("a run of The Siege drops none, Burning or Larzuk's, whatever its rolls", async () => {
    const { dropEssence } = await import('../src/game/pickups.ts');
    for (const tier of [1, 100, 800]) {
      const w = siegeWorld(tier);
      expect(dropTerrorEssences(w, 0, 0, 1e9, 40, () => 0, true)).toBe(0);
      expect(dropEssence(w, 0, 0, 1e9, 40, () => 0)).toBe(false);
      expect(laid(w)).toEqual([]);
    }
  });
});
