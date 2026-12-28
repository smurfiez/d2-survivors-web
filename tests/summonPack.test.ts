// HOR-8959 (2 reports, ko, from 20261130.3, when HOR-8773 raised the Necromancer's counts): with many summons, the idle
// ones crowded the hero, walked in place and hid her. Each summon with nothing to fight walked to a fixed spot round her
// (slotPoint) drawn from only twelve rings, 46 to 119 out, while spread() pushed it off its neighbours: past about
// thirty summons the spots overlapped, every one stood pushed off its own, and walked back at it every frame, its walk
// playing on the spot. D2 1.14d's pets don't hold spots: one that's near enough its owner stands still, and "near
// enough" grows by half a step with each pet she has (36 steps at most); one touching another steps off it, and one too
// far walks back near her. Now theirs is the same: a summon at rest stays at rest while it's within its pack's reach of
// her, a reach that grows with the pack, and walks only once she has left it behind.
import { Container } from 'pixi.js';
import { describe, expect, test } from 'vitest';
// skills.ts first, as the game loads it: the class modules wait on it.
import '../src/game/skills.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { minionsOf, packReach, PET_WARP, spawnMinion, updateMinions, type Minion, type MinionDef } from '../src/game/minions.ts';
import { newPlayer } from '../src/game/player.ts';
import { SimRandom, useSimRandom } from '../src/game/simRandom.ts';
import type { World } from '../src/game/types.ts';
import { castWorld } from './castWorld.ts';

const DT = 1 / 60;
/** A revived monster of `radius` (D2's monsters run 8 to 20 here), walking at 150. */
const revived = (radius: number): MinionDef => ({ group: 'revive', anims: null, life: 1e6, speed: 150, radius, damage: 1, attackRate: 1, reach: 8 });

/** A level-90 Necromancer's world at the origin, with no monsters. */
function world(): World {
  useSimRandom(new SimRandom(8959));
  const hero = newPlayer('necromancer', {} as HeroView);
  hero.level = 90;
  const w = castWorld('necromancer', [], hero);
  return Object.assign(w, { layer: new Container() });
}

function frame(w: World) {
  w.grid.clear();
  updateMinions(w, DT);
  w.time += DT;
}

const from = (w: World, m: Minion) => Math.hypot(m.x - w.player.x, m.y - w.player.y);

/** `n` summons raised where the slain fell, scattered within 200 of her, of D2's sizes. */
function army(w: World, n: number) {
  for (let i = 0; i < n; i++) {
    const a = i * 2.39996;
    const r = 30 + ((i * 37) % 170);
    spawnMinion(w, revived(8 + ((i * 5) % 13)), w.player.x + Math.cos(a) * r, w.player.y + Math.sin(a) * r);
  }
}

/** Over `seconds` of the army with nothing to fight: the share of its frames walking, and how far each moved at most. */
function watch(w: World, seconds: number) {
  const list = minionsOf(w);
  const start = list.map((m) => ({ x: m.x, y: m.y }));
  let walking = 0;
  let frames = 0;
  let moved = 0;
  for (let f = 0; f < seconds * 60; f++) {
    frame(w);
    for (const m of list) {
      frames++;
      if (m.mode === 'WL') walking++;
    }
  }
  list.forEach((m, i) => (moved = Math.max(moved, Math.hypot(m.x - start[i].x, m.y - start[i].y))));
  // Kept clear of her: how many stand on her (nearer than her body and a third of theirs).
  const onHer = list.filter((m) => from(w, m) < w.player.radius + m.def.radius / 3).length;
  return { walking: walking / frames, moved, onHer, farthest: Math.max(...list.map((m) => from(w, m))) };
}

describe('an idle army stands still round her, however big (HOR-8959)', () => {
  test.each([12, 40, 80])('%i summons settle: none walks on the spot once they have stood a while', (n) => {
    const w = world();
    army(w, n);
    // They rise and find their places.
    watch(w, 10);
    const settled = watch(w, 4);
    console.log(`${n} summons, settled: ${(settled.walking * 100).toFixed(1)}% of frames walking, moved ${settled.moved.toFixed(0)} at most, ${settled.onHer} on her, farthest ${settled.farthest.toFixed(0)}`);
    // Walking on the spot was most of their frames at 40 and 80 (D2's pets idle in neutral once near enough).
    expect(settled.walking).toBeLessThan(0.01);
    // Settled means still: no drifting about either.
    expect(settled.moved).toBeLessThan(12);
    expect(settled.onHer).toBe(0);
    // And near her still: the pack's reach, well inside the screen.
    expect(settled.farthest).toBeLessThan(PET_WARP * 0.75);
  });

  test('a small pack keeps close to her, as before', () => {
    const w = world();
    army(w, 6);
    watch(w, 10);
    const settled = watch(w, 2);
    expect(settled.farthest).toBeLessThan(150);
  });

  test('the reach grows with the pack, as D2 1.14d\'s does, to a top', () => {
    expect(packReach(1)).toBeLessThan(packReach(40));
    expect(packReach(40)).toBeLessThan(packReach(80));
    expect(packReach(500)).toBe(packReach(10_000));
  });

  test('she walks off and stops: they follow, then stand again', () => {
    const w = world();
    army(w, 60);
    watch(w, 10);
    for (let f = 0; f < 120; f++) {
      w.player.x += 2.5;
      frame(w);
    }
    const followed = watch(w, 10);
    const settled = watch(w, 3);
    console.log(`60 summons, after her walk: ${(settled.walking * 100).toFixed(1)}% walking, moved ${settled.moved.toFixed(0)}, farthest ${settled.farthest.toFixed(0)} (${followed.farthest.toFixed(0)} as they came)`);
    expect(settled.walking).toBeLessThan(0.01);
    expect(settled.moved).toBeLessThan(12);
    expect(settled.farthest).toBeLessThan(PET_WARP * 0.75);
  });
});
