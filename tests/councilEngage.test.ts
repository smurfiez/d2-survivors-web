// HOR-3966: a Council Member fights as D2 1.14d's HighPriest AI does. It walks up, and in your reach engages you on its
// aip1% of its thinks (60-75%) or steps back; from afar, a fifth of the thinks it neither heals nor shoots on engage
// you too. Engaged, it swings and never heals, and leaves that state on its aip6% (8-11%).
// Disengaged and out of reach it heals the most hurt near it, himself too (HOR-4056), as before. It used to keep its
// distance as the Zakarum priests do and heal for good, so a lone one at a Terror tier's end outlasted a melee hero.
import { Texture } from 'pixi.js';
import { describe, expect, test } from 'vitest';
import { castWorld, dummy } from './castWorld.ts';
import { COUNCIL_AIP, COUNCIL_WALK_UP, councilEngaged, HEAL_UNDER, updateEnemies } from '../src/game/enemies.ts';
import type { Anim } from '../src/game/sprites.ts';
import type { Enemy, World } from '../src/game/types.ts';

const DT = 1 / 60;
/** Toorc Icefist's kind on Hell (monstats councilmember1 aip1-aip8 (H)). */
const AIP = [75, 15, 75, 45, 75, 8, 15, 30];

const anim = (): Anim => ({ frames: Array.from({ length: 8 }, () => Array.from({ length: 8 }, () => Texture.EMPTY)), directions: 8, framesPerDirection: 8, anchorX: 0, anchorY: 0, fps: 25 });

/** A Council Member `d` px right of the hero at `share` of its life, its heal ready, its swing and lightning loaded. */
function councilMember(world: World, d: number, share = 0.3, aip = AIP): Enemy {
  const e = dummy(0, 0);
  e.x = d + e.radius + world.player.radius;
  Object.assign(e, {
    type: {
      ...e.type,
      family: 'councilmember',
      behaviour: 'council',
      aip,
      meleeChance: 1,
      shotOdds: null,
      melee: [{ mode: 'A1', damage: 0, missile: null, effect: null }],
      ranged: [{ mode: 'S1', damage: 0, missile: 'highpriestlightning', effect: null }],
    },
    anims: { NU: anim(), WL: anim(), A1: anim(), S1: anim() },
    speed: 60,
    attackCooldown: 0,
    skillCooldown: 99,
    aiTime: 1,
  });
  e.life = e.maxLife * share;
  world.enemies.push(e);
  return e;
}

function worldOf() {
  const world = castWorld('barbarian', []);
  // Its lightning flies nowhere here: the shot plays and is gone.
  Object.assign(world.monsters, { missileInfo: () => null, anims: () => null });
  world.player.life = world.player.maxLife = 1e9;
  return world;
}

function step(world: World) {
  world.grid.clear();
  for (const e of world.enemies) if (!e.dead) world.grid.insert(e);
  updateEnemies(world, DT);
  world.time += DT;
}

