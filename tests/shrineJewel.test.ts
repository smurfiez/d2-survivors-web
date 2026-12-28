// HOR-6686 (the owner, 5 Nov: "i meant jewels drop from shrines. not gems"): a gem shrine keeps its experience gem and
// drops one jewel beside it, magic or, a quarter of the time, rare, rolled as any dropped jewel at the area's level.
import { Container, Sprite, Texture } from 'pixi.js';
import { describe, expect, test, vi } from 'vitest';
import { JEWEL, rollShrineJewel, SHRINE_JEWEL_RARE } from '../src/game/items.ts';
import { dropShrineJewel, spawnGem } from '../src/game/pickups.ts';
import { newPlayer } from '../src/game/player.ts';
import type { HeroView } from '../src/game/heroView.ts';
import type { World } from '../src/game/types.ts';
import { seedRandom } from './random.ts';

// A floor label draws on a canvas, which Node hasn't got.
vi.mock('../src/game/worldText.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/game/worldText.ts')>()),
  itemLabel: () => new Sprite(Texture.WHITE),
}));

function world() {
  const placeholder = () => new Texture({ source: Texture.WHITE.source });
  return {
    difficulty: 'hell',
    act: 2,
    time: 120,
    actStart: 0,
    player: newPlayer('amazon', {} as HeroView),
    pickups: [],
    events: [],
    layer: new Container(),
    art: { gems: [placeholder()], pickups: { item: placeholder() }, items: null, anims: {}, missiles: {} },
    view: { halfW: 400, halfH: 300 },
  } as unknown as World;
}

describe("a gem shrine's jewel (HOR-6686)", () => {
  test('rare below SHRINE_JEWEL_RARE, magic above, always a jewel with its affixes', () => {
    const rare = rollShrineJewel(40, 85, 'amazon', () => 0.1);
    const magic = rollShrineJewel(40, 85, 'amazon', () => 0.9);
    for (const jewel of [rare, magic]) {
      expect(jewel.type).toBe('jewel');
      expect(jewel.base).toBe(JEWEL);
      expect(jewel.mods.length).toBeGreaterThan(0);
    }
    expect(rare.rarity).toBe('rare');
    expect(magic.rarity).toBe('magic');
  });

  test('about a quarter of them are rare', () => {
    seedRandom(6686);
    const rolls = 4000;
    let rare = 0;
    for (let i = 0; i < rolls; i++) if (rollShrineJewel(40, 85, 'amazon').rarity === 'rare') rare++;
    expect(Math.abs(rare / rolls - SHRINE_JEWEL_RARE)).toBeLessThan(0.03);
  });

  test('the shrine lays one jewel on the floor as an item pickup, never an experience gem', () => {
    const w = world();
    const jewel = dropShrineJewel(w, 10, 20, () => 0.1)!;
    expect(jewel.type).toBe('jewel');
    const laid = w.pickups.filter((p) => p.item);
    expect(laid).toHaveLength(1);
    expect(laid[0].item).toBe(jewel);
    expect(laid[0].kind).toBe('item');
  });
});

// HOR-9209 (a player's Amazon in Tools of the Trade, Terror 250, 20261205.3): a gem shrine touched after The Smith fell laid
// its jewel, and the jewel couldn't be picked up. Nothing is taken once the run is won (pickups.ts updatePickups,
// HOR-8759), so nothing drops after the fall either (HOR-8942, the lead's call of 2 Dec): the kills' loot already
// didn't, the shrine's jewel and experience gem still did.
describe("a gem shrine once Tools of the Trade's run is won (HOR-9209)", () => {
  const won = () => Object.assign(world(), { craft: { won: true, smiths: [] }, gemCount: 0 }) as unknown as World;

  test('lays no jewel', () => {
    const w = won();
    expect(dropShrineJewel(w, 10, 20, () => 0.1)).toBeNull();
    expect(w.pickups).toEqual([]);
  });

  test('nor an experience gem', () => {
    const w = won();
    spawnGem(w, 10, 20, 100);
    expect(w.pickups).toEqual([]);
  });

  test('while the run plays it lays both', () => {
    const w = Object.assign(world(), { craft: { won: false, smiths: [] }, gemCount: 0 }) as unknown as World;
    w.player.level = 90;
    expect(dropShrineJewel(w, 10, 20, () => 0.1)).not.toBeNull();
    spawnGem(w, 10, 20, 100);
    expect(w.pickups.map((p) => p.kind).sort()).toEqual(['item', 'xp']);
  });
});
