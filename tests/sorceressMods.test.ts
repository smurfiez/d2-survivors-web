// HOR-2581: the Sorceress's skill modifier options do what their text says, as the option review found they didn't:
// Icicle's narrower burst, Echo's second ring with the cast's synergies, the toughest monster in reach past the nearest
// eight, all of Shower's meteors, Brittle's bonus gone with the thaw and back after a curse, Duel by the monster its bolt
// hits, Frost Lance's bolt without a crit or a Pierce chance, and Reactive answering a blow and nothing else.
import { drawFrom } from './random.ts';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { build, castOnce, castWorld, dummy, type Dummy } from './castWorld.ts';
import { curse } from '../src/game/afflictions.ts';
import { runTimers, updateProjectiles, updateZones } from '../src/game/effects.ts';
import { strikeStats } from '../src/game/strikes.ts';
import { kitFor, type SkillId } from '../src/game/classes/index.ts';
import type { HostileMissile, World } from '../src/game/types.ts';

afterEach(() => vi.restoreAllMocks());

const DT = 1 / 60;
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const boss = (x: number, y: number) => Object.assign(dummy(x, y), { rank: 'boss' as const });

/** One cast of the Sorceress's `id` with `option` on (none when null) and `others` learned beside it: the world after. */
function sorceressCast(id: SkillId, option: string | null, pack: Dummy[], others: Partial<Record<SkillId, number>> = {}, seconds = 3) {
  const world = castWorld('sorceress', pack);
  if (option) world.player.skillMods = { [id]: option };
  castOnce(world, build({ [id]: 1, ...others }), id, seconds);
  return world;
}

/** Runs the world's projectiles and the Sorceress's own update (her frozen monsters) for `seconds`. */
function run(world: World, seconds: number) {
  const update = kitFor('sorceress')!.update!;
  for (let t = 0; t < seconds; t += DT) {
    world.grid.clear();
    for (const e of world.enemies) if (!e.dead) world.grid.insert(e);
    updateProjectiles(world, DT);
    update(world, DT);
    world.time += DT;
  }
}

describe("the Sorceress's options do what they say (HOR-2581)", () => {
  test("Glacial Spike's Icicle bursts in a 30 radius: a monster the plain burst reaches is past it", () => {
    // Both spikes burst on the first monster; the second stands 65 past where they burst.
    const line = () => [dummy(120, 0), dummy(165, 0)];
    const plain = line();
    sorceressCast('glacialSpike', null, plain);
    const icicle = line();
    sorceressCast('glacialSpike', 'icicle', icicle);
    expect(plain[1].hits.length).toBeGreaterThan(0);
    expect(icicle[1].hits).toHaveLength(0);
    expect(sum(icicle[0].hits)).toBeCloseTo(sum(plain[0].hits) * 1.15, 5);
  });

  test("Frost Nova's Echo rings again at 60% of the cast's hit, its synergies in it", () => {
    const e = dummy(40, 0);
    sorceressCast('frostNova', 'echo', [e], { blizzard: 1, frozenOrb: 1 });
    expect(e.hits).toHaveLength(2);
    expect(e.hits[1]).toBeCloseTo(e.hits[0] * 0.6, 5);
  });

  test("Lightning's Thunderbolt and Meteor's Comet find the boss behind nine nearer monsters", () => {
    const pack = () => [...Array.from({ length: 9 }, (_, i) => dummy(60 + i * 10, -150 + i * 30)), boss(330, 0)];
    const struck = sorceressCast('lightning', 'thunderbolt', pack());
    expect((struck.enemies.at(-1) as Dummy).hits.length).toBeGreaterThan(0);
    const comet = sorceressCast('meteor', 'comet', pack());
    expect((comet.enemies.at(-1) as Dummy).hits.length).toBeGreaterThan(0);
  });

  test("Meteor's Shower drops one meteor on each of up to 12 monsters, none round a lone one", () => {
    // Each meteor leaves its burning ground (spawnZone) as it lands.
    const few = sorceressCast('meteor', 'shower', [dummy(150, 0), dummy(150, 60), dummy(150, -60)], {}, 1);
    expect(few.zones).toHaveLength(3);
    const many = sorceressCast('meteor', 'shower', Array.from({ length: 16 }, (_, i) => dummy(120 + (i % 4) * 30, (Math.floor(i / 4) - 2) * 30)), {}, 1);
    expect(many.zones).toHaveLength(12);
  });

  test("Frozen Armor's Brittle leaves no guard behind when it thaws, a curse laid meanwhile kept", () => {
    const e = dummy(20, 0);
    const w = castWorld('sorceress', [e]);
    w.player.skillMods = { frozenArmor: 'brittle' };
    castOnce(w, build({ frozenArmor: 8 }), 'frozenArmor', DT * 2);
    e.mode = 'attack';
    drawFrom(Math.random).mockReturnValue(0.99);
    expect(w.player.avoidHit!(w, 100)).toBe(false);
    expect(e.damageTaken).toBeCloseTo(1.25, 5);
    // A curse sets the guard afresh (afflictions.ts guard): Brittle's goes back on top of it.
    curse(w, e, 0.5, 60);
    run(w, DT);
    expect(e.damageTaken).toBeCloseTo(1.5 * 1.25, 5);
    run(w, 10);
    expect(e.damageTaken).toBeCloseTo(1.5, 5);
  });

  test("Chilling Armor's Duel bolt deals by the monster it hits, a boss past where it aimed", () => {
    /** What a boss straight back along a shot's way takes from the bolt back, past the range it aims in. */
    const boltOn = (option: string | null) => {
      const b = boss(480, 0);
      const w = castWorld('sorceress', [b]);
      if (option) w.player.skillMods = { chillingArmor: option };
      castOnce(w, build({ chillingArmor: 1 }), 'chillingArmor', DT * 2);
      drawFrom(Math.random).mockReturnValue(0.99);
      // A missile over her, flying in from the boss's side.
      w.hostiles.push({ x: 0, y: 0, vx: -200, vy: 0, radius: 5, dead: false } as unknown as HostileMissile);
      w.player.avoidHit!(w, 100);
      w.hostiles.length = 0;
      run(w, 1.5);
      vi.restoreAllMocks();
      return sum(b.hits);
    };
    const plain = boltOn(null);
    expect(plain).toBeGreaterThan(0);
    expect(boltOn('duel')).toBeCloseTo(plain * 2.5, 5);
  });

  test("Ice Bolt's Frost Lance never passes a monster and never crits, as the plain bolt", () => {
    const line = () => [dummy(100, 0), dummy(160, 0)];
    const lance = line();
    const world = castWorld('sorceress', lance);
    world.player.skillMods = { iceBolt: 'frostLance' };
    Object.assign(strikeStats(world.player), { pierce: 1, crit: 1 });
    castOnce(world, build({ iceBolt: 1 }), 'iceBolt');
    const plain = [dummy(100, 0)];
    sorceressCast('iceBolt', null, plain);
    expect(lance[1].hits).toHaveLength(0);
    expect(lance[0].hits).toHaveLength(1);
    expect(lance[0].hits[0]).toBeCloseTo(plain[0].hits[0] * 1.1, 5);
  });

  test('Reactive answers a blow once, never an aura tick or a death blast', () => {
    const e = dummy(40, 0);
    const w = castWorld('sorceress', [e]);
    w.player.skillMods = { frozenArmor: 'reactive' };
    castOnce(w, build({ frozenArmor: 1 }), 'frozenArmor', DT * 2);
    const hook = w.player.onStruck!.sorceressArmor;
    hook(w, 10, 'fire', null, null);
    hook(w, 10, null, e, { kind: 'melee', first: false });
    expect(e.chilledFor).toBe(0);
    hook(w, 10, null, e, { kind: 'melee', first: true });
    expect(e.chilledFor).toBeGreaterThan(0);
  });
});

