// HOR-2581: a skill modifier's shared effects (skillMods.ts), each where the game deals with that part of a skill: its
// hits' damage and element, its recharge, its rings' and fires' size, its projectiles' Split and Ricochet. Played on
// the Sorceress's own skills with test options, as updateSkills casts them.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { attackFor, build, castFor, castOnce, castWorld, dummy, type Dummy } from './castWorld.ts';
import { defineMods, modOf, SKILL_MODS, type ModEffects } from '../src/game/skillMods.ts';
import { asBlow, pull, takeHit } from '../src/game/combat.ts';
import { struckBy } from '../src/game/deathCause.ts';
import { runTimers, spawnZone, updateZones } from '../src/game/effects.ts';
import { kitFor, type SkillId } from '../src/game/classes/index.ts';
import { strikeStats } from '../src/game/strikes.ts';
import type { Projectile } from '../src/game/types.ts';
import { drawFrom, seedRandom } from './random.ts';

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

/** The world after one cast of `id` at its level, with `effects` turned on for it (none when unset). */
function cast(id: SkillId, level: number, enemies: Dummy[], effects?: ModEffects) {
  const world = castWorld('sorceress', enemies);
  if (effects) {
    defineMods(id, [{ id: 'test', name: 'Test', describe: '', lean: 'even', effects }]);
    world.player.skillMods = { [id]: 'test' };
  }
  castOnce(world, build({ [id]: level }), id);
  return world;
}

// Every roll from a seed (HOR-3659): a kill now and then rolled an item drop, whose floor label wants a canvas Node
// hasn't got, and Ice Arrow's Shatter failed one run in eight on it. The same rolls each run.
beforeEach(() => seedRandom(2581));

// The table's own options, put back after each test's.
const table = { ...SKILL_MODS };
afterEach(() => {
  for (const key of Object.keys(SKILL_MODS)) delete SKILL_MODS[key];
  Object.assign(SKILL_MODS, table);
});

describe('skill modifiers', () => {
  test('a damage cost takes its share off every hit of its skill', () => {
    const plain = dummy(120, 0);
    cast('fireBolt', 5, [plain]);
    const halved = dummy(120, 0);
    cast('fireBolt', 5, [halved], { damage: 0.5 });
    expect(plain.hits.length).toBeGreaterThan(0);
    expect(sum(halved.hits)).toBeCloseTo(sum(plain.hits) / 2, 5);
  });

  test('a conversion lets a fire skill hurt a fire immune with its other element', () => {
    const immune = () => Object.assign(dummy(120, 0), { resists: { fire: 100 } });
    const plain = immune();
    cast('fireBolt', 5, [plain]);
    const frostfire = immune();
    cast('fireBolt', 5, [frostfire], { convert: { to: 'cold', share: 0.5 } });
    const open = dummy(120, 0);
    cast('fireBolt', 5, [open]);
    expect(sum(plain.hits)).toBe(0);
    expect(sum(frostfire.hits)).toBeCloseTo(sum(open.hits) / 2, 5);
  });

  test("a wider area reaches a monster past the ring's edge", () => {
    // The nearest a monster stands past Nova's reach, in 20 px steps, with one beside her to cast at.
    let edge = 0;
    for (let d = 40; d < 600 && !edge; d += 20) {
      const e = dummy(d, 0);
      cast('nova', 5, [dummy(30, 0), e]);
      if (!e.hits.length) edge = d;
    }
    expect(edge).toBeGreaterThan(0);
    const past = dummy(edge, 0);
    cast('nova', 5, [dummy(30, 0), past], { area: 2 });
    expect(past.hits.length).toBeGreaterThan(0);
  });

  test('a slower recharge casts less often', () => {
    const casts = (effects?: ModEffects) => {
      const e = dummy(120, 0);
      const world = castWorld('sorceress', [e]);
      if (effects) {
        defineMods('fireBolt', [{ id: 'test', name: 'Test', describe: '', lean: 'even', effects }]);
        world.player.skillMods = { fireBolt: 'test' };
      }
      castFor(world, build({ fireBolt: 5 }), 6);
      return e.hits.length;
    };
    expect(casts({ cooldown: 2 })).toBeLessThan(casts() * 0.7);
  });

  test('Split sends pieces on past the monster it hit', () => {
    // A monster in front, and one behind it out of the bolt's line but in its pieces' fan.
    const ahead = () => [dummy(80, 0), dummy(150, 30, 10)];
    const plain = ahead();
    cast('fireBolt', 1, plain);
    const split = ahead();
    cast('fireBolt', 1, split, { split: { into: 3, share: 0.4 } });
    expect(plain[1].hits).toHaveLength(0);
    expect(split[1].hits.length).toBeGreaterThan(0);
    expect(split[1].hits[0]).toBeCloseTo(plain[0].hits[0] * 0.4, 5);
  });

  test('Ricochet flies on to the nearest monster the shot has not hit', () => {
    const pair = () => [dummy(120, 0), dummy(120, 150)];
    const plain = pair();
    cast('iceBlast', 1, plain);
    const bounced = pair();
    cast('iceBlast', 1, bounced, { ricochet: { bounces: 2, falloff: 0.7 } });
    expect(plain[1].hits).toHaveLength(0);
    expect(bounced[1].hits.length).toBeGreaterThan(0);
  });
});

