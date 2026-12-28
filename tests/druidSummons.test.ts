// The Druid's summons and spirits by D2 1.14's skills.txt, monstats.txt and monlvl.txt (HOR-212): the Raven's flock,
// blows and attacks, the wolves' and the Grizzly's blows with Dire Wolf's and Grizzly's bonuses, their life by level,
// their attack times, the spirits' auras, and a minion that leaves after its last attack (minions.ts `hits`).
import { Container, Texture } from 'pixi.js';
import { describe, expect, test, vi } from 'vitest';
// skills.ts first, as the game loads it: the class modules wait on it.
import { SKILLS } from '../src/game/skills.ts';
import { LIFE_PER_HP } from '../src/game/bestiary.ts';
import { minionsOf, spawnMinion, updateMinions, type MinionDef } from '../src/game/minions.ts';
import type { Enemy, World } from '../src/game/types.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { newPlayer } from '../src/game/player.ts';
import { build, castFor, castWorld, dummy, type Dummy } from './castWorld.ts';
import type { Art } from '../src/game/art.ts';
import { ClassArtBank } from '../src/game/classes/art.ts';
import { linear } from '../src/game/classes/kit.ts';
import { gearSource } from '../src/game/gearHooks.ts';
import {
  BARBS_THORNS,
  BEAR_SPLASH,
  chainOf,
  CLEAVE,
  creeperLife,
  druid,
  D2_DIRE_WOLF,
  D2_GRIZZLY,
  D2_RAVEN,
  D2_SPIRIT_WOLF,
  DIRE_LIFE,
  DIRE_WOLVES,
  GRIZZLY_ATTACK,
  GRIZZLY_MIGHT,
  oakLife,
  PACK_BLOWS,
  packBeast,
  petLevel,
  petLife,
  RAVEN_ATTACK,
  ravenCap,
  ravenDamage,
  ravenHits,
  SPIRIT_WOLVES,
  spiritBoon,
  WOLF_ATTACK,
  WOLVERINE_DAMAGE,
  WOLVERINE_RATING,
} from '../src/game/classes/druid.ts';

/** Just what petLevel and packBeast read: the run's clock and the hero's level. */
const at = (minute: number, level: number) => ({ time: minute * 60, player: { level } }) as unknown as World;

describe("D2's damage columns at 20 points (skills.txt, HitShift 8)", () => {
  test('Raven 2-4, +1 a level: 3-5 at 3 points, 21-23 at 20', () => {
    expect(D2_RAVEN(3)).toBe(5);
    expect(D2_RAVEN(20)).toBe(22);
  });

  test('Summon Spirit Wolf 41-45, Summon Dire Wolf 69-74, Summon Grizzly 300-330', () => {
    expect(D2_SPIRIT_WOLF(20)).toBe(43);
    expect(D2_DIRE_WOLF(20)).toBe(71.5);
    expect(D2_GRIZZLY(20)).toBe(315);
  });

  test("Dire Wolf's life (+50%, +25% a level) and Grizzly's damage (+25%, +10% a level) at 20: +525% and +215%", () => {
    expect(DIRE_LIFE).toBeCloseTo(5.25);
    expect(GRIZZLY_MIGHT).toBeCloseTo(2.15);
  });
});

describe('the Raven (HOR-212)', () => {
  test('min(lvl, 5) ravens at the D2 level a level is worth: 3 at level 1, 5 from level 2', () => {
    expect([1, 2, 4, 8].map(ravenCap)).toEqual([3, 5, 5, 5]);
  });

  test('12 attacks, one more a D2 level (ln56), then it is gone: 14 at level 1, 31 at 8', () => {
    expect(ravenHits(1)).toBe(14);
    expect(ravenHits(8)).toBe(31);
  });

  test("a peck is D2's in this game's monster life: 20 at level 1, 88 at 8", () => {
    expect(ravenDamage(1)).toBe(5 * LIFE_PER_HP);
    expect(ravenDamage(8)).toBe(22 * LIFE_PER_HP);
  });
});