describe("the Sorceress's options after the modifier audit (docs/audits/2026-10-26-skill-modifiers.md)", () => {
  test("Chain Lightning's Tether holds the boss in reach, past nearer monsters (HOR-3489)", () => {
    // The boss stands further than a chain's 170 from the others: only the held bolt reaches it.
    const pack = [dummy(100, 0), dummy(100, 40), boss(420, 0)];
    sorceressCast('chainLightning', 'tether', pack);
    expect(pack[2].hits).toHaveLength(5);
  });

  test("Chain Lightning's Tether moves on to the toughest left when the one it holds dies (HOR-3489)", () => {
    // A champion it holds, dying after its second strike, and a monster a chain can't reach from it.
    const champion = Object.assign(dummy(100, 0), { rank: 'champion' as const });
    const other = dummy(100, 300);
    const world = castWorld('sorceress', [champion, other]);
    world.player.skillMods = { chainLightning: 'tether' };
    castOnce(world, build({ chainLightning: 1 }), 'chainLightning', 0.15);
    expect(champion.hits).toHaveLength(2);
    champion.dead = true;
    for (let t = 0; t < 1; t += DT) {
      world.time += DT;
      runTimers(world);
    }
    expect(other.hits).toHaveLength(3);
  });

  test("Ice Bolt's Return turns past a target 400 away, hitting it out and back (HOR-3490)", () => {
    // It turned at about 224 whatever the target, so one 400 away was never hit.
    const far = [dummy(400, 0)];
    sorceressCast('iceBolt', 'return', far);
    expect(far[0].hits).toHaveLength(2);
    // A near one still sees it turn where it did, far past it.
    const near = [dummy(100, 0), dummy(200, 0)];
    sorceressCast('iceBolt', 'return', near);
    expect(near[1].hits).toHaveLength(2);
  });

  test("Blizzard's Mantle waits for a monster inside its 90 radius (HOR-3495)", () => {
    const castAt = (option: string | null, x: number) => {
      const e = dummy(x, 0);
      const world = castWorld('sorceress', [e]);
      if (option) world.player.skillMods = { blizzard: option };
      return { cast: castOnce(world, build({ blizzard: 1 }), 'blizzard'), hits: e.hits.length };
    };
    expect(castAt(null, 300).cast).toBe(true);
    expect(castAt('mantle', 300)).toEqual({ cast: false, hits: 0 });
    const near = castAt('mantle', 60);
    expect(near.cast).toBe(true);
    expect(near.hits).toBeGreaterThan(0);
  });

  test("Static Field's Static Ground stays on her as she moves, and takes life off a monster that walks in there (HOR-3517)", () => {
    const world = castWorld('sorceress', [dummy(50, 0)]);
    world.player.skillMods = { staticField: 'staticGround' };
    castOnce(world, build({ staticField: 8 }), 'staticField', DT * 2);
    // She walks off a long way; a monster comes up to her there, far out of where she cast it.
    world.player.x = 1000;
    const late = dummy(1050, 0);
    world.enemies.push(late);
    for (let t = 0; t < 0.5; t += DT) {
      world.grid.clear();
      for (const e of world.enemies) if (!e.dead) world.grid.insert(e);
      updateZones(world, DT);
      world.time += DT;
    }
    expect(late.hits).toHaveLength(1);
  });
});