describe('the engine pieces skill modifiers share (HOR-2581)', () => {
  test('ground that follows a unit, ground that moves on, and ground that acts once on each monster that steps in', () => {
    const a = dummy(40, 0);
    const world = castWorld('sorceress', [a]);
    world.grid.insert(a);
    const carried = spawnZone(world, 0, 0, 20, 0, 5, undefined, { follow: world.player });
    const rolling = spawnZone(world, 0, 0, 20, 0, 5, undefined, { vx: 60, vy: 0 });
    const touched: unknown[] = [];
    spawnZone(world, 40, 0, 30, 0, 5, undefined, { touch: (_w, e) => touched.push(e) });
    world.player.x = 100;
    for (let i = 0; i < 30; i++) updateZones(world, 1 / 30);
    expect(carried.x).toBe(100);
    expect(rolling.x).toBeCloseTo(60, 5);
    expect(touched).toEqual([a]);
  });

  test('a pull draws a monster toward a spot, no further, and an act boss holds', () => {
    const e = dummy(100, 0);
    const world = castWorld('sorceress', [e]);
    pull(world, e, { x: 0, y: 0 }, 30);
    expect(e.x).toBeCloseTo(70, 5);
    pull(world, e, { x: 0, y: 0 }, 500);
    expect(e.x).toBeCloseTo(0, 5);
    const boss = Object.assign(dummy(100, 0), { rank: 'actBoss' as const });
    pull(world, boss, { x: 0, y: 0 }, 30);
    expect(boss.x).toBe(100);
  });

  test('a hit that lands calls her struck hooks with what it took and who struck', () => {
    const e = dummy(20, 0);
    const world = castWorld('sorceress', [e]);
    Object.assign(world.player, { life: 1000, maxLife: 1000 });
    const heard: [number, unknown][] = [];
    world.player.onStruck = { test: (_w, taken, _el, by) => heard.push([taken, by]) };
    struckBy(e);
    takeHit(world, 50);
    expect(heard).toHaveLength(1);
    expect(heard[0][0]).toBeGreaterThan(0);
    expect(heard[0][1]).toBe(e);
  });
});