describe('the pack (HOR-212)', () => {
  test("D2's counts: five spirit wolves, three dire wolves", () => {
    expect(SPIRIT_WOLVES).toBe(5);
    expect(DIRE_WOLVES).toBe(3);
  });

  test("the cards' blows: a spirit wolf 172, a dire wolf 286, the Grizzly 315 × 3.15 × 4", () => {
    expect(PACK_BLOWS).toEqual({ spiritWolf: 172, direWolf: 286, grizzly: 3969 });
  });

  test("a beast's life is its monstats share of monlvl's L-HP at the hero's level, Dire Wolf's on top", () => {
    // monlvl L-HP at 20 is 73; a spirit wolf is 60-82% of it.
    expect(petLife(71, 20)).toBeCloseTo(0.71 * 73 * LIFE_PER_HP);
    // A level-30 hero 20 minutes in, above the monsters' 25: his summons stand at his level, as D2's do (HOR-450).
    const world = at(20, 30);
    expect(petLevel(world)).toBe(30);
    const alone = packBeast(world, 71, D2_SPIRIT_WOLF(20), { dire: false, grizzly: false, boost: 1 });
    const chain = packBeast(world, 71, D2_SPIRIT_WOLF(20), { dire: true, grizzly: true, boost: 1 });
    expect(alone.life).toBeCloseTo(0.71 * 134 * LIFE_PER_HP);
    expect(chain.life / alone.life).toBeCloseTo(1 + DIRE_LIFE);
    // Grizzly's damage rides beside the blow, for beastHit to add to Heart of Wolverine's (HOR-2253).
    expect(chain.damage).toBeCloseTo(alone.damage);
    expect([alone.might, chain.might]).toEqual([0, GRIZZLY_MIGHT]);
  });

  test("the summons' level never falls under the monsters' (a hero below them)", () => {
    // 15 minutes in, the monsters stand at item level 22 (items.ts itemLevelAt).
    expect(petLevel(at(15, 5))).toBe(22);
    expect(petLevel(at(0, 1))).toBe(1);
  });

  test("each attack is its A1 at animdata's rate and D2's aidel of 15 frames", () => {
    expect(RAVEN_ATTACK).toBeCloseTo((23 * 256) / 240 / 25 + 0.6);
    expect(WOLF_ATTACK).toBeCloseTo((13 * 256) / 176 / 25 + 0.6);
    expect(GRIZZLY_ATTACK).toBeCloseTo(13 / 25 + 0.6);
  });

  test("the evolved summons' cards say D2's counts and the spirits' auras", () => {
    const describe = (id: string) => (SKILLS[id as keyof typeof SKILLS].describe as (l: number) => string)(1);
    expect(describe('summonSpiritWolf')).toContain('Up to 5 spirit wolves');
    expect(describe('summonFenris')).toContain('Up to 3 dire wolves');
    expect(describe('summonGrizzly')).toContain('5 spirit wolves and 5 ravens');
    expect(describe('raven')).toBe('Up to 3 ravens peck at monsters 14 times each, for 20 damage.');
    expect(describe('oakSage')).toBe('The Oak Sage follows you, adding 40% maximum life.');
  });
});

describe('the spirits (HOR-212)', () => {
  test('Oak Sage: +30% maximum life, +5% a level: 40% at level 1, 125% at 8', () => {
    expect(oakLife(1)).toBeCloseTo(0.4);
    expect(oakLife(8)).toBeCloseTo(1.25);
  });

  test('Heart of Wolverine at 20: +153% damage and +158% Attack Rating; Barbs: 240% thorns', () => {
    expect(WOLVERINE_DAMAGE).toBeCloseTo(1.53);
    expect(WOLVERINE_RATING).toBeCloseTo(1.58);
    expect(BARBS_THORNS).toBeCloseTo(2.4);
  });
});

describe("a minion's attacks (minions.ts hits)", () => {
  test('it leaves after its last attack, once the swing plays out', () => {
    const target = { x: 30, y: 0, radius: 8, dead: false, rank: 'normal', damage: 0, type: { immune: [] } } as unknown as Enemy;
    const world = {
      time: 0,
      layer: new Container(),
      art: { projectiles: { default: Texture.EMPTY } },
      player: { x: 0, y: 0, radius: 10 },
      grid: { query: (_x: number, _y: number, _r: number, each: (e: Enemy) => void) => each(target) },
    } as unknown as World;
    let landed = 0;
    const def: MinionDef = { group: 'test', anims: null, life: 10, speed: 0, radius: 8, damage: 1, attackRate: 0.2, reach: 40, hits: 3, strike: () => landed++ };
    spawnMinion(world, def, 0, 0);
    for (let i = 0; i < 200 && minionsOf(world, 'test').length; i++) {
      world.time += 0.05;
      updateMinions(world, 0.05);
    }
    expect(landed).toBe(3);
    expect(minionsOf(world, 'test')).toHaveLength(0);
  });
});

