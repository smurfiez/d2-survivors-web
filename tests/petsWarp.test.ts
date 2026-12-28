// HOR-8323 (the owner, 19 Nov: "let's do it"; a suggestion on Discord). Her summons and her mercenary warped to her only past 900 units, the
// Valkyrie past 640: with an 800 × 600 view, D2's own screen, they ran behind her off the screen for a screen more after
// a Teleport or a fast hero. D2's pet AI puts a pet that's fallen off its owner's screen back beside her, with no effect
// drawn. Now every pet comes to her past PET_WARP, the view's half-width and a body, the same on every device; the warp
// plays in the simulation, so the same moves give the same pets' places, as an online replay needs.
import { Container, Texture } from 'pixi.js';
import { describe, expect, test } from 'vitest';
// skills.ts first, as the game loads it: the class modules wait on it.
import '../src/game/skills.ts';
import { checksum } from '../src/game/checksum.ts';
import { ALLY_FOLLOW, spawnAlly } from '../src/game/companions.ts';
import { MAX_RADIUS, VIEW_HEIGHT, VIEW_WIDTH } from '../src/game/config.ts';
import { runTimers } from '../src/game/effects.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { bringMerc, updateMerc } from '../src/game/merc.ts';
import { minionsOf, PET_WARP, spawnMinion, updateMinions, type MinionDef } from '../src/game/minions.ts';
import { newPlayer } from '../src/game/player.ts';
import { SimRandom, useSimRandom } from '../src/game/simRandom.ts';
import type { Anim } from '../src/game/sprites.ts';
import type { World } from '../src/game/types.ts';
import { castWorld } from './castWorld.ts';

const DT = 1 / 60;
const still: Anim = { frames: [[Texture.WHITE]], directions: 1, framesPerDirection: 1, anchorX: 0.5, anchorY: 1 };
const skeleton: MinionDef = { group: 'test', anims: null, life: 100, speed: 120, radius: 10, damage: 1, attackRate: 1, reach: 8 };

/** A level-40 Necromancer's world, at the origin, with no monsters. */
function world(): World {
  const hero = newPlayer('necromancer', {} as HeroView);
  hero.level = 40;
  const w = castWorld('necromancer', [], hero);
  return Object.assign(w, { layer: new Container() });
}

const from = (w: World, a: { x: number; y: number }) => Math.hypot(a.x - w.player.x, a.y - w.player.y);

/** One frame of her pets: summons, mercenary and allies (their per-frame timers). */
function frame(w: World) {
  w.grid.clear();
  updateMinions(w, DT);
  updateMerc(w, DT);
  w.time += DT;
  runTimers(w);
}

describe('the warp distance', () => {
  test('is off the screen every way: past half the view across and down, and a body more', () => {
    expect(PET_WARP).toBe(VIEW_WIDTH / 2 + MAX_RADIUS);
    expect(PET_WARP).toBeGreaterThan(VIEW_WIDTH / 2);
    expect(PET_WARP).toBeGreaterThan(VIEW_HEIGHT / 2);
    // A screen and more nearer than the 900 (summons, the mercenary) and 640 (allies) they trailed to.
    expect(PET_WARP).toBeLessThan(640);
  });
});

describe('her pets come to her once she leaves them off the screen (HOR-8323)', () => {
  test('a summon left 500 off (a Teleport) is at her side the next frame; one 400 off walks', () => {
    const w = world();
    const m = spawnMinion(w, skeleton, 0, 0);
    w.player.x += 500;
    frame(w);
    expect(from(w, m)).toBeLessThan(150);

    const near = world();
    const n = spawnMinion(near, skeleton, 0, 0);
    near.player.x += 400;
    frame(near);
    // On the screen's edge still: it walks (a frame's step), it doesn't jump.
    expect(from(near, n)).toBeGreaterThan(390);
  });

  test('a summon left below her, past the warp, comes too: the distance is the same every way', () => {
    const w = world();
    const m = spawnMinion(w, skeleton, 0, 0);
    w.player.y += PET_WARP + 10;
    frame(w);
    expect(from(w, m)).toBeLessThan(150);
  });

  test.each(['rogue', 'desert', 'ironWolf', 'barbarian'] as const)('a %s left 500 off is at her side the next frame; 400 off he runs', (type) => {
    const w = world();
    const merc = bringMerc(w, { type, name: 0, onDeath: () => {} })!;
    // He comes in at her side on his first frame.
    frame(w);
    w.player.x = merc.player.x + 500;
    w.player.y = merc.player.y;
    frame(w);
    expect(from(w, merc.player)).toBeLessThan(120);

    const near = world();
    const his = bringMerc(near, { type, name: 0, onDeath: () => {} })!;
    // He comes in at her side on his first frame.
    frame(near);
    // She steps to 400 off him, on the screen still.
    near.player.x = his.player.x + 400;
    near.player.y = his.player.y;
    frame(near);
    expect(from(near, his.player)).toBeGreaterThan(380);
  });

  test('the Valkyrie left 500 off is at her side the next frame; 400 off she runs', () => {
    const valkyrie = (w: World) => spawnAlly(w, w.player.x, w.player.y, { look: { idle: still, run: still, attack: still }, speed: 190, reach: 26, attackTime: () => 0.8, hit: () => {} });
    const w = world();
    const ally = valkyrie(w);
    w.player.x += 500;
    frame(w);
    // A spot of hers round the hero (companions.ts allySpot): within ALLY_FOLLOW.
    expect(from(w, ally)).toBeLessThanOrEqual(ALLY_FOLLOW + 1);

    const near = world();
    const hers = valkyrie(near);
    near.player.x += 400;
    frame(near);
    expect(from(near, hers)).toBeGreaterThan(390);
  });
});

describe('the warp is the simulation’s: the same moves replay to the same pets’ places', () => {
  /** Her army and her mercenary as she teleports about for a few seconds, seeded: the checksum of each frame. */
  function play(seed: number) {
    useSimRandom(new SimRandom(seed));
    const w = world();
    for (let i = 0; i < 6; i++) spawnMinion(w, skeleton, 20 * i, 0);
    bringMerc(w, { type: 'rogue', name: 0, onDeath: () => {} });
    const sums: string[] = [];
    const places: number[][] = [];
    for (let f = 0; f < 300; f++) {
      // A Teleport now and then, 520 one way and 300 another, and her walk between.
      if (f % 60 === 30) {
        w.player.x += f % 120 === 30 ? 520 : -300;
        w.player.y += f % 120 === 30 ? 120 : 340;
      } else {
        w.player.x += 2;
      }
      frame(w);
      sums.push(JSON.stringify(checksum(w, { allies: minionsOf(w, undefined, true) })));
      places.push(minionsOf(w).flatMap((m) => [m.x, m.y]).concat(w.merc ? [w.merc.player.x, w.merc.player.y] : []));
    }
    return { sums, places, w };
  }

  test('two plays of the same moves agree frame by frame, and every pet ends within the warp of her', () => {
    const a = play(1234);
    const b = play(1234);
    expect(b.places).toEqual(a.places);
    expect(b.sums).toEqual(a.sums);
    // The army kept up with her through every Teleport: none left off the screen.
    for (const m of minionsOf(a.w)) expect(from(a.w, m)).toBeLessThan(PET_WARP);
    expect(from(a.w, a.w.merc!.player)).toBeLessThan(PET_WARP);
  });
});
