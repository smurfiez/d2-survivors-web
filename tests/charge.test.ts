// HOR-384: a Claw Viper's SerpentCharge strikes once, as D2's Charge does (skills.txt srvdofunc 67: the run carries it
// to you and it strikes as it arrives), and Berserk drops the Barbarian's guard as D2's berserk state does, set up anew
// by each blow rather than on top of the last.
import { Texture } from 'pixi.js';
import { describe, expect, test, vi } from 'vitest';
import { castWorld, dummy } from './castWorld.ts';
import { SKILLS } from '../src/game/skills.ts';
import { updateEnemies } from '../src/game/enemies.ts';
import { runTimers } from '../src/game/effects.ts';
import { BERSERK_EXPOSED, BERSERK_TIME } from '../src/game/classes/barbarian.ts';
import type { Anim } from '../src/game/sprites.ts';
import type { Enemy } from '../src/game/types.ts';

// Every blow on the hero lands (HOR-6066): this is the charge's one strike, not D2's to-hit roll against her Defense
// (defense.ts monsterHits), which missed the Viper's smite about 2 runs in 5, so the test failed as often.
vi.mock('../src/game/defense.ts', async (original) => ({ ...(await original<typeof import('../src/game/defense.ts')>()), monsterHits: () => true }));

const DT = 1 / 60;

/** Eight still frames in each of eight directions, at D2's 25 a second: its hit lands 60% through. */
const anim = (): Anim => ({ frames: Array.from({ length: 8 }, () => Array.from({ length: 8 }, () => Texture.EMPTY)), directions: 8, framesPerDirection: 8, anchorX: 0, anchorY: 0, fps: 25 });

/** A Claw Viper 200 px off: a charger with its bite (A1) and its smite (A2), ready to charge. */
function viper(): Enemy {
  const e = dummy(200, 0);
  Object.assign(e, {
    type: { ...e.type, behaviour: 'charger', meleeChance: 1, melee: [{ mode: 'A1', damage: 10, effect: null }, { mode: 'A2', damage: 10, effect: null }], ranged: [] },
    anims: { WL: anim(), A2: anim(), A1: anim() },
    speed: 80,
    skillCooldown: 0,
    attackCooldown: 0,
  });
  return e;
}

describe("a Claw Viper's SerpentCharge (HOR-384)", () => {
  test('rushes in and strikes once as it arrives, its A2: the run itself hits nothing', () => {
    const e = viper();
    const world = castWorld('barbarian', [e]);
    const hits: number[] = [];
    let life = 1000;
    Object.defineProperty(world.player, 'life', {
      get: () => life,
      set: (v: number) => {
        if (v < life) hits.push(life - v);
        life = v;
      },
    });
    let charged = false;
    let smote = false;
    for (let t = 0; t < 3 && !(smote && e.mode === 'walk'); t += DT) {
      updateEnemies(world, DT);
      world.time += DT;
      runTimers(world);
      charged ||= e.skill === 'charge';
      smote ||= e.mode === 'attack' && e.attack?.mode === 'A2';
    }
    expect(charged).toBe(true);
    expect(smote).toBe(true);
    expect(hits).toEqual([10]);
  });
});

describe("Berserk's guard drop (HOR-384)", () => {
  test('blow after blow he takes BERSERK_EXPOSED× at most, and his guard is back a while after the last', () => {
    const world = castWorld('barbarian', [dummy(30, 0)]);
    let most = 0;
    let casts = 0;
    let next = 0;
    for (let t = 0; t < 3; t += DT) {
      world.grid.clear();
      // Back beside him after each blow's knockback.
      for (const e of world.enemies) {
        Object.assign(e, { x: 30, y: 0 });
        world.grid.insert(e);
      }
      // A blow every 0.3 s, quicker than its state lasts.
      if (world.time >= next && SKILLS.berserk.cast(world, 1)) {
        casts++;
        next = world.time + 0.3;
      }
      world.time += DT;
      runTimers(world);
      most = Math.max(most, world.player.physicalExposed ?? 1);
    }
    expect(casts).toBeGreaterThan(5);
    expect(most).toBeCloseTo(BERSERK_EXPOSED, 6);
    for (let t = 0; t < BERSERK_TIME + 0.5; t += DT) {
      world.time += DT;
      runTimers(world);
    }
    expect(world.player.physicalExposed ?? 1).toBeCloseTo(1, 6);
    // Physical hits alone, as D2's Defense of 0 (HOR-1101): what he takes of the rest is untouched.
    expect(world.player.damageTaken).toBeCloseTo(1, 6);
    expect(SKILLS.berserk.describe(1)).toContain('You take 30% more physical damage for 1 second after');
  });
});
