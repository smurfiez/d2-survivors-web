// Where the mercenary stands and what he takes on (HOR-2609): on the hero's far side from the horde, a ranged one
// walking back to her between shots, a melee one fighting what reaches her. He fell in Act I in nearly every run while
// he stood where she'd left him, on the side she fled.
import { describe, expect, test } from 'vitest';
import { bringMerc, hordeSide, updateMerc } from '../src/game/merc.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { newPlayer } from '../src/game/player.ts';
import type { Enemy } from '../src/game/types.ts';
import { castWorld, dummy } from './castWorld.ts';
import { runTimers } from '../src/game/effects.ts';

/** A world whose hero, at level 40, has `enemies` round her, each in the grid as the frame's rebuild puts them. */
function arena(enemies: Enemy[]) {
  const hero = newPlayer('sorceress', {} as HeroView);
  hero.level = 40;
  const world = castWorld('sorceress', enemies, hero);
  world.grid.clear();
  for (const e of world.enemies) world.grid.insert(e);
  return world;
}

/** A frame of his, its timers run (a blow's hits land on them). */
function frame(world: ReturnType<typeof arena>) {
  updateMerc(world, 1 / 60);
  world.time += 1 / 60;
  runTimers(world);
}

/** `count` monsters in a clump `x`, `y` off the hero. */
const clump = (x: number, y: number, count = 5) => Array.from({ length: count }, (_, i) => dummy(x + (i % 2) * 20, y + i * 10));

describe('the horde’s side (hordeSide)', () => {
  test('with a clump to her west, her back is to it: the way from it to her, east', () => {
    const side = hordeSide(arena(clump(-200, 0)))!;
    expect(side.x).toBeCloseTo(1, 1);
    expect(Math.abs(side.y)).toBeLessThan(0.3);
  });

  test('a ring round her has no side, nor do fewer than three', () => {
    const ring = [0, 1, 2, 3, 4, 5].map((i) => dummy(Math.cos((i * Math.PI) / 3) * 150, Math.sin((i * Math.PI) / 3) * 150));
    expect(hordeSide(arena(ring))).toBeNull();
    expect(hordeSide(arena([dummy(-150, 0), dummy(-160, 10)]))).toBeNull();
    expect(hordeSide(arena([]))).toBeNull();
  });
});

describe('his place by her', () => {
  test.each(['rogue', 'desert'] as const)('a %s keeps her between himself and the horde, though she faces away from it', (type) => {
    // She kites east, facing east, the horde chasing from the west: behind her, the way she isn't facing, is its side.
    const world = arena(clump(-300, 0));
    world.player.facingX = 1;
    world.player.facingY = 0;
    const merc = bringMerc(world, { type, name: 0, onDeath: () => {} })!;
    for (let i = 0; i < 120; i++) updateMerc(world, 1 / 60);
    expect(merc.player.x).toBeGreaterThan(world.player.x);
  });

  test('with no horde to one side, he keeps behind her, the way she isn’t facing', () => {
    const world = arena([]);
    world.player.facingX = 1;
    world.player.facingY = 0;
    const merc = bringMerc(world, { type: 'rogue', name: 0, onDeath: () => {} })!;
    for (let i = 0; i < 120; i++) updateMerc(world, 1 / 60);
    expect(merc.player.x).toBeLessThan(world.player.x);
  });
});

describe('fighting from by her', () => {
  test('a ranged one walks back to her between shots, not standing where she left him', () => {
    // A monster in her reach to shoot at; she runs 150 off to the east.
    const world = arena([dummy(-150, 0)]);
    const rogue = bringMerc(world, { type: 'rogue', name: 0, onDeath: () => {} })!;
    for (let i = 0; i < 30; i++) updateMerc(world, 1 / 60);
    world.player.x += 150;
    const from = Math.hypot(rogue.player.x - world.player.x, rogue.player.y - world.player.y);
    for (let i = 0; i < 180; i++) updateMerc(world, 1 / 60);
    expect(Math.hypot(rogue.player.x - world.player.x, rogue.player.y - world.player.y)).toBeLessThan(from - 60);
  });

  test('a melee one takes on what reaches her, not the wave on its way', () => {
    // One on her, one far out though near him: he goes for the one on her.
    const near = dummy(50, 0);
    const out = dummy(-200, 0);
    const world = arena([near, out]);
    const desert = bringMerc(world, { type: 'desert', name: 0, onDeath: () => {} })!;
    desert.player.x = -150;
    desert.player.y = 0;
    for (let i = 0; i < 2; i++) updateMerc(world, 1 / 60);
    expect(desert.target).toBe(near);
  });

  test.each(['desert', 'barbarian'] as const)(
    'HOR-2735: with the horde kept 150 off her and none within GUARD, a %s takes one on, and stays within his leash',
    (type) => {
      const e = dummy(-150, 0);
      const world = arena([e]);
      const merc = bringMerc(world, { type, name: 0, onDeath: () => {} })!;
      let farthest = 0;
      for (let i = 0; i < 240; i++) {
        frame(world);
        farthest = Math.max(farthest, Math.hypot(merc.player.x - world.player.x, merc.player.y - world.player.y));
      }
      // He took it on: his blows landed (a Barbarian's Bash may knock it past his leash, and he lets it go).
      expect(e.hits.length).toBeGreaterThan(0);
      expect(farthest).toBeLessThan(180);
    },
  );

  test("while she moves (a kiting hero), a melee one keeps to what reaches her, as HOR-2609 had him", () => {
    const e = dummy(-150, 0);
    const world = arena([e]);
    const desert = bringMerc(world, { type: 'desert', name: 0, onDeath: () => {} })!;
    // She walks east away from it, 60 a second; it follows at her distance.
    for (let i = 0; i < 120; i++) {
      world.player.x += 1;
      e.x += 1;
      world.grid.clear();
      world.grid.insert(e);
      frame(world);
    }
    expect(desert.target).toBeNull();
    expect(e.hits).toHaveLength(0);
  });

  test('a melee one fighting out there lets it go once she moves off', () => {
    const e = dummy(-150, 0);
    const world = arena([e]);
    const desert = bringMerc(world, { type: 'desert', name: 0, onDeath: () => {} })!;
    for (let i = 0; i < 90; i++) frame(world);
    expect(desert.target).toBe(e);
    for (let i = 0; i < 120; i++) {
      world.player.x += 1;
      frame(world);
    }
    expect(desert.target).toBeNull();
  });

  test('a melee one fighting out there turns to one that reaches her', () => {
    const out = dummy(-150, 0);
    const world = arena([out]);
    const desert = bringMerc(world, { type: 'desert', name: 0, onDeath: () => {} })!;
    for (let i = 0; i < 60; i++) frame(world);
    expect(desert.target).toBe(out);
    const near = dummy(40, 0);
    world.enemies.push(near);
    world.grid.insert(near);
    // He picks anew between blows.
    for (let i = 0; i < 120; i++) frame(world);
    expect(desert.target).toBe(near);
  });

  test('with nothing near her, a melee one takes on nothing, and stays by her', () => {
    const world = arena([dummy(-250, 0)]);
    const desert = bringMerc(world, { type: 'desert', name: 0, onDeath: () => {} })!;
    for (let i = 0; i < 60; i++) updateMerc(world, 1 / 60);
    expect(desert.target).toBeNull();
    expect(Math.hypot(desert.player.x - world.player.x, desert.player.y - world.player.y)).toBeLessThan(100);
  });
});