describe('the pack in a fight (HOR-2273)', () => {
  /** A Grizzly's pack raised beside him in a world of `enemies`, and the world. */
  const raised = (enemies: Dummy[], skills: Parameters<typeof build>[0] = { summonGrizzly: 1 }) => {
    const world = castWorld('druid', enemies);
    castFor(world, build(skills), 6);
    return world;
  };

  test("the Grizzly's swipe splashes CLEAVE of it on the monsters around its target, as the werebear's paw does", () => {
    const target = dummy(300, 0);
    const beside = dummy(300 + BEAR_SPLASH - 20, 0);
    const far = dummy(300 + BEAR_SPLASH + 60, 0);
    const world = raised([dummy(2000, 0)]);
    const [bear] = minionsOf(world, 'grizzly');
    world.enemies.push(target, beside, far);
    for (const e of world.enemies) world.grid.insert(e);
    expect(bear.def.strike).toBeDefined();
    bear.def.strike!(world, bear, target);
    expect(target.hits).toHaveLength(1);
    expect(target.hits[0]).toBeCloseTo(bear.damage);
    expect(beside.hits).toHaveLength(1);
    expect(beside.hits[0]).toBeCloseTo(bear.damage * CLEAVE);
    expect(far.hits).toEqual([]);
  });

  test("a wolf's bite sweeps CLEAVE of it through the monsters on that side of the wolf, as the werewolf's claws do", () => {
    const world = raised([dummy(2000, 0)]);
    const [wolf] = minionsOf(world, 'spiritWolf');
    wolf.x = 0;
    wolf.y = 500;
    const target = dummy(30, 500);
    const past = dummy(60, 500);
    const behind = dummy(-40, 500);
    world.enemies.push(target, past, behind);
    for (const e of world.enemies) world.grid.insert(e);
    wolf.def.strike!(world, wolf, target);
    expect(target.hits).toHaveLength(1);
    expect(target.hits[0]).toBeCloseTo(wolf.damage);
    expect(past.hits[0]).toBeCloseTo(wolf.damage * CLEAVE);
    expect(behind.hits).toEqual([]);
  });

  test("beside the Grizzly, Summon Dire Wolf's and Summon Spirit Wolf's casts keep Grizzly's damage on the wolves", () => {
    // Each card's cast set the pack to its own chain, every frame the pack was full: the last card's won, and held in
    // this order the wolves bit with Summon Spirit Wolf's, without Grizzly's +215% or Dire Wolf's life.
    const bites = (skills: Parameters<typeof build>[0]) => {
      const world = castWorld('druid', [dummy(2000, 0)]);
      const seen = new Set<number>();
      castFor(world, build(skills), 8, (w) => {
        if (w.time > 2) for (const m of minionsOf(w, 'spiritWolf')) seen.add(Math.round(m.damage));
      });
      return [...seen];
    };
    const alone = bites({ summonGrizzly: 1 });
    expect(alone).toHaveLength(1);
    expect(bites({ summonGrizzly: 1, summonFenris: 1, summonSpiritWolf: 1 })).toEqual(alone);
    expect(chainOf('spirit', 1, { held: [{ id: 'summonGrizzly', level: 1 }] } as unknown as World)).toMatchObject({ dire: true, grizzly: true });
  });
});

describe("gear's +skills past a skill's 8 (HOR-390)", () => {
  test('a Raven at 8 + 3 and 8 + 6 pecks harder and more often than at 8; still five of them', () => {
    expect(ravenDamage(11)).toBeGreaterThan(ravenDamage(8));
    expect(ravenDamage(14)).toBeGreaterThan(ravenDamage(11));
    expect(ravenHits(11)).toBeGreaterThan(ravenHits(8));
    expect([11, 14].map(ravenCap)).toEqual([5, 5]);
  });

  test("the Oak Sage's life grows past 8, and Heart of Wolverine's keeps up with it", () => {
    expect(oakLife(11)).toBeGreaterThan(oakLife(8));
    const druid = { player: newPlayer('druid', {} as HeroView), synergy: 1 };
    for (const plus of [0, 3, 6]) {
      const sage = spiritBoon(druid, { spirit: { kind: 'oakSage', level: 8 + plus } }).life;
      expect(spiritBoon(druid, { spirit: { kind: 'heartOfWolverine', level: 1 + plus } }).life).toBeGreaterThanOrEqual(sage);
    }
  });
});

