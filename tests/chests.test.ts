// Reward chests in a busy fight (HOR-388): sorted with the units by their feet, as D2 draws objects, rather than under
// every unit; lit with the sparkly chest's light; and an act boss's chest is D2's sparkly chest (objects.txt yf). Each is
// named over it (HOR-869), as shrines are.
import { Container, Sprite, Texture } from 'pixi.js';
import { describe, expect, test, vi } from 'vitest';
import { GROUND_Z } from '../src/game/config.ts';
import { CHEST_LIGHT, spawnPickup, updatePickups } from '../src/game/pickups.ts';
import { newPlayer } from '../src/game/player.ts';
import type { Anim, AnimSet } from '../src/game/sprites.ts';
import type { HeroView } from '../src/game/heroView.ts';
import type { World } from '../src/game/types.ts';

// A floor label draws its text on a canvas, which Node hasn't got: a sprite named by its text stands in for it.
vi.mock('../src/game/worldText.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/game/worldText.ts')>()),
  worldLabel: (text: string) => Object.assign(new Sprite(Texture.WHITE), { label: text }),
}));

const anim = (frames: number, light?: Anim['light']): Anim => ({
  frames: [Array.from({ length: frames }, () => new Texture({ source: Texture.WHITE.source }))],
  directions: 1,
  framesPerDirection: frames,
  anchorX: 0.5,
  anchorY: 0.7,
  ...(light && { light }),
});

// As items.json has them: the large chest (L1: no operating mode, no light) and the sparkly chest (yf: Lit0 12 in
// 100/100/255, a 4-frame opening).
const LARGE: AnimSet = { NU: anim(1), ON: anim(1) };
const SPARKLY: AnimSet = { NU: anim(1, { radius: 12, color: 0x6464ff }), OP: anim(4), ON: anim(1) };

function makeWorld(anims: Record<string, AnimSet> = { chest: LARGE, sparklyChest: SPARKLY }) {
  const placeholder = new Texture({ source: Texture.WHITE.source });
  return {
    difficulty: 'normal',
    time: 0,
    act: 3,
    player: newPlayer('sorceress', {} as HeroView),
    corpses: [],
    pickups: [],
    events: [],
    layer: new Container(),
    art: { gems: [], pickups: { chest: placeholder }, items: null, anims, missiles: {} },
    view: { halfW: 400, halfH: 300 },
  } as unknown as World;
}

describe('reward chests', () => {
  test("a champion's chest is the large chest and an act boss's the sparkly chest, both sorted with the units by their feet", () => {
    const world = makeWorld();
    const champion = spawnPickup(world, 'chest', 200, 120, 0);
    const boss = spawnPickup(world, 'chest', -200, 340, 1);
    expect(champion.flippy?.anim).toBe(LARGE.NU);
    expect(boss.flippy?.anim).toBe(SPARKLY.NU);
    // Where a unit at their feet sorts (zIndex y), not under every unit and body (GROUND_Z + 10, before HOR-388).
    expect(champion.sprite.zIndex).toBe(120);
    expect(boss.sprite.zIndex).toBe(340);
    expect(champion.sprite.zIndex).toBeGreaterThan(GROUND_Z + 10);
  });

  test("every chest casts the sparkly chest's light, objects.txt's radius 12 in its blue", () => {
    const world = makeWorld();
    expect(spawnPickup(world, 'chest', 0, 300, 1).light).toBe(SPARKLY.NU!.light);
    // The large chest has none of its own in D2: it takes the sparkly one's.
    expect(spawnPickup(world, 'chest', 0, 300, 0).light).toEqual(CHEST_LIGHT);
    expect(CHEST_LIGHT).toEqual({ radius: 12, color: 0x6464ff });
    // Unextracted art: the placeholder, still lit.
    const bare = makeWorld({});
    const chest = spawnPickup(bare, 'chest', 0, 300, 1);
    expect(chest.sprite.texture).toBe(bare.art.pickups.chest);
    expect(chest.light).toEqual(CHEST_LIGHT);
  });

  test("an extraction without the sparkly chest gives the act boss the large chest's art", () => {
    const world = makeWorld({ chest: LARGE });
    expect(spawnPickup(world, 'chest', 0, 300, 1).flippy?.anim).toBe(LARGE.NU);
  });

  test("an act boss's chest opens with the sparkly chest's opening, sorted where it stood, and its light goes", () => {
    const world = makeWorld();
    const chest = spawnPickup(world, 'chest', 0, 0, 1);
    for (let i = 0; i < 3; i++) updatePickups(world, 1 / 60);
    expect(chest.dead).toBe(true);
    expect(world.events).toEqual([{ type: 'chest', actBoss: true }]);
    const [opened] = world.corpses;
    expect(opened.anim).toBe(SPARKLY.OP);
    expect(opened.sprite.zIndex).toBe(0);
    // lighting.ts lights only chests still standing closed.
    expect(world.pickups.filter((p) => p.light && !p.dead)).toEqual([]);
    // Its name goes with it.
    expect(chest.label?.destroyed).toBe(true);
  });

  test('a chest is named over it, over the horde, until it opens (HOR-869)', () => {
    const world = makeWorld();
    const champion = spawnPickup(world, 'chest', 200, 120, 0);
    const label = champion.label!;
    expect(label.label).toBe('Chest');
    expect(label.parent).toBe(world.layer);
    expect(label.visible).toBe(true);
    // Over the chest's top, and drawn over every unit and effect, as the gear's names are.
    expect(label.x).toBe(200);
    expect(label.y).toBeLessThan(120 - champion.sprite.height * champion.sprite.anchor.y);
    expect(label.zIndex).toBeGreaterThan(champion.sprite.zIndex);
    expect(label.zIndex).toBeGreaterThanOrEqual(100_000);
  });

  test('a chest she blinks over opens, as one she walks onto (HOR-930); one off her way or past a travel stays', () => {
    const world = makeWorld();
    const onTheWay = spawnPickup(world, 'chest', 150, 0, 0);
    const offTheWay = spawnPickup(world, 'chest', 150, 120, 0);
    const pastTravel = spawnPickup(world, 'chest', 700, 0, 0);
    for (let i = 0; i < 3; i++) updatePickups(world, 1 / 60);
    expect(onTheWay.dead).toBe(false);
    // Dragon Flight's blink: from 0 to 280 in one frame, over the first chest.
    world.player.x = 280;
    updatePickups(world, 1 / 60);
    expect(onTheWay.dead).toBe(true);
    expect(offTheWay.dead).toBe(false);
    // A move longer than any blink (a travel, a restore) passes over nothing.
    world.player.x = 1200;
    updatePickups(world, 1 / 60);
    expect(pastTravel.dead).toBe(false);
    expect(world.events).toEqual([{ type: 'chest', actBoss: false }]);
  });
});