describe('the High Council engages you in melee, as D2 1.14d does (HOR-3966)', () => {
  test('its rolls are monstats aip1 (engage), aip5 (lightning from afar), aip6 (disengage) and aip7 (lightning engaged)', () => {
    expect(COUNCIL_AIP).toEqual({ engage: 1, shoot: 5, disengage: 6, lightning: 7 });
  });

  test('engaged, it never heals, however hurt it is, and swings at you', () => {
    const world = worldOf();
    // Never disengaging: what it does engaged, for 30 s.
    const e = councilMember(world, 0, 0.3, AIP.map((v, i) => (i === COUNCIL_AIP.disengage - 1 ? 0 : v)));
    const life = e.life;
    let swings = 0;
    for (let t = 0; t < 30; t += DT) {
      // Held beside her, whatever its swings' lunges and the shoving do.
      e.x = e.radius + world.player.radius;
      e.y = 0;
      step(world);
      expect(e.skill).not.toBe('heal');
      if (e.mode === 'attack' && e.attack?.mode === 'A1' && e.modeTime === 0) swings++;
    }
    expect(councilEngaged(e)).toBe(true);
    expect(e.life).toBe(life);
    expect(swings).toBeGreaterThan(10);
  });

  test("on D2's rolls it heals only while it isn't engaged, and never in your reach", () => {
    const world = worldOf();
    const e = councilMember(world, 0);
    let heals = 0;
    for (let t = 0; t < 120; t += DT) {
      const wasEngaged = councilEngaged(e);
      const wasNear = Math.hypot(e.x - world.player.x, e.y - world.player.y) <= e.radius + world.player.radius + 6;
      const healing = e.skill === 'heal';
      step(world);
      if (e.skill === 'heal' && !healing) {
        heals++;
        expect(wasEngaged).toBe(false);
        expect(wasNear).toBe(false);
      }
      // Hurt again, as her blows keep it.
      if (e.life > e.maxLife * HEAL_UNDER.council) e.life = e.maxLife * 0.3;
    }
    // Stepping back from her it heals now and then, as D2's does once it's out of melee.
    expect(heals).toBeGreaterThan(0);
  });

  test('disengaged and out of your reach, it heals itself as before (HOR-4056)', () => {
    const world = worldOf();
    const e = councilMember(world, 300);
    let healed = false;
    for (let t = 0; t < 2 && !healed; t += DT) {
      step(world);
      healed = e.life > e.maxLife * 0.3;
    }
    expect(councilEngaged(e)).toBe(false);
    expect(healed).toBe(true);
  });

  test("it engages on aip1% of its thinks in your reach and disengages on aip6% of its thinks engaged", () => {
    const trials = 4000;
    let engagedOn = 0;
    let disengagedOn = 0;
    for (let i = 0; i < trials; i++) {
      const world = worldOf();
      // No lightning in the way: the disengage roll alone.
      const e = councilMember(world, 0, 0.3, AIP.map((v, j) => (j === COUNCIL_AIP.lightning - 1 ? 0 : v)));
      step(world);
      if (!councilEngaged(e)) continue;
      engagedOn++;
      // Its swing done, it thinks again.
      Object.assign(e, { anim: null, mode: 'walk', attackCooldown: 0 });
      step(world);
      if (!councilEngaged(e)) disengagedOn++;
    }
    expect(engagedOn / trials).toBeCloseTo(AIP[COUNCIL_AIP.engage - 1] / 100, 1);
    expect(disengagedOn / engagedOn).toBeGreaterThan(0.05);
    expect(disengagedOn / engagedOn).toBeLessThan(0.11);
  });

  test('from afar, a think that neither heals nor shoots engages you on a fifth of them, less its shots in range', () => {
    const trials = 4000;
    const rate = (d: number) => {
      let engagedOn = 0;
      for (let i = 0; i < trials; i++) {
        const world = worldOf();
        // Its heal resting, its next shot not due: the think's roll alone.
        const e = councilMember(world, d);
        Object.assign(e, { aiTime: -5, skillCooldown: 99 });
        step(world);
        if (councilEngaged(e)) engagedOn++;
      }
      return engagedOn / trials;
    };
    // Beyond its lightning's range: D2's 20%.
    expect(Math.abs(rate(600) - (1 - COUNCIL_WALK_UP))).toBeLessThan(0.025);
    // In its range it shoots on aip5% (75%) of them first: 5%.
    expect(Math.abs(rate(250) - (1 - COUNCIL_WALK_UP) * (1 - AIP[COUNCIL_AIP.shoot - 1] / 100))).toBeLessThan(0.015);
  });
});

// HOR-4770: out of your reach a Council Member healed himself 35% of his life every 5-8 s under 70%, so a lone one
// (Maffer Dragonhand at Terror 15) ran off and healed back faster than a ranged hero wore him down. Each heal on himself
// is half the one before (35%, 17.5%, 8.75%...), so he always goes down; his heals on the others stay whole.
describe('a Council Member heals himself half as much each time (HOR-4770)', () => {
  /** The life share each of `e`'s heals gave `target` over `seconds`, both held far off, `target` hurt to 30% after each. */
  function heals(world: World, e: Enemy, target: Enemy, seconds: number) {
    const gains: number[] = [];
    for (let t = 0; t < seconds; t += DT) {
      // Held far off, so neither closes in on her.
      for (const [m, y] of [[e, 0], [target, 40]] as const) Object.assign(m, { x: 300 + m.radius + world.player.radius, y });
      const before = target.life;
      step(world);
      if (target.life > before) {
        gains.push(Math.round(((target.life - before) / target.maxLife) * 1e4) / 1e4);
        target.life = target.maxLife * 0.3;
      }
    }
    return gains;
  }

  test('35%, then 17.5%, then 8.75% of his life', () => {
    const world = worldOf();
    const e = councilMember(world, 300);
    expect(heals(world, e, e, 120).slice(0, 3)).toEqual([0.35, 0.175, 0.0875]);
  });

  test('another monster he heals gets 35% each time', () => {
    const world = worldOf();
    const e = councilMember(world, 300, 1);
    const other = dummy(0, 0);
    other.life = other.maxLife * 0.3;
    world.enemies.push(other);
    const gains = heals(world, e, other, 120);
    expect(gains.length).toBeGreaterThanOrEqual(3);
    for (const g of gains) expect(g).toBe(0.35);
  });
});