describe("a spirit his gear raises (HOR-4537's +N to a spirit he doesn't hold)", () => {
  const raise = (world: World, id: 'oakSage' | 'heartOfWolverine', gear = false) => {
    world.source = gear ? gearSource(id) : null;
    return druid.skills[id]!.cast(world, 8);
  };

  test("never takes his own spirit's place, a greater one either, and his own takes the gear's", () => {
    const world = castWorld('druid');
    expect(raise(world, 'oakSage')).toBe(true);
    // Raised beside his own, its boon counting (HOR-5811), once.
    expect(raise(world, 'heartOfWolverine', true)).toBe(true);
    expect(raise(world, 'heartOfWolverine', true)).toBe(false);
    // His Oak Sage still stands: casting it again only keeps it up to date.
    expect(raise(world, 'oakSage')).toBe(false);
    const other = castWorld('druid');
    expect(raise(other, 'heartOfWolverine', true)).toBe(true);
    expect(raise(other, 'oakSage')).toBe(true);
    expect(raise(other, 'heartOfWolverine', true)).toBe(false);
  });
});

describe('the Poison Creeper never has less life than before HOR-2965 (HOR-2988)', () => {
  test("HOR-212's 100 +35 a level at the least, D2's at his level once that's more", () => {
    // At hero level 1, D2's is a quarter of it: 21 against 100.
    expect(creeperLife(at(0, 1), 1)).toBe(100);
    for (const level of [1, 5, 10, 20, 40, 70, 99])
      for (let l = 1; l <= 11; l++) expect(creeperLife(at(0, level), l)).toBeGreaterThanOrEqual(linear(100, 35)(l));
    // Late, D2's is far past it, and kept.
    expect(creeperLife(at(0, 60), 8)).toBeGreaterThan(linear(100, 35)(8) * 5);
  });
});

describe("a living vine's pods stay in memory (HOR-2988)", () => {
  const PODS = ['vine beast walk 1', 'vine beast neutral', 'vine beast attack', 'vine beast death'];
  const POD = { file: 'sprites/missiles/pod.png', directions: 1, framesPerDirection: 1, frameWidth: 8, frameHeight: 8, originX: 4, originY: 8, fps: 25, classes: ['druid'] };

  test('while a creeper (even a falling one) is on the field, whatever the build holds; then they go', async () => {
    vi.stubGlobal('fetch', async (url: string) => {
      if (url.endsWith('missiles.json')) return { ok: true, json: async () => Object.fromEntries(PODS.map((name) => [name, POD])) };
      if (url.endsWith('.json')) return { ok: true, json: async () => ({}) };
      return { ok: true, body: null, blob: async () => new Blob([url]), headers: new Headers() };
    });
    vi.stubGlobal('createImageBitmap', async () => ({ width: 8, height: 8, close() {} }));
    const art = { missiles: {}, summons: {}, projectiles: { default: Texture.EMPTY } } as unknown as Art;
    const bank = new ClassArtBank(art, { wantsMissile: () => false });
    await bank.start(druid, ['plaguePoppy']);
    for (const pod of PODS) expect(art.missiles[pod]).toBeDefined();

    const world = { time: 0, stage: new Container(), layer: new Container(), art, player: { x: 0, y: 0, radius: 10 } } as unknown as World;
    const def: MinionDef = { group: 'creeper', anims: null, life: 10, speed: 0, radius: 8, damage: 1, attackRate: 1, reach: 20 };
    const creeper = spawnMinion(world, def, 0, 0);
    // Respecced away: the build no longer draws them, but the creeper on the field does.
    bank.keep([], world, 0);
    for (const pod of PODS) expect(art.missiles[pod]).toBeDefined();
    creeper.dying = true;
    bank.collect(world, true);
    for (const pod of PODS) expect(art.missiles[pod]).toBeDefined();
    creeper.dead = true;
    creeper.life = 0;
    world.time += 30;
    updateMinions(world, 0.05);
    expect(minionsOf(world, 'creeper', true)).toHaveLength(0);
    bank.collect(world, true);
    for (const pod of PODS) expect(art.missiles[pod]).toBeUndefined();
  });
});