describe("the classes' options (HOR-2581)", () => {
  test('every skill of a class built so far has three, each id once (Taunt and Holy Shield two)', () => {
    for (const cls of ['sorceress', 'amazon', 'assassin', 'barbarian', 'druid', 'necromancer', 'paladin'] as const) {
      for (const id of Object.keys(kitFor(cls)!.skills)) {
        const ids = (SKILL_MODS[id] ?? []).map((o) => o.id);
        expect(ids, `${cls} ${id}`).toHaveLength(id === 'taunt' || id === 'holyShield' ? 2 : 3);
        expect(new Set(ids).size, `${cls} ${id}`).toBe(ids.length);
      }
    }
  });

  /** One cast of the Amazon's `id` with `option` on (none when null), at a pack of dummies: what each took. */
  const amazonCast = (id: SkillId, option: string | null, pack: Dummy[], level = 8) => {
    const world = castWorld('amazon', pack);
    if (option) world.player.skillMods = { [id]: option };
    castOnce(world, build({ [id]: level }), id);
    return pack.map((e) => sum(e.hits));
  };

  test("Multiple Shot's Ring reaches a monster behind her that its fan never does", () => {
    // Ten arrows at level 7: one flies straight back.
    const pair = () => [dummy(120, 0), dummy(-120, 0)];
    expect(amazonCast('multipleShot', null, pair(), 7)[1]).toBe(0);
    expect(amazonCast('multipleShot', 'ring', pair(), 7)[1]).toBeGreaterThan(0);
  });

  test("Power Strike's Arc leaps from its mark to the nearest other", () => {
    const pair = () => [dummy(40, 0), dummy(120, 0)];
    expect(amazonCast('powerStrike', null, pair())[1]).toBe(0);
    expect(amazonCast('powerStrike', 'arc', pair())[1]).toBeGreaterThan(0);
  });

  test("an Assassin trap deals as its skill, so its skill's option reaches it", () => {
    const player = { skillMods: { chargedBoltSentry: 'legion', deathSentry: 'pyre' } };
    expect(modOf(player, 'chargedBolt trap')?.id).toBe('legion');
    expect(modOf(player, 'death trap corpse')?.id).toBe('pyre');
    expect(modOf(player, 'lightning trap')).toBeNull();
  });

  /** How many hits one plain cast of `id` lands on a monster 100 in front. */
  const plainHits = (id: SkillId, level: number) => {
    const e = dummy(100, 0);
    amazonCast(id, null, [e], level);
    return e.hits.length;
  };

  test("Multiple Shot's Return passes through on the way out and comes back, each pass 65%", () => {
    // A monster in front takes each arrow that reaches it twice, out and back; one behind it, none a plain arrow spends
    // on the first.
    const plain = amazonCast('multipleShot', null, [dummy(100, 0)], 1);
    const back = [dummy(100, 0)];
    amazonCast('multipleShot', 'return', back, 1);
    expect(back[0].hits).toHaveLength(2 * plainHits('multipleShot', 1));
    expect(sum(back[0].hits)).toBeCloseTo(plain[0] * 2 * 0.65, 5);
    const pair = () => [dummy(100, 0), dummy(200, 0)];
    expect(amazonCast('multipleShot', null, pair(), 1)[1]).toBe(0);
    expect(amazonCast('multipleShot', 'return', pair(), 1)[1]).toBeGreaterThan(0);
  });

  test("Multiple Shot's Return turns past a target 400 away, and pierces every monster on the way back (HOR-3490)", () => {
    // It turned at about 243 whatever the target, so one 400 away was never hit. A big one: the fan's two arrows
    // straddle a small one that far.
    const far = [dummy(400, 0, 40)];
    amazonCast('multipleShot', 'return', far, 1);
    expect(far[0].hits).toHaveLength(2 * plainHits('multipleShot', 1));
    // A line of three: each takes every arrow out and back, where the way back stopped at the first it met.
    const line = [dummy(100, 0), dummy(160, 0), dummy(220, 0)];
    amazonCast('multipleShot', 'return', line, 1);
    for (const e of line) expect(e.hits).toHaveLength(2 * plainHits('multipleShot', 1));
  });

  test("Cold Arrow's Frostbite deals 40% more to a chilled monster, reading the one it hits as it hits it (HOR-3491)", () => {
    // Her Pierce sends the arrow aimed at the unchilled monster in front on into a chilled one behind it.
    const bite = (option: string | null) => {
      const pack = [dummy(80, 0), Object.assign(dummy(200, 0), { chilledFor: 99 })];
      const world = castWorld('amazon', pack);
      strikeStats(world.player).pierce = 1;
      if (option) world.player.skillMods = { coldArrow: option };
      castOnce(world, build({ coldArrow: 1 }), 'coldArrow');
      return pack.map((e) => sum(e.hits));
    };
    const [front, behind] = bite(null);
    const [biteFront, biteBehind] = bite('frostbite');
    expect(biteFront).toBeCloseTo(front * 0.8, 5);
    expect(biteBehind).toBeCloseTo(behind * 1.4, 5);
  });

  test("Cold Arrow's Rime Trail chills as long as the arrow's own chill, where it chilled a second (HOR-3517)", () => {
    // Normal's chill, undivided: Cold Arrow's at level 8 is 1.9 seconds.
    const world = castWorld('amazon', [dummy(400, 0)]);
    world.player.skillMods = { coldArrow: 'rimeTrail' };
    castFor(world, build({ coldArrow: 8 }), 0.3);
    const patch = world.zones.find((z) => !z.dead)!;
    const walker = dummy(patch.x, patch.y + 10, 4);
    world.enemies.push(walker);
    world.grid.clear();
    for (const e of world.enemies) if (!e.dead) world.grid.insert(e);
    updateZones(world, 1 / 60);
    expect(walker.chilledFor).toBeCloseTo(1.9, 5);
  });

  test("Ice Arrow's Shatter bursts a frozen monster it kills once, not again as it thaws", () => {
    // Its arrows land together: the first freezes it, the next kills it.
    const one = [dummy(60, 0)];
    amazonCast('iceArrow', 'shatter', one, 1);
    const target = dummy(60, 0);
    target.life = one[0].hits[0] * 1.5;
    const world = castWorld('amazon', [target]);
    world.player.skillMods = { iceArrow: 'shatter' };
    const seen = new Set<Projectile>();
    let shards = 0;
    castFor(world, build({ iceArrow: 1 }), 0.8, (w) => {
      for (const p of w.projectiles) {
        if (seen.has(p)) continue;
        seen.add(p);
        if (p.life <= 0.35) shards++;
      }
    });
    expect(target.dead).toBe(true);
    expect(shards).toBe(4);
  });

  test("Freezing Arrow's Focused freezes all its tighter burst reaches", () => {
    // The arrows burst on the monster in front; one behind stands just inside the tighter burst.
    const frozen = (option: string | null) => {
      const behind = dummy(224, 0);
      const world = castWorld('amazon', [dummy(150, 0), behind]);
      if (option) world.player.skillMods = { freezingArrow: option };
      // Ice Arrow's hold puts back each frame a monster frozen solid: a nudge that's undone.
      let held = false;
      let nudged = 0;
      castFor(world, build({ freezingArrow: 1 }), 0.6, () => {
        if (behind.y !== nudged) held = true;
        behind.y = nudged += 0.001;
      });
      return { hit: behind.hits.length > 0, held };
    };
    expect(frozen(null)).toEqual({ hit: true, held: false });
    expect(frozen('focused')).toEqual({ hit: true, held: true });
  });

  test("gear's Fires Magic Arrows (the plain Attack's, HOR-5935) deals as its own, so Magic Arrow's Volley never lowers it", () => {
    const proc = (option: string | null) => {
      const e = dummy(120, 0);
      const world = castWorld('amazon', [e]);
      strikeStats(world.player).magicArrows = 8;
      if (option) world.player.skillMods = { magicArrow: option };
      drawFrom(Math.random).mockReturnValue(0.5);
      attackFor(world);
      vi.restoreAllMocks();
      return e.hits[1];
    };
    expect(proc(null)).toBeGreaterThan(0);
    expect(proc('volley')).toBeCloseTo(proc(null), 6);
  });

  test("Impale's Slayer strikes a boss harder and a plain monster softer", () => {
    const boss = () => [Object.assign(dummy(40, 0), { rank: 'boss' as const })];
    const plain = () => [dummy(40, 0)];
    expect(amazonCast('impale', 'slayer', boss())[0]).toBeGreaterThan(amazonCast('impale', null, boss())[0]);
    expect(amazonCast('impale', 'slayer', plain())[0]).toBeLessThan(amazonCast('impale', null, plain())[0]);
  });
});

describe("the Barbarian's options do what they say (HOR-2581 review)", () => {
  /** Frames of game time with nothing cast: timers, and his upkeep with them. */
  const tick = (world: ReturnType<typeof castWorld>, seconds: number) => {
    for (let t = 0; t < seconds; t += 1 / 60) {
      world.grid.clear();
      for (const e of world.enemies) if (!e.dead) world.grid.insert(e);
      world.time += 1 / 60;
      runTimers(world);
    }
  };
  /** A world with the Barbarian and `pack`, `option` on for `id`. */
  const barbarian = (id: SkillId, option: string | null, pack: Dummy[]) => {
    const world = castWorld('barbarian', pack);
    if (option) world.player.skillMods = { [id]: option };
    // His Strength from the start, as a run sets him up: not from his kit's first update, after the first cast.
    kitFor('barbarian')!.setUp!(world);
    return world;
  };
  const champion = (x: number, y: number) => Object.assign(dummy(x, y), { rank: 'champion' as const });

  test("Earthsplit cracks once every third swing that lands, at the cast's blow, its synergy in", () => {
    const near = dummy(40, 0);
    const far = dummy(160, 0);
    const world = barbarian('doubleSwing', 'earthsplit', [far]);
    const learned = build({ doubleSwing: 5, bash: 5 });
    // Tries with no one in reach count for nothing.
    expect(castOnce(world, learned, 'doubleSwing', 0.5)).toBe(false);
    world.enemies.push(near);
    castOnce(world, learned, 'doubleSwing', 1);
    castOnce(world, learned, 'doubleSwing', 1);
    expect(far.hits).toHaveLength(0);
    castOnce(world, learned, 'doubleSwing', 1);
    expect(far.hits).toHaveLength(1);
    // A full blow, where the swings are -15%: Bash's synergy in as he cast it.
    expect(far.hits[0]).toBeCloseTo(near.hits[0] / 0.85, 5);
  });

  test('Headsman strikes each monster by its own rank: a champion harder, the plain one beside it softer', () => {
    const hits = (option: string | null) => {
      const pack = [champion(40, 0), dummy(40, 12)];
      castOnce(barbarian('doubleSwing', option, pack), build({ doubleSwing: 5 }), 'doubleSwing');
      return pack.map((e) => sum(e.hits));
    };
    const [plainBoss, plainRest] = hits(null);
    const [boss, rest] = hits('headsman');
    expect(plainRest).toBeGreaterThan(0);
    expect(boss / plainBoss).toBeCloseTo(1.35, 5);
    expect(rest / plainRest).toBeCloseTo(0.75, 5);
  });

  test("Fixation's bonus goes on its mark alone, and a try with no one in reach keeps it", () => {
    const mark = champion(40, 0);
    const other = dummy(40, 12);
    const world = barbarian('frenzy', 'fixation', [mark, other]);
    const learned = build({ frenzy: 1 });
    castOnce(world, learned, 'frenzy', 1);
    const first = mark.hits[0];
    const beside = other.hits[0];
    castOnce(world, learned, 'frenzy', 1);
    // Away a while: the tries that find no one don't reset it.
    const [mx, ox] = [mark.x, other.x];
    mark.x = other.x = 900;
    castOnce(world, learned, 'frenzy', 0.5);
    mark.x = mx;
    other.x = ox;
    const was = mark.hits.length;
    const wasOther = other.hits.length;
    castOnce(world, learned, 'frenzy', 1);
    // Two swings at it before: +8%. The monster beside it takes its cleave as ever.
    expect(mark.hits[was] / first).toBeCloseTo(1.08, 5);
    expect(other.hits[wasOther]).toBeCloseTo(beside, 5);
  });

  test('War Banner lends its life as he steps back within its reach, without healing him', () => {
    const world = barbarian('battleOrders', 'warBanner', [dummy(120, 0)]);
    castOnce(world, build({ battleOrders: 1 }), 'battleOrders', 0.2);
    const { player } = world;
    const full = player.maxLife;
    player.x = 400;
    tick(world, 0.1);
    expect(player.maxLife).toBeLessThan(full);
    player.life = player.maxLife / 2;
    const life = player.life;
    player.x = 0;
    tick(world, 0.1);
    expect(player.maxLife).toBe(full);
    expect(player.life).toBe(life);
  });

  test("an option changed while Battle Orders is up takes over at once, giving back no life it didn't lend", () => {
    const world = barbarian('battleOrders', null, [dummy(120, 0)]);
    castOnce(world, build({ battleOrders: 1 }), 'battleOrders', 0.2);
    const { player } = world;
    const full = player.maxLife;
    // Bloodlust lends none.
    player.skillMods = { battleOrders: 'bloodlust' };
    tick(world, 0.1);
    expect(player.maxLife).toBeLessThan(full);
    player.life = player.maxLife / 2;
    const life = player.life;
    player.skillMods = {};
    tick(world, 0.1);
    expect(player.maxLife).toBe(full);
    expect(player.life).toBe(life);
  });

  test('Spikes answers a melee blow once, and no missile', () => {
    const e = dummy(40, 0);
    const world = barbarian('shout', 'spikes', [e]);
    castOnce(world, build({ shout: 5 }), 'shout', 0.2);
    Object.assign(world.player, { life: 1e6, maxLife: 1e6 });
    struckBy(e);
    asBlow('melee', () => {
      takeHit(world, 20);
      takeHit(world, 20, false, 'fire');
    });
    expect(e.hits).toHaveLength(1);
    asBlow('missile', () => takeHit(world, 20));
    takeHit(world, 20);
    expect(e.hits).toHaveLength(1);
  });

  test("Roar's second ring stuns too", () => {
    const e = dummy(60, 0);
    const world = barbarian('warCry', 'roar', [e]);
    // The first ring's stun is over by 0.75s; the second's, half as long, holds it on.
    castOnce(world, build({ warCry: 1 }), 'warCry', 0.75);
    expect(e.hits).toHaveLength(2);
    e.x += 5;
    tick(world, 1 / 60);
    expect(e.x).toBe(60);
  });

  test('Cower holds monsters as fear does: never an act boss', () => {
    const pack = Array.from({ length: 8 }, (_, i) => dummy(30 + 5 * i, 0));
    const boss = Object.assign(pack[7], { rank: 'actBoss' as const });
    const world = barbarian('howl', 'cower', pack);
    world.player.life = world.player.maxLife * 0.3;
    expect(castOnce(world, build({ howl: 5 }), 'howl', 0.2)).toBe(true);
    pack[0].x += 5;
    boss.x += 5;
    tick(world, 1 / 60);
    expect(pack[0].x).toBe(30);
    expect(boss.x).toBe(70);
  });

  test('Concussion strikes the 3 nearest round its mark though the blow kills it', () => {
    // Seeded: the kill can drop an item, whose label needs a canvas the test hasn't.
    seedRandom(1);
    const mark = dummy(40, 0);
    Object.defineProperty(mark, 'life', { value: 1, writable: true, configurable: true });
    const round = [dummy(60, 0), dummy(40, 20), dummy(40, -20)];
    castOnce(barbarian('stun', 'concussion', [mark, ...round]), build({ stun: 5 }), 'stun');
    expect(mark.dead).toBe(true);
    for (const e of round) expect(e.hits.length).toBeGreaterThan(0);
  });

  test("Leap's Rumble throws them back as the landing always has", () => {
    const at = () => [dummy(150, 0), dummy(170, 10)];
    const landed = (option: string | null) => {
      const pack = at();
      castOnce(barbarian('leap', option, pack), build({ leap: 5 }), 'leap', 1.5);
      return pack.map((e) => Math.round(e.x));
    };
    const plain = landed(null);
    expect(plain).not.toEqual(at().map((e) => e.x));
    expect(landed('rumble')).not.toEqual(at().map((e) => e.x));
    expect(landed('hammerfall')).toEqual(at().map((e) => e.x));
  });

  test("Return's axes, spent by what they meet on the way out, still fly back", () => {
    const line = [dummy(60, 0), dummy(75, 0), dummy(90, 0)];
    castOnce(barbarian('doubleThrow', 'return', line), build({ doubleThrow: 1 }), 'doubleThrow', 1.5);
    // Both axes out through all three, and back through the farthest first.
    expect(line[2].hits).toHaveLength(4);
  });
});
